"""Generate one Korean narration from local input files."""

import argparse
from pathlib import Path

from torch_clone import DEFAULT_TEMPERATURE, TorchVoiceCloner


def main():
    parser = argparse.ArgumentParser(description="Qwen3-TTS 한국어 보이스 클로닝")
    parser.add_argument("--reference", type=Path, required=True, help="참조 음성 WAV")
    parser.add_argument("--transcript", type=Path, required=True, help="참조 음성 전사 (UTF-8)")
    parser.add_argument("--summary", type=Path, required=True, help="읽을 요약문 (UTF-8)")
    parser.add_argument("--output", type=Path, required=True, help="결과 WAV")
    parser.add_argument("--temperature", type=float, default=DEFAULT_TEMPERATURE, help="샘플링 온도, 0이면 샘플링 없이 가장 확률 높은 토큰 선택 (기본값 %(default)s)")
    parser.add_argument("--seed", type=int, help="같은 조건에서 결과를 비교할 때 쓸 난수 시드")
    args = parser.parse_args()
    try:
        if args.seed is not None:
            import torch
            if not 0 <= args.seed < 2**63:
                parser.error("--seed는 0 이상 2^63 미만이어야 합니다.")
            torch.manual_seed(args.seed)
        output = TorchVoiceCloner().synthesize(
            args.summary.read_text(encoding="utf-8-sig"),
            args.reference,
            args.transcript.read_text(encoding="utf-8-sig"),
            args.output,
            temperature=args.temperature,
        )
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
    print(output)


if __name__ == "__main__":
    main()
