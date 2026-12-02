# 담소 한국어 보이스 클로닝

Qwen3-TTS-12Hz-0.6B-Base를 PyTorch CPU에서 실행합니다. 화자가 동의한 녹음과 그 전사를 참조해 한국어 요약문을 읽습니다.

## Windows 설치와 실행

64비트 Python 3.12와 PowerShell을 사용합니다. 저장소 루트에서 실행하세요.

```powershell
cd damso-server/tts
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
New-Item -ItemType Directory -Force local
```

다음 세 파일을 준비합니다.

- `local/reference.wav` — 한 화자가 또렷하게 읽은 녹음
- `local/transcript.txt` — 녹음에서 실제로 읽은 문장 (UTF-8)
- `local/summary.txt` — 새로 낭독할 요약문 (UTF-8)

```powershell
.\.venv\Scripts\python.exe clone.py --reference local/reference.wav --transcript local/transcript.txt --summary local/summary.txt --output local/narration.wav
Start-Process local/narration.wav
```

## macOS

같은 디렉터리에서 Python 3.12로 설치합니다. 입력 파일은 위와 같이 준비합니다.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
mkdir -p local
.venv/bin/python clone.py --reference local/reference.wav --transcript local/transcript.txt --summary local/summary.txt --output local/narration.wav
afplay local/narration.wav
```

첫 실행은 공식 가중치를 Hugging Face 사용자 캐시에 내려받습니다. 생성에 성공하면 지정한 출력 파일을 모노 PCM WAV로 교체합니다. 한 프로세스에서 여러 번 생성할 때는 같은 `TorchVoiceCloner` 인스턴스의 `synthesize(text, reference, transcript, output)`를 재사용하면 모델 로딩을 한 번만 수행합니다.

`local/`과 `.venv/`는 Git에서 제외됩니다. 실제 녹음, 전사, 요약문, 가중치는 로컬에 보관하세요.

[Qwen 공식 모델과 보이스 클로닝 API](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base)
