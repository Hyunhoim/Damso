import io
import json
import wave
from types import SimpleNamespace

import av
import httpx2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import speech as speech_module
from app.api.routes import llm_setup
from app.core.config import settings
from app.llm import ClaudeProvider, ProviderError, provider_status, save_credential
from app.main import app
from app.processing import process_one
from app.speech import WhisperProvider, wav_for_speech
from integration.test_flows import API, draft, pair, submit, upload, wav_file
from integration.test_llm import KEY, response


class StubModel:
    """Stands in for faster_whisper.WhisperModel; no model file or network."""

    def __init__(self, *texts, error=None):
        self.texts, self.error, self.calls = texts, error, []

    def transcribe(self, samples, **options):
        self.calls.append((samples, options))
        if self.error:
            raise self.error
        return (SimpleNamespace(text=text) for text in self.texts), None


def whisper(*texts, error=None):
    return WhisperProvider(model=StubModel(*texts, error=error))


def audio_path(tmp_path):
    path = tmp_path / "recording.bin"
    path.write_bytes(wav_file())
    return path


def test_whisper_receives_local_16k_mono_samples_and_joins_segments(tmp_path):
    provider = whisper(" 첫 월급으로 ", "", "내복을 사드렸어요.")
    text = provider.transcribe(audio_path(tmp_path), language="ko")
    assert text == "첫 월급으로 내복을 사드렸어요."
    samples, options = provider.model.calls[0]
    assert samples.dtype == np.float32 and samples.ndim == 1 and len(samples) > 0
    assert float(np.abs(samples).max()) <= 1.0
    assert options["language"] == "ko" and options["vad_filter"] is True
    with pytest.raises(ProviderError, match="INVALID_INPUT"):
        provider.transcribe(audio_path(tmp_path), language="en")
    assert len(provider.model.calls) == 1


def test_stt_is_configured_only_when_the_model_is_on_disk(monkeypatch):
    # scripts/test-backend.py points WHISPER_MODEL_DIR at an empty folder.
    monkeypatch.setattr(speech_module, "_READY", False)
    assert speech_module.available() is False
    assert speech_module.configured_provider() is None
    assert provider_status()["stt"] == "not_configured"


def test_audio_conversion_accepts_webm_and_enforces_decoded_duration(
    tmp_path, monkeypatch
):
    encoded = io.BytesIO()
    with (
        av.open(io.BytesIO(wav_file())) as original,
        av.open(encoded, "w", format="webm") as output,
    ):
        stream = output.add_stream("libopus", rate=48000)
        stream.layout = "mono"
        for frame in original.decode(audio=0):
            for packet in stream.encode(frame):
                output.mux(packet)
        for packet in stream.encode(None):
            output.mux(packet)
    path = tmp_path / "recording.bin"
    path.write_bytes(encoded.getvalue())
    converted = wav_for_speech(path)
    with wave.open(io.BytesIO(converted)) as recording:
        assert recording.getframerate() == 16000 and recording.getnframes() > 0
    monkeypatch.setattr(settings, "MAX_AUDIO_SECONDS", 0)
    with pytest.raises(ProviderError, match="AUDIO_TOO_LONG"):
        wav_for_speech(path)
    path.write_bytes(b"not audio")
    with pytest.raises(ProviderError, match="INVALID_AUDIO"):
        wav_for_speech(path)


def test_model_failures_are_sanitized(tmp_path, monkeypatch):
    with pytest.raises(ProviderError) as failed:
        whisper(error=RuntimeError("secret path /private/model")).transcribe(
            audio_path(tmp_path), language="ko"
        )
    assert str(failed.value) == "PROVIDER_FAILED"

    def missing():
        raise OSError("model missing")

    monkeypatch.setattr(speech_module, "load_model", missing)
    with pytest.raises(ProviderError, match="PROVIDER_UNAVAILABLE"):
        WhisperProvider().transcribe(audio_path(tmp_path), language="ko")


@pytest.mark.parametrize(
    ("texts", "code"),
    [
        ((), "NO_SPEECH"),
        ((" ", ""), "NO_SPEECH"),
        (("a" * 20001,), "INVALID_PROVIDER_OUTPUT"),
    ],
)
def test_unusable_transcript_is_not_accepted(tmp_path, texts, code):
    with pytest.raises(ProviderError, match=code):
        whisper(*texts).transcribe(audio_path(tmp_path), language="ko")


def test_stt_success_queues_llm_and_only_confirmed_summary_reaches_library(
    client, monkeypatch
):
    parent, child = pair(client)
    monkeypatch.setattr(speech_module, "available", lambda: True)
    save_credential(KEY)
    asset = upload(client, parent)
    answer = draft(client, parent, audio_id=asset["id"])
    transcript = "첫 월급으로 어머니께 내복을 사드렸어요."
    summary = "첫 월급으로 어머니께 내복을 사드렸다고 해요."
    assert provider_status() == {"stt": "configured", "llm": "configured"}
    assert process_one(stt=whisper(transcript))
    state = client.get(
        f"{API}/answers/{answer['id']}/processing", headers=parent["headers"]
    ).json()
    assert [(j["kind"], j["status"]) for j in state["jobs"]] == [
        ("stt", "succeeded"),
        ("llm", "queued"),
    ]

    def handler(request):
        data = json.loads(json.loads(request.content)["messages"][0]["content"])
        assert data["original_text"] == transcript
        return response(
            {"summary": summary, "follow_up_question": "어떤 말씀을 하셨나요?"}
        )

    assert process_one(llm=ClaudeProvider(KEY, transport=httpx2.MockTransport(handler)))
    private = client.get(
        f"{API}/answers/{answer['id']}", headers=parent["headers"]
    ).json()
    assert private["transcript"] == transcript and private["summary_draft"] == summary
    assert (
        client.get(
            f"{API}/answers/{answer['id']}", headers=child["headers"]
        ).status_code
        == 404
    )
    submit(client, parent, answer)
    story = client.get(f"{API}/library/{answer['id']}", headers=child["headers"]).json()
    assert story["text"] == summary and "transcript" not in story
    assert (settings.STORAGE_ROOT / f"{asset['id']}.bin").read_bytes() == wav_file()


def test_no_speech_stops_chain_without_fabricated_summary(client):
    parent, _ = pair(client)
    asset = upload(client, parent)
    answer = draft(client, parent, audio_id=asset["id"])
    assert process_one(stt=whisper())
    state = client.get(
        f"{API}/answers/{answer['id']}/processing", headers=parent["headers"]
    ).json()
    assert len(state["jobs"]) == 1 and state["jobs"][0]["error_code"] == "NO_SPEECH"
    private = client.get(
        f"{API}/answers/{answer['id']}", headers=parent["headers"]
    ).json()
    assert private["transcript"] is None and private["summary_draft"] is None


def test_setup_reports_local_stt_and_tests_audio_without_saving(monkeypatch):
    monkeypatch.setattr(settings, "ENABLE_LLM_SETUP_UI", True)
    with TestClient(
        app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 100)
    ) as local:
        headers = {
            "X-Damso-Setup": llm_setup.SETUP_TOKEN,
            "Origin": "http://127.0.0.1:8000",
        }
        status = local.get("/dev/llm/status").json()
        assert status["stt"] == "not_configured" and "Whisper" in status["stt_model"]
        # The former CLOVA key endpoint is gone; nothing accepts an STT secret.
        assert (
            local.post(
                "/dev/llm/speech/key", headers=headers, json={"secret_key": "x" * 20}
            ).status_code
            == 404
        )
        files = {"file": ("recording.wav", wav_file(), "audio/wav")}
        assert (
            local.post("/dev/llm/speech/test", headers=headers, files=files).status_code
            == 409
        )
        monkeypatch.setattr(
            llm_setup,
            "configured_speech_provider",
            lambda: whisper("어머니께 내복을 사드렸어요."),
        )
        monkeypatch.setattr(
            llm_setup,
            "configured_provider",
            lambda: ClaudeProvider(
                KEY, transport=httpx2.MockTransport(lambda _: response())
            ),
        )
        tested = local.post("/dev/llm/speech/test", headers=headers, files=files)
        assert tested.status_code == 200 and tested.json()["saved_to_library"] is False
        assert tested.json()["transcript"] == "어머니께 내복을 사드렸어요."
        assert not list((settings.STORAGE_ROOT.parent / "setup-tests").glob("*"))


def test_server_settings_guard_against_invented_endings(tmp_path):
    provider = whisper("그날은 비가 많이 왔습니다.")
    provider.transcribe(audio_path(tmp_path), language="ko")
    _, options = provider.model.calls[0]
    # Dropping text placed in silence needs word timestamps and the threshold together.
    assert options["word_timestamps"] is True
    assert options["hallucination_silence_threshold"] == 1.0
    assert options["temperature"] == 0.0
    assert options["condition_on_previous_text"] is False
