"""Local voice cloning (OmniVoice): a consented sample reads its owner's own stories.

Samples and synthesized audio stay on this server. The heavy dependency is optional
(`uv sync --extra tts`); without it or the model file, speech requests stay queued.
"""

import hashlib
import io
import threading
import uuid
import wave
from datetime import timedelta
from importlib import import_module
from pathlib import Path
from typing import Any, Protocol

import numpy as np
from sqlmodel import Session, col, select

from app.core.config import settings
from app.core.db import engine
from app.domain_models import Answer, StorySpeech, VoiceProfile, now_utc
from app.llm import ProviderError

SAMPLE_RATE = 24000
_LOCK = threading.Lock()
_MODEL: Any = None
_READY = False


def sample_path(user_id: uuid.UUID) -> Path:
    return settings.STORAGE_ROOT / f"{user_id}.voice.wav"


def speech_path(speech_id: uuid.UUID) -> Path:
    return settings.STORAGE_ROOT / f"{speech_id}.speech.wav"


def text_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def available() -> bool:
    """True once the optional package and the model are on disk; never downloads."""
    global _READY
    if _READY:
        return True
    try:
        from huggingface_hub import snapshot_download

        import_module("omnivoice")
        snapshot_download(
            settings.TTS_MODEL,
            cache_dir=str(settings.TTS_MODEL_DIR),
            local_files_only=True,
        )
    except Exception:
        return False
    _READY = True
    return True


def download() -> None:
    """Fetch the model once (network). Called by scripts/prepare-tts.py."""
    from huggingface_hub import snapshot_download

    settings.TTS_MODEL_DIR.mkdir(parents=True, exist_ok=True)
    snapshot_download(settings.TTS_MODEL, cache_dir=str(settings.TTS_MODEL_DIR))


def load_model() -> Any:
    global _MODEL
    with _LOCK:
        if _MODEL is None:
            from huggingface_hub import snapshot_download

            torch = import_module("torch")
            omnivoice = import_module("omnivoice")
            local = snapshot_download(
                settings.TTS_MODEL,
                cache_dir=str(settings.TTS_MODEL_DIR),
                local_files_only=True,
            )
            mps = torch.backends.mps.is_available()
            _MODEL = omnivoice.OmniVoice.from_pretrained(
                local,
                device_map="mps" if mps else "cpu",
                dtype=torch.float16 if mps else torch.float32,
            )
        return _MODEL


class TTSProvider(Protocol):
    def synthesize(self, *, text: str, sample: Path, sample_text: str) -> bytes: ...


class STTProvider(Protocol):
    def transcribe(self, audio: Path, *, language: str) -> str: ...


class OmniVoiceProvider:
    def __init__(self, *, model: Any = None) -> None:
        # Tests inject a stub; the worker loads the real model on first use.
        self.model = model

    def synthesize(self, *, text: str, sample: Path, sample_text: str) -> bytes:
        if (
            not text.strip()
            or len(text) > settings.SPEECH_MAX_CHARS
            or not sample_text.strip()
            or not sample.is_file()
        ):
            raise ProviderError("INVALID_INPUT")
        try:
            model = self.model or load_model()
        except Exception:
            raise ProviderError("PROVIDER_UNAVAILABLE") from None
        try:
            audio = model.generate(
                text=text,
                language="ko",
                ref_audio=str(sample),
                ref_text=sample_text,
            )[0]
            samples = np.asarray(audio, dtype=np.float32).squeeze()
        except Exception:
            raise ProviderError("PROVIDER_FAILED") from None
        if samples.ndim != 1 or samples.size < SAMPLE_RATE // 4:
            raise ProviderError("INVALID_PROVIDER_OUTPUT")
        pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2").tobytes()
        content = io.BytesIO()
        with wave.open(content, "wb") as target:
            target.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
            target.writeframes(pcm)
        return content.getvalue()


def configured_provider() -> OmniVoiceProvider | None:
    return OmniVoiceProvider() if available() else None


def delete_user_voice(session: Session, user_id: uuid.UUID) -> list[Path]:
    """Withdraw a voice: drop the profile, every reading and all voice sharing.

    Returns files to unlink after the caller commits.
    """
    files = [sample_path(user_id)]
    for speech in session.exec(
        select(StorySpeech).where(StorySpeech.author_id == user_id)
    ).all():
        files.append(speech_path(speech.id))
        session.delete(speech)
    for answer in session.exec(
        select(Answer).where(
            Answer.author_id == user_id, col(Answer.share_voice).is_(True)
        )
    ).all():
        answer.share_voice = False
        session.add(answer)
    profile = session.get(VoiceProfile, user_id)
    if profile:
        session.delete(profile)
    return files


def process_speech_one(
    *, tts: TTSProvider | None = None, stt: STTProvider | None = None
) -> bool:
    """Claim one reading, synthesize outside the transaction, keep it only if still current."""
    if not tts:
        return False
    with Session(engine) as session:
        speech = session.exec(
            select(StorySpeech)
            .where(
                (col(StorySpeech.status) == "queued")
                | (
                    (col(StorySpeech.status) == "running")
                    & (col(StorySpeech.updated_at) < now_utc() - timedelta(minutes=20))
                )
            )
            .order_by(col(StorySpeech.created_at))
            .limit(1)
            .with_for_update(skip_locked=True)
        ).first()
        if not speech:
            return False
        answer = session.get(Answer, speech.answer_id)
        profile = session.get(VoiceProfile, speech.author_id)
        text = (answer.published_text or "") if answer else ""
        problem = None
        if speech.attempts >= 3:
            problem = "ATTEMPT_LIMIT"
        elif not profile or not sample_path(speech.author_id).is_file():
            problem = "NO_VOICE_PROFILE"
        elif (
            not answer
            or answer.status != "submitted"
            or text_hash(text) != speech.text_hash
        ):
            problem = "STORY_CHANGED"
        elif profile.sample_text is None and not stt:
            problem = "STT_UNAVAILABLE"
        if problem:
            speech.status, speech.error_code = "failed", problem
            speech.updated_at = now_utc()
            session.add(speech)
            session.commit()
            return True
        assert profile is not None
        speech.status = "running"
        speech.attempts += 1
        speech.updated_at = now_utc()
        session.add(speech)
        session.commit()
        speech_id, author_id, claimed = speech.id, speech.author_id, speech.attempts
        expected_hash, consented_at = speech.text_hash, profile.consented_at
        sample_text = profile.sample_text

    sample = sample_path(author_id)
    audio, error, heard = None, None, None
    try:
        if sample_text is None and stt:
            heard = stt.transcribe(sample, language="ko").strip()
            sample_text = heard
        audio = tts.synthesize(text=text, sample=sample, sample_text=sample_text or "")
    except ProviderError as exc:
        error = exc.code
    except Exception:
        # Raw model errors can include private text or paths.
        error = "PROVIDER_FAILED"

    with Session(engine) as session:
        speech = session.exec(
            select(StorySpeech).where(StorySpeech.id == speech_id).with_for_update()
        ).first()
        if not speech or speech.status != "running" or speech.attempts != claimed:
            return True
        profile = session.get(VoiceProfile, author_id)
        answer = session.get(Answer, speech.answer_id)
        if profile and heard and profile.consented_at == consented_at:
            profile.sample_text = heard
            session.add(profile)
        if error:
            speech.status, speech.error_code = "failed", error
        elif (
            not profile
            or profile.consented_at != consented_at
            or not answer
            or answer.status != "submitted"
            or text_hash(answer.published_text or "") != expected_hash
            or speech.text_hash != expected_hash
        ):
            # Consent was withdrawn or replaced, or the story changed meanwhile.
            speech.status, speech.error_code = "failed", "STORY_CHANGED"
        else:
            assert audio is not None
            target = speech_path(speech.id)
            staged = target.with_suffix(".part")
            staged.write_bytes(audio)
            staged.replace(target)
            with wave.open(io.BytesIO(audio)) as result:
                speech.duration_seconds = result.getnframes() / result.getframerate()
            speech.status, speech.error_code = "ready", None
        speech.updated_at = now_utc()
        session.add(speech)
        session.commit()
        return True
