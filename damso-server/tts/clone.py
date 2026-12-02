"""Generate one Korean narration from local input files."""

import argparse
from pathlib import Path

from torch_clone import TorchVoiceCloner


def main():
    parser = argparse.ArgumentParser(description="Qwen3-TTS 한국어 보이스 클로닝")
    parser.add_argument("--reference", type=Path, required=True, help="참조 음성 WAV")
    parser.add_argument("--transcript", type=Path, required=True, help="참조 음성 전사 (UTF-8)")
    parser.add_argument("--summary", type=Path, required=True, help="읽을 요약문 (UTF-8)")
    parser.add_argument("--output", type=Path, required=True, help="결과 WAV")
    args = parser.parse_args()
    try:
        output = TorchVoiceCloner().synthesize(
            args.summary.read_text(encoding="utf-8-sig"),
            args.reference,
            args.transcript.read_text(encoding="utf-8-sig"),
            args.output,
        )
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
    print(output)


if __name__ == "__main__":
    main()
