"""Voice cloning: a user registers only their own voice and decides who may hear it."""

import io
import uuid
import wave
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlmodel import select

from app import voice
from app.api.deps import CurrentUser, SessionDep
from app.core.config import settings
from app.domain_models import Answer, StorySpeech, VoiceProfile, now_utc
from app.domain_service import owned_answer, visible_story
from app.llm import ProviderError
from app.rate_limit import enforce_limit
from app.speech import wav_for_speech

router = APIRouter(tags=["voice"])


def profile_view(profile: VoiceProfile | None) -> dict[str, Any]:
    return {
        "registered": profile is not None,
        "consented_at": profile.consented_at if profile else None,
        "duration_seconds": profile.duration_seconds if profile else None,
        "engine": "configured" if voice.available() else "not_configured",
        "sample_script": voice.SAMPLE_SCRIPT,
        "sample_seconds": {
            "min": settings.VOICE_SAMPLE_MIN_SECONDS,
            "max": settings.VOICE_SAMPLE_MAX_SECONDS,
        },
    }


@router.get("/voice")
def my_voice(session: SessionDep, current_user: CurrentUser) -> Any:
    return profile_view(session.get(VoiceProfile, current_user.id))


@router.post("/voice", status_code=201)
def register_voice(
    session: SessionDep,
    current_user: CurrentUser,
    file: Annotated[UploadFile, File()],
    consent: Annotated[bool, Form()] = False,
) -> Any:
    """Store the caller's own voice sample. Explicit consent is required every time."""
    enforce_limit(f"voice:{current_user.id}", limit=5)
    if not consent:
        raise HTTPException(422, "목소리 사용에 동의해야 등록할 수 있어요.")
    settings.STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
    staged = settings.STORAGE_ROOT / f"{uuid.uuid4()}.voice.part"
    try:
        size = 0
        with staged.open("xb") as target:
            while chunk := file.file.read(64 * 1024):
                size += len(chunk)
                if size > settings.MAX_AUDIO_BYTES:
                    raise HTTPException(413, "녹음 파일이 너무 커요.")
                target.write(chunk)
        try:
            sample = wav_for_speech(
                staged,
                rate=voice.SAMPLE_RATE,
                max_seconds=settings.VOICE_SAMPLE_MAX_SECONDS,
            )
        except ProviderError as exc:
            if exc.code == "AUDIO_TOO_LONG":
                raise HTTPException(
                    422,
                    f"{settings.VOICE_SAMPLE_MAX_SECONDS}초 이내로 녹음해주세요.",
                ) from None
            raise HTTPException(422, "지원하지 않는 녹음 파일이에요.") from None
        with wave.open(io.BytesIO(sample)) as recording:
            duration = recording.getnframes() / recording.getframerate()
        if duration < settings.VOICE_SAMPLE_MIN_SECONDS:
            raise HTTPException(
                422, f"{settings.VOICE_SAMPLE_MIN_SECONDS}초 이상 녹음해주세요."
            )
        staged.write_bytes(sample)
        # A new sample replaces the old consent; earlier readings are removed with it.
        stale = [
            path
            for path in voice.delete_user_voice(session, current_user.id)
            if path != voice.sample_path(current_user.id)
        ]
        session.flush()
        profile = VoiceProfile(
            user_id=current_user.id, consented_at=now_utc(), duration_seconds=duration
        )
        session.add(profile)
        staged.replace(voice.sample_path(current_user.id))
        session.commit()
        for path in stale:
            path.unlink(missing_ok=True)
        session.refresh(profile)
        return profile_view(profile)
    finally:
        staged.unlink(missing_ok=True)
        file.file.close()


@router.delete("/voice")
def withdraw_voice(session: SessionDep, current_user: CurrentUser) -> Any:
    files = voice.delete_user_voice(session, current_user.id)
    session.commit()
    for path in files:
        path.unlink(missing_ok=True)
    return profile_view(None)


def speech_view(
    answer: Answer, speech: StorySpeech | None, *, author: bool
) -> dict[str, Any]:
    current = bool(
        speech
        and speech.text_hash == voice.text_hash(answer.published_text or "")
        and answer.status == "submitted"
    )
    status = "none"
    if speech:
        status = speech.status if current else "stale"
    data: dict[str, Any] = {
        "status": status,
        "synthetic": True,
        "duration_seconds": speech.duration_seconds
        if speech and status == "ready"
        else None,
        "content_url": f"/api/v1/library/{answer.id}/speech/content"
        if status == "ready"
        else None,
    }
    if author:
        data.update(
            share_voice=answer.share_voice,
            error_code=speech.error_code if speech else None,
        )
    return data


def readable_speech(
    session: SessionDep, current_user: CurrentUser, answer_id: uuid.UUID
) -> tuple[Answer, StorySpeech | None, bool]:
    answer = visible_story(session, answer_id, current_user)
    author = answer.author_id == current_user.id
    if not author and not answer.share_voice:
        raise HTTPException(404, "Speech not found")
    speech = session.exec(
        select(StorySpeech).where(StorySpeech.answer_id == answer.id)
    ).first()
    return answer, speech, author


@router.post("/library/{answer_id}/speech", status_code=202)
def request_speech(
    answer_id: uuid.UUID, session: SessionDep, current_user: CurrentUser
) -> Any:
    """Queue a reading of the caller's own published story in the caller's own voice."""
    enforce_limit(f"speech:{current_user.id}", limit=10)
    answer = owned_answer(session, answer_id, current_user)
    text = answer.published_text or ""
    if answer.status != "submitted" or not text.strip():
        raise HTTPException(409, "서재에 남긴 이야기만 목소리로 만들 수 있어요.")
    if len(text) > settings.SPEECH_MAX_CHARS:
        raise HTTPException(422, "이야기가 너무 길어 목소리로 만들 수 없어요.")
    if not session.get(VoiceProfile, current_user.id):
        raise HTTPException(409, "먼저 설정에서 내 목소리를 등록해주세요.")
    digest = voice.text_hash(text)
    speech = session.exec(
        select(StorySpeech).where(StorySpeech.answer_id == answer.id).with_for_update()
    ).first()
    if speech is None:
        speech = StorySpeech(
            answer_id=answer.id, author_id=current_user.id, text_hash=digest
        )
    elif speech.text_hash != digest or speech.status == "failed":
        voice.speech_path(speech.id).unlink(missing_ok=True)
        speech.text_hash, speech.status = digest, "queued"
        speech.error_code, speech.attempts, speech.duration_seconds = None, 0, None
        speech.updated_at = now_utc()
    session.add(speech)
    session.commit()
    session.refresh(speech)
    return speech_view(answer, speech, author=True)


@router.get("/library/{answer_id}/speech")
def speech_status(
    answer_id: uuid.UUID, session: SessionDep, current_user: CurrentUser
) -> Any:
    answer, speech, author = readable_speech(session, current_user, answer_id)
    return speech_view(answer, speech, author=author)


@router.get("/library/{answer_id}/speech/content", response_class=FileResponse)
def speech_content(
    answer_id: uuid.UUID, session: SessionDep, current_user: CurrentUser
) -> FileResponse:
    answer, speech, author = readable_speech(session, current_user, answer_id)
    view = speech_view(answer, speech, author=author)
    path = voice.speech_path(speech.id) if speech else None
    if view["status"] != "ready" or not path or not path.is_file():
        raise HTTPException(404, "Speech not found")
    return FileResponse(
        path,
        media_type="audio/wav",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Damso-Synthetic-Voice": "true",
        },
    )


@router.delete("/library/{answer_id}/speech")
def delete_speech(
    answer_id: uuid.UUID, session: SessionDep, current_user: CurrentUser
) -> Any:
    answer = owned_answer(session, answer_id, current_user)
    speech = session.exec(
        select(StorySpeech).where(StorySpeech.answer_id == answer.id)
    ).first()
    path = voice.speech_path(speech.id) if speech else None
    if speech:
        session.delete(speech)
    answer.share_voice = False
    session.add(answer)
    session.commit()
    if path:
        path.unlink(missing_ok=True)
    return speech_view(answer, None, author=True)
