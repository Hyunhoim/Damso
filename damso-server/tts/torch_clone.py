"""Korean zero-shot narration using Qwen3-TTS Base and PyTorch."""

import math
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

MODEL = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"


# HF generate() rejects temperature=0, so 0 means greedy decoding
# (the temperature -> 0 limit) for both the talker and the sub-talker.
DEFAULT_TEMPERATURE = 1.2


class TorchVoiceCloner:
    def __init__(self):
        self._model = None

    def synthesize(
        self, text: str, reference: Path, transcript: str, output: Path,
        *, temperature: float = DEFAULT_TEMPERATURE,
    ) -> Path:
        """Write a mono PCM WAV. Reuse this instance to keep the model loaded."""
        if not math.isfinite(temperature) or temperature < 0:
            raise ValueError("temperature는 0 이상의 유한한 수여야 합니다.")
        if not text.strip() or not transcript.strip():
            raise ValueError("요약문과 참조 전사를 모두 입력하세요.")
        if not reference.is_file():
            raise FileNotFoundError(f"참조 녹음을 찾을 수 없습니다: {reference}")
        if output.suffix.lower() != ".wav":
            raise ValueError("출력 파일 확장자는 .wav여야 합니다.")
        if output.resolve() == reference.resolve():
            raise ValueError("참조 녹음과 다른 출력 경로를 지정하세요.")

        import numpy as np
        import soundfile as sf
        import torch
        from huggingface_hub import snapshot_download
        from qwen_tts import Qwen3TTSModel

        if self._model is None:
            model_dir = snapshot_download(
                MODEL, allow_patterns=["*.json", "*.txt", "*.safetensors"]
            )
            self._model = Qwen3TTSModel.from_pretrained(
                model_dir, device_map="cpu", dtype=torch.float32, attn_implementation="eager"
            )
        sampling = (
            {"do_sample": False, "subtalker_dosample": False}
            if temperature == 0
            else {"temperature": temperature}
        )
        with torch.inference_mode():
            waveforms, sample_rate = self._model.generate_voice_clone(
                text=text.strip(),
                language="Korean",
                ref_audio=str(reference.resolve()),
                ref_text=transcript.strip(),
                **sampling,
            )
        samples = np.asarray(waveforms[0])
        if samples.ndim != 1 or samples.size == 0 or not np.isfinite(samples).all():
            raise ValueError("합성 결과가 유효한 모노 오디오가 아닙니다.")
        output.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=output.parent, delete=False) as temp:
            temp_path = Path(temp.name)
        try:
            sf.write(temp_path, samples, sample_rate, format="WAV", subtype="PCM_16")
            os.replace(temp_path, output)
        finally:
            temp_path.unlink(missing_ok=True)
        return output
