"""Compare speech-to-text candidates on recorded sentences with known text.

Recordings: data/eval/stt/<speaker>/<sentence id>.<ext>  (see evals/RECORDING.md)
Reports:    data/eval/reports/<time>-stt.{json,md}

Local Whisper candidates are free. CLOVA Speech is billed per call and runs only
with --clova and a key file. Speaker folders starting with "synthetic" or "clone"
are reported separately and never count toward the headline numbers.
"""
# ruff: noqa: T201

import argparse
import io
import json
import statistics
import subprocess
import time
import wave
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from app.core.config import settings
from app.speech import wav_for_speech

BACKEND = Path(__file__).resolve().parents[1]
SENTENCES = json.loads((BACKEND / "evals/stt_sentences.json").read_text("utf-8"))
RECORDINGS = BACKEND / "data/eval/stt"
REPORTS = BACKEND / "data/eval/reports"
CLOVA_KEY = BACKEND / "data/integrations/clova-speech.json"
AUDIO = {".m4a", ".wav", ".mp3", ".webm", ".ogg", ".flac", ".mp4", ".aac"}

# Server settings today, a variant aimed at invented endings, and other sizes.
SERVER = {"beam_size": 5, "vad_filter": True, "condition_on_previous_text": False}
WHISPER: dict[str, tuple[str, dict[str, Any]]] = {
    "turbo-current": ("large-v3-turbo", SERVER),
    "turbo-guarded": (
        "large-v3-turbo",
        {
            **SERVER,
            "temperature": 0.0,
            "word_timestamps": True,
            "hallucination_silence_threshold": 1.0,
            "no_repeat_ngram_size": 3,
            "vad_parameters": {"min_silence_duration_ms": 500, "speech_pad_ms": 200},
        },
    ),
    "large-v3": ("large-v3", SERVER),
    "small": ("small", SERVER),
}
# Endings Whisper tends to invent over silence; checked only when absent from the text.
INVENTED = ["감사합니다", "시청해주셔서", "구독", "다음영상", "뉴스", "고맙습니다"]


def normalize(text: str) -> str:
    return "".join(c for c in text.lower() if c.isalnum())


def align(reference: str, heard: str) -> tuple[int, int]:
    """Edit distance and the count of characters added after the reference ends."""
    rows, cols = len(reference) + 1, len(heard) + 1
    table = [[0] * cols for _ in range(rows)]
    for i in range(rows):
        table[i][0] = i
    for j in range(cols):
        table[0][j] = j
    for i in range(1, rows):
        for j in range(1, cols):
            table[i][j] = min(
                table[i - 1][j] + 1,
                table[i][j - 1] + 1,
                table[i - 1][j - 1] + (reference[i - 1] != heard[j - 1]),
            )
    i, j, trailing = rows - 1, cols - 1, 0
    while j > 0 and table[i][j] == table[i][j - 1] + 1:
        trailing, j = trailing + 1, j - 1
    return table[rows - 1][cols - 1], trailing


def samples_of(path: Path) -> tuple[np.ndarray, bytes, float]:
    recording = wav_for_speech(path)
    with wave.open(io.BytesIO(recording)) as source:
        frames = source.readframes(source.getnframes())
        seconds = source.getnframes() / source.getframerate()
    return (
        np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0,
        recording,
        seconds,
    )


class Whisper:
    def __init__(self, model: str, options: dict[str, Any], download: bool) -> None:
        from faster_whisper import WhisperModel

        self.options = options
        self.model = WhisperModel(
            model,
            device="cpu",
            compute_type="int8",
            download_root=str(settings.WHISPER_MODEL_DIR),
            local_files_only=not download,
        )

    def transcribe(self, samples: np.ndarray, _recording: bytes) -> str:
        segments, _ = self.model.transcribe(samples, language="ko", **self.options)
        return " ".join(s.text.strip() for s in segments).strip()


class Clova:
    def __init__(self) -> None:
        self.config = json.loads(CLOVA_KEY.read_text("utf-8"))

    def transcribe(self, _samples: np.ndarray, recording: bytes) -> str:
        import httpx

        params = {
            "language": "ko-KR",
            "completion": "sync",
            "fullText": True,
            "wordAlignment": False,
            "diarization": {"enable": False},
            "resultToObs": False,
        }
        response = httpx.post(
            self.config["invoke_url"].rstrip("/") + "/recognizer/upload",
            headers={"X-CLOVASPEECH-API-KEY": self.config["secret_key"]},
            data={"params": json.dumps(params)},
            files={"media": ("recording.wav", recording, "audio/wav")},
            timeout=120,
            follow_redirects=False,
        )
        response.raise_for_status()
        return str(response.json().get("text", "")).strip()


def make_synthetic(voice: str) -> None:
    """macOS only: read every sentence with a system voice to exercise the tool."""
    target = RECORDINGS / f"synthetic-{voice.lower()}"
    target.mkdir(parents=True, exist_ok=True)
    for item in SENTENCES:
        text = item["text"]
        if item.get("pause_seconds"):
            first, rest = text.split(". ", 1)
            text = f"{first}. [[slnc {item['pause_seconds'] * 1000}]] {rest}"
        aiff, final = target / f"{item['id']}.aiff", target / f"{item['id']}.wav"
        subprocess.run(["say", "-v", voice, "-o", str(aiff), text], check=True)
        subprocess.run(
            ["afconvert", "-f", "WAVE", "-d", "LEI16@16000", str(aiff), str(final)],
            check=True,
        )
        aiff.unlink()
        if item.get("trailing_silence_seconds"):
            with wave.open(str(final)) as source:
                params, frames = source.getparams(), source.readframes(10**9)
            quiet = b"\0\0" * params.framerate * item["trailing_silence_seconds"]
            with wave.open(str(final), "wb") as out:
                out.setparams(params)
                out.writeframes(frames + quiet)
    print(f"Wrote {len(SENTENCES)} synthetic recordings to {target}")


def make_clone(reference: Path, reference_text: str) -> None:
    """Read every sentence in a cloned voice (needs the tts extra). Simulation only."""
    from app import voice

    target = RECORDINGS / f"clone-{reference.stem}"
    target.mkdir(parents=True, exist_ok=True)
    sample = target / "_reference.wav"
    sample.write_bytes(wav_for_speech(reference, rate=voice.SAMPLE_RATE))
    provider = voice.OmniVoiceProvider()

    def speak(text: str) -> bytes:
        audio = provider.synthesize(
            text=text, sample=sample, sample_text=reference_text
        )
        with wave.open(io.BytesIO(audio)) as source:
            return source.readframes(source.getnframes())

    def quiet(seconds: int) -> bytes:
        return b"\0\0" * voice.SAMPLE_RATE * seconds

    for item in SENTENCES:
        if item.get("pause_seconds"):
            first, rest = item["text"].split(". ", 1)
            frames = speak(first + ".") + quiet(item["pause_seconds"]) + speak(rest)
        else:
            frames = speak(item["text"]) + quiet(
                item.get("trailing_silence_seconds", 0)
            )
        with wave.open(str(target / f"{item['id']}.wav"), "wb") as out:
            out.setparams((1, 2, voice.SAMPLE_RATE, 0, "NONE", "not compressed"))
            out.writeframes(frames)
        print("made", item["id"], flush=True)
    sample.unlink()
    print(f"Wrote {len(SENTENCES)} cloned recordings to {target}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--candidates", default="turbo-current,turbo-guarded,small")
    parser.add_argument("--speakers", default="")
    parser.add_argument("--clova", action="store_true", help="billed per call")
    parser.add_argument("--download", action="store_true", help="fetch missing models")
    parser.add_argument("--make-synthetic", metavar="VOICE", help="e.g. Yuna (macOS)")
    parser.add_argument("--make-clone", metavar="AUDIO", help="voice sample to clone")
    parser.add_argument("--clone-text", default="", help="what the sample says")
    args = parser.parse_args()
    if args.make_clone:
        if not args.clone_text:
            raise SystemExit("--make-clone needs --clone-text with the sample's words.")
        make_clone(Path(args.make_clone), args.clone_text)
        return
    if args.make_synthetic:
        make_synthetic(args.make_synthetic)
        return

    wanted = {s for s in args.speakers.split(",") if s}
    references = {item["id"]: item for item in SENTENCES}
    clips = []
    for folder in sorted(p for p in RECORDINGS.glob("*") if p.is_dir()):
        if wanted and folder.name not in wanted:
            continue
        for file in sorted(folder.iterdir()):
            if file.suffix.lower() in AUDIO and file.stem in references:
                clips.append((folder.name, references[file.stem], file))
    if not clips:
        raise SystemExit(f"No recordings under {RECORDINGS}. See evals/RECORDING.md.")

    names = [n for n in args.candidates.split(",") if n]
    if args.clova:
        if not CLOVA_KEY.is_file():
            raise SystemExit(f"--clova needs {CLOVA_KEY} (secret_key, invoke_url).")
        names.append("clova-speech")
    rows: list[dict[str, Any]] = []
    for name in names:
        try:
            engine: Any = (
                Clova()
                if name == "clova-speech"
                else Whisper(*WHISPER[name], args.download)
            )
        except KeyError:
            raise SystemExit(
                f"Unknown candidate {name}; choose {list(WHISPER)}"
            ) from None
        except Exception as exc:
            print(
                f"Skipping {name}: {type(exc).__name__} (model missing? use --download)"
            )
            continue
        for speaker, item, file in clips:
            samples, recording, seconds = samples_of(file)
            started = time.monotonic()
            try:
                heard = engine.transcribe(samples, recording)
            except Exception as exc:
                heard, failed = "", type(exc).__name__
            else:
                failed = None
            took = time.monotonic() - started
            reference, hypothesis = normalize(item["text"]), normalize(heard)
            distance, trailing = align(reference, hypothesis)
            invented = [
                w for w in INVENTED if w in hypothesis[-12:] and w not in reference
            ]
            rows.append(
                {
                    "candidate": name,
                    "speaker": speaker,
                    "sentence": item["id"],
                    "focus": item["focus"],
                    "reference": item["text"],
                    "heard": heard,
                    "cer": round(distance / max(1, len(reference)), 4),
                    "trailing_added": trailing,
                    "invented_ending": bool(invented) or trailing >= 4,
                    "seconds": round(took, 2),
                    "audio_seconds": round(seconds, 2),
                    "error": failed,
                }
            )
            print(
                f"{name:14} {speaker:16} {item['id']} CER {rows[-1]['cer']:.1%} {heard}"
            )

    def summary(selected: list[dict[str, Any]]) -> dict[str, Any] | None:
        if not selected:
            return None
        audio = sum(r["audio_seconds"] for r in selected)
        return {
            "clips": len(selected),
            "mean_cer": round(statistics.mean(r["cer"] for r in selected), 4),
            "median_cer": round(statistics.median(r["cer"] for r in selected), 4),
            "exact": sum(r["cer"] == 0 for r in selected),
            "invented_endings": sum(r["invented_ending"] for r in selected),
            "errors": sum(r["error"] is not None for r in selected),
            "seconds_per_audio_second": round(
                sum(r["seconds"] for r in selected) / max(audio, 0.01), 2
            ),
        }

    def synthetic(row: dict[str, Any]) -> bool:
        return row["speaker"].startswith(("synthetic", "clone"))

    done = [n for n in names if any(r["candidate"] == n for r in rows)]
    table = {
        name: {
            "real": summary(
                [r for r in rows if r["candidate"] == name and not synthetic(r)]
            ),
            "synthetic": summary(
                [r for r in rows if r["candidate"] == name and synthetic(r)]
            ),
        }
        for name in done
    }
    REPORTS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    (REPORTS / f"{stamp}-stt.json").write_text(
        json.dumps(
            {"tested_at": stamp, "summary": table, "rows": rows},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    lines = [f"# STT 비교 ({stamp})", ""]
    for kind, label in (
        ("real", "실제 녹음"),
        ("synthetic", "합성·복제 음성 (참고용)"),
    ):
        if not any(table[n][kind] for n in done):
            continue
        lines += [
            f"## {label}",
            "",
            "| 후보 | 건수 | 평균 글자 오류율 | 중앙값 | 완전 일치 | 지어낸 끝말 | 실패 | 음성 1초당 처리(초) |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
        for name in done:
            s = table[name][kind]
            if s:
                lines.append(
                    f"| {name} | {s['clips']} | {s['mean_cer']:.1%} | {s['median_cer']:.1%} | "
                    f"{s['exact']} | {s['invented_endings']} | {s['errors']} | {s['seconds_per_audio_second']} |"
                )
        lines.append("")
    lines += [
        "## 틀린 문장",
        "",
        "| 후보 | 화자 | 문장 | 초점 | 오류율 | 정답 | 들린 문장 |",
        "| --- | --- | --- | --- | ---: | --- | --- |",
    ]
    for r in sorted(rows, key=lambda r: (-r["cer"], r["candidate"])):
        if r["cer"] > 0 or r["invented_ending"]:
            lines.append(
                f"| {r['candidate']} | {r['speaker']} | {r['sentence']} | {r['focus']} | "
                f"{r['cer']:.1%} | {r['reference']} | {r['heard'] or r['error']} |"
            )
    (REPORTS / f"{stamp}-stt.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n" + "\n".join(lines[: lines.index("## 틀린 문장")]))
    print(f"Saved: data/eval/reports/{stamp}-stt.md")


if __name__ == "__main__":
    main()
