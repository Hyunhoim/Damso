import io
import math
import struct
import wave

import pytest

from app import voice
from app.core.config import settings
from app.llm import ProviderError
from app.voice import OmniVoiceProvider, process_speech_one
from integration.test_flows import API, draft, pair, submit

STORY = "첫 월급으로 어머니께 내복을 사드렸다."


def tone(seconds: float, rate: int = 16000) -> bytes:
    content = io.BytesIO()
    with wave.open(content, "wb") as target:
        target.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        target.writeframes(
            b"".join(
                struct.pack("<h", int(8000 * math.sin(i * 440 * 2 * math.pi / rate)))
                for i in range(int(seconds * rate))
            )
        )
    return content.getvalue()


def synthetic_wav(seconds: float = 1.0) -> bytes:
    return tone(seconds, voice.SAMPLE_RATE)


class StubTTS:
    def __init__(self, *, error=None, during=None):
        self.error, self.during, self.calls = error, during, []

    def synthesize(self, **kwargs):
        self.calls.append(kwargs)
        if self.during:
            self.during()
        if self.error:
            raise self.error
        return synthetic_wav()


class StubSTT:
    def transcribe(self, audio, *, language):
        assert audio.is_file() and language == "ko"
        return " 안녕하세요. 제 목소리예요. "


def register(client, person, *, seconds=6.0, consent="true"):
    return client.post(
        f"{API}/voice",
        headers=person["headers"],
        files={"file": ("voice.wav", tone(seconds), "audio/wav")},
        data={"consent": consent},
    )


def user_id(client, person):
    return client.get(f"{API}/profile", headers=person["headers"]).json()["id"]


def published(client, person, text=STORY):
    answer = draft(client, person, text=text)
    submit(client, person, answer)
    return answer["id"]


def test_voice_needs_explicit_consent_and_a_bounded_sample(client):
    parent, _ = pair(client)
    assert client.get(f"{API}/voice", headers=parent["headers"]).json() == {
        "registered": False,
        "consented_at": None,
        "duration_seconds": None,
        "engine": "not_configured",
        "sample_seconds": {"min": 5, "max": 30},
    }
    assert register(client, parent, consent="false").status_code == 422
    assert register(client, parent, seconds=2).status_code == 422
    assert register(client, parent, seconds=31).status_code == 422
    rejected = client.post(
        f"{API}/voice",
        headers=parent["headers"],
        files={"file": ("voice.wav", b"not audio", "audio/wav")},
        data={"consent": "true"},
    )
    assert rejected.status_code == 422
    assert not list(settings.STORAGE_ROOT.glob("*.voice.*"))
    saved = register(client, parent)
    assert saved.status_code == 201 and saved.json()["registered"] is True
    assert 5.9 < saved.json()["duration_seconds"] < 6.1
    with wave.open(str(voice.sample_path(user_id(client, parent)))) as stored:
        assert stored.getframerate() == voice.SAMPLE_RATE and stored.getnchannels() == 1


def test_only_the_author_requests_a_reading_and_family_hears_it_only_when_shared(
    client,
):
    parent, child = pair(client)
    story = published(client, parent)
    path = f"{API}/library/{story}/speech"
    assert client.post(path, headers=parent["headers"]).status_code == 409
    assert register(client, parent).status_code == 201
    assert client.post(path, headers=child["headers"]).status_code == 403
    queued = client.post(path, headers=parent["headers"])
    assert queued.status_code == 202 and queued.json()["status"] == "queued"
    assert queued.json()["synthetic"] is True and queued.json()["share_voice"] is False
    assert process_speech_one(tts=None) is False

    tts = StubTTS()
    assert process_speech_one(tts=tts, stt=StubSTT())
    assert tts.calls[0]["text"] == STORY
    assert tts.calls[0]["sample"] == voice.sample_path(user_id(client, parent))
    assert tts.calls[0]["sample_text"] == "안녕하세요. 제 목소리예요."
    assert process_speech_one(tts=tts, stt=StubSTT()) is False

    ready = client.get(path, headers=parent["headers"]).json()
    assert ready["status"] == "ready" and ready["duration_seconds"] == 1.0
    mine = client.get(path + "/content", headers=parent["headers"])
    assert mine.status_code == 200 and mine.content == synthetic_wav()
    assert mine.headers["x-damso-synthetic-voice"] == "true"
    assert "no-store" in mine.headers["cache-control"]

    assert client.get(path, headers=child["headers"]).status_code == 404
    assert client.get(path + "/content", headers=child["headers"]).status_code == 404
    sharing = f"{API}/answers/{story}/sharing"
    shared = client.patch(
        sharing, headers=parent["headers"], json={"share_voice": True}
    )
    assert shared.status_code == 200 and shared.json()["share_voice"] is True
    heard = client.get(path, headers=child["headers"]).json()
    assert heard["status"] == "ready" and "share_voice" not in heard
    assert client.get(path + "/content", headers=child["headers"]).status_code == 200
    seen = client.get(f"{API}/library/{story}", headers=child["headers"]).json()
    assert seen["voice_shared"] is True
    client.patch(sharing, headers=parent["headers"], json={"share_voice": False})
    assert client.get(path + "/content", headers=child["headers"]).status_code == 404


def test_sharing_requires_an_existing_reading(client):
    parent, _ = pair(client)
    story = published(client, parent)
    response = client.patch(
        f"{API}/answers/{story}/sharing",
        headers=parent["headers"],
        json={"share_voice": True},
    )
    assert response.status_code == 422


def test_withdrawing_consent_removes_sample_readings_and_sharing(client):
    parent, child = pair(client)
    story = published(client, parent)
    register(client, parent)
    path = f"{API}/library/{story}/speech"
    client.post(path, headers=parent["headers"])
    assert process_speech_one(tts=StubTTS(), stt=StubSTT())
    client.patch(
        f"{API}/answers/{story}/sharing",
        headers=parent["headers"],
        json={"share_voice": True},
    )
    assert len(list(settings.STORAGE_ROOT.glob("*.speech.wav"))) == 1
    assert client.delete(f"{API}/voice", headers=child["headers"]).status_code == 200
    assert voice.sample_path(user_id(client, parent)).is_file()

    withdrawn = client.delete(f"{API}/voice", headers=parent["headers"])
    assert withdrawn.status_code == 200 and withdrawn.json()["registered"] is False
    assert not voice.sample_path(user_id(client, parent)).exists()
    assert not list(settings.STORAGE_ROOT.glob("*.speech.wav"))
    assert client.get(path, headers=parent["headers"]).json()["status"] == "none"
    assert client.get(path, headers=child["headers"]).status_code == 404
    mine = client.get(f"{API}/answers/{story}", headers=parent["headers"]).json()
    assert mine["share_voice"] is False


def test_reading_is_discarded_when_consent_or_story_changes_mid_synthesis(client):
    parent, _ = pair(client)
    story = published(client, parent)
    register(client, parent)
    path = f"{API}/library/{story}/speech"
    client.post(path, headers=parent["headers"])

    def withdraw():
        assert client.delete(f"{API}/voice", headers=parent["headers"]).is_success

    assert process_speech_one(tts=StubTTS(during=withdraw), stt=StubSTT())
    assert not list(settings.STORAGE_ROOT.glob("*.speech.wav"))
    assert client.get(path, headers=parent["headers"]).json()["status"] == "none"

    register(client, parent)
    client.post(path, headers=parent["headers"])

    def replace_sample():
        assert register(client, parent, seconds=7).status_code == 201

    assert process_speech_one(tts=StubTTS(during=replace_sample), stt=StubSTT())
    assert not list(settings.STORAGE_ROOT.glob("*.speech.wav"))


def test_failures_are_sanitized_and_can_be_requested_again(client):
    parent, _ = pair(client)
    story = published(client, parent)
    register(client, parent)
    path = f"{API}/library/{story}/speech"
    client.post(path, headers=parent["headers"])
    assert process_speech_one(
        tts=StubTTS(error=RuntimeError("secret /private/path")), stt=StubSTT()
    )
    failed = client.get(path, headers=parent["headers"]).json()
    assert failed["status"] == "failed" and failed["error_code"] == "PROVIDER_FAILED"
    assert failed["content_url"] is None
    again = client.post(path, headers=parent["headers"]).json()
    assert again["status"] == "queued" and again["error_code"] is None
    assert process_speech_one(tts=StubTTS(), stt=StubSTT())
    assert client.get(path, headers=parent["headers"]).json()["status"] == "ready"


def test_deleting_the_story_or_account_removes_voice_files(client):
    parent, _ = pair(client)
    story = published(client, parent)
    register(client, parent)
    path = f"{API}/library/{story}/speech"
    client.post(path, headers=parent["headers"])
    assert process_speech_one(tts=StubTTS(), stt=StubSTT())
    assert client.delete(path, headers=parent["headers"]).json()["status"] == "none"
    assert not list(settings.STORAGE_ROOT.glob("*.speech.wav"))

    client.post(path, headers=parent["headers"])
    assert process_speech_one(tts=StubTTS(), stt=StubSTT())
    assert client.delete(f"{API}/answers/{story}", headers=parent["headers"]).is_success
    assert not list(settings.STORAGE_ROOT.glob("*.speech.wav"))

    sample = voice.sample_path(user_id(client, parent))
    assert sample.is_file()
    assert client.delete(f"{API}/users/me", headers=parent["headers"]).is_success
    assert not sample.exists()


def test_provider_validates_input_and_wraps_model_output(tmp_path):
    sample = tmp_path / "sample.wav"
    sample.write_bytes(tone(6, voice.SAMPLE_RATE))

    class Model:
        def __init__(self, result):
            self.result, self.calls = result, []

        def generate(self, **kwargs):
            self.calls.append(kwargs)
            if isinstance(self.result, Exception):
                raise self.result
            return [self.result]

    import numpy as np

    good = Model(np.zeros(voice.SAMPLE_RATE, dtype=np.float32))
    audio = OmniVoiceProvider(model=good).synthesize(
        text=STORY, sample=sample, sample_text="안녕하세요."
    )
    with wave.open(io.BytesIO(audio)) as result:
        assert result.getframerate() == voice.SAMPLE_RATE
        assert result.getnframes() == voice.SAMPLE_RATE
    assert good.calls[0]["ref_text"] == "안녕하세요." and good.calls[0]["text"] == STORY
    for kwargs in (
        {"text": " ", "sample": sample, "sample_text": "안녕"},
        {"text": "가" * 3001, "sample": sample, "sample_text": "안녕"},
        {"text": STORY, "sample": sample, "sample_text": ""},
        {"text": STORY, "sample": tmp_path / "missing.wav", "sample_text": "안녕"},
    ):
        with pytest.raises(ProviderError, match="INVALID_INPUT"):
            OmniVoiceProvider(model=good).synthesize(**kwargs)
    assert len(good.calls) == 1
    with pytest.raises(ProviderError, match="PROVIDER_FAILED"):
        OmniVoiceProvider(model=Model(RuntimeError("private"))).synthesize(
            text=STORY, sample=sample, sample_text="안녕"
        )
    with pytest.raises(ProviderError, match="INVALID_PROVIDER_OUTPUT"):
        OmniVoiceProvider(model=Model(np.zeros(10, dtype=np.float32))).synthesize(
            text=STORY, sample=sample, sample_text="안녕"
        )
