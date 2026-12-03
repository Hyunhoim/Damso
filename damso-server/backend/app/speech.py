"""Local Whisper (faster-whisper) adapter; recordings never leave this server."""

import io
import threading
import time
import wave
from pathlib import Path
from typing import Any

import av
import numpy as np

from app.core.config import settings
from app.llm import ProviderError

MODEL_LABEL = f"Whisper · {settings.WHISPER_MODEL} (로컬)"
# Whisper invents closing phrases over trailing silence ("시청해주셔서 감사합니다").
# Word timestamps let it drop text placed in silence; see evals/README.md.
TRANSCRIBE_OPTIONS: dict[str, Any] = {
    "beam_size": 5,
    "vad_filter": True,
    "vad_parameters": {"min_silence_duration_ms": 500, "speech_pad_ms": 200},
    "condition_on_previous_text": False,
    "temperature": 0.0,
    "word_timestamps": True,
    "hallucination_silence_threshold": 1.0,
    "no_repeat_ngram_size": 3,
}
_LOCK = threading.Lock()
_MODEL: Any = None
_READY = False


def available() -> bool:
    """True once the configured model is on disk; never downloads."""
    global _READY
    if _READY:
        return True
    try:
        from faster_whisper import download_model

        download_model(
            settings.WHISPER_MODEL,
            cache_dir=str(settings.WHISPER_MODEL_DIR),
            local_files_only=True,
        )
    except Exception:
        return False
    _READY = True
    return True


def download() -> None:
    """Fetch the model once (network). Called by scripts/prepare-whisper.py."""
    from faster_whisper import download_model

    settings.WHISPER_MODEL_DIR.mkdir(parents=True, exist_ok=True)
    download_model(settings.WHISPER_MODEL, cache_dir=str(settings.WHISPER_MODEL_DIR))


def load_model() -> Any:
    global _MODEL
    with _LOCK:
        if _MODEL is None:
            from faster_whisper import WhisperModel

            _MODEL = WhisperModel(
                settings.WHISPER_MODEL,
                device="cpu",
                compute_type="int8",
                download_root=str(settings.WHISPER_MODEL_DIR),
                local_files_only=True,
            )
        return _MODEL


def wav_for_speech(
    audio: Path, *, rate: int = 16000, max_seconds: int | None = None
) -> bytes:
    """Decode bounded local audio, including WebM/Opus, to mono PCM WAV (16 kHz default)."""
    limit = settings.MAX_AUDIO_SECONDS if max_seconds is None else max_seconds
    started = time.monotonic()
    content = io.BytesIO()
    try:
        if not 0 < audio.stat().st_size <= settings.MAX_AUDIO_BYTES:
            raise ProviderError("INVALID_AUDIO")
        with (
            av.open(
                str(audio),
                options={
                    "protocol_whitelist": "file,pipe",
                    "format_whitelist": "wav,mp3,mov,matroska,webm,ogg,flac",
                },
            ) as source,
            wave.open(content, "wb") as target,
        ):
            if not source.streams.audio or source.streams.video:
                raise ProviderError("INVALID_AUDIO")
            target.setparams((1, 2, rate, 0, "NONE", "not compressed"))
            resampler = av.AudioResampler(format="s16", layout="mono", rate=rate)
            samples = 0

            def write(frame: av.AudioFrame) -> None:
                nonlocal samples
                samples += frame.samples
                if samples > rate * limit:
                    raise ProviderError("AUDIO_TOO_LONG")
                if time.monotonic() - started > 20:
                    raise ProviderError("AUDIO_DECODE_TIMEOUT")
                target.writeframesraw(bytes(frame.planes[0])[: frame.samples * 2])

            for original in source.decode(audio=0):
                for frame in resampler.resample(original):
                    write(frame)
            for frame in resampler.resample(None):
                write(frame)
            if not samples:
                raise ProviderError("INVALID_AUDIO")
    except OSError, ValueError, av.error.FFmpegError:
        raise ProviderError("INVALID_AUDIO") from None
    return content.getvalue()


class WhisperProvider:
    def __init__(self, *, model: Any = None) -> None:
        # Tests inject a stub; the worker loads the real model on first use.
        self.model = model

    def transcribe(self, audio: Path, *, language: str) -> str:
        if language not in {"ko", "ko-KR"}:
            raise ProviderError("INVALID_INPUT")
        recording = wav_for_speech(audio)
        with wave.open(io.BytesIO(recording)) as source:
            pcm = source.readframes(source.getnframes())
        samples = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
        try:
            model = self.model or load_model()
        except Exception:
            raise ProviderError("PROVIDER_UNAVAILABLE") from None
        started = time.monotonic()
        try:
            segments, _ = model.transcribe(samples, language="ko", **TRANSCRIBE_OPTIONS)
            parts = []
            for segment in segments:
                if time.monotonic() - started > settings.WHISPER_TIMEOUT_SECONDS:
                    raise ProviderError("PROVIDER_TIMEOUT")
                parts.append(segment.text.strip())
        except ProviderError:
            raise
        except Exception:
            raise ProviderError("PROVIDER_FAILED") from None
        text = " ".join(part for part in parts if part).strip()
        if not text:
            raise ProviderError("NO_SPEECH")
        if len(text) > 20000:
            raise ProviderError("INVALID_PROVIDER_OUTPUT")
        return text


def configured_provider() -> WhisperProvider | None:
    return WhisperProvider() if available() else None
