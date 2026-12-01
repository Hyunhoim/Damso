# 담소 개발 환경 만들기

저장소를 받은 뒤 내 컴퓨터에서 서버·앱·3D 서재를 켜는 방법입니다. 2026-11-30 기준이며 macOS(Apple Silicon)에서 확인했습니다. Windows 절차는 이전 문서를 옮긴 것으로, LLM·STT 교체 이후에는 다시 확인하지 못했습니다.

## 한눈에 보기

| 구성 | 기술 | 키 필요 |
| --- | --- | --- |
| 요약·꼬리질문 | Claude (`claude-opus-5-5`) | **Anthropic API 키** (각자 등록) |
| 음성 → 글 | Whisper `large-v3-turbo`, 내 컴퓨터에서 실행 | 없음 |
| 목소리 합성 | OmniVoice, 내 컴퓨터에서 실행 (선택 설치) | 없음 |
| 서버·DB | FastAPI, PostgreSQL 18 | 없음 (로컬 비밀값 자동 생성) |

## API 키는 저장소에 넣지 않습니다

- 키를 Git에 올리면 저장소를 볼 수 있는 누구나 그 키로 과금을 일으킬 수 있고, 공개 저장소라면 몇 분 안에 자동 수집됩니다. Anthropic도 유출된 키를 감지하면 정지시킵니다.
- 그래서 키는 각자 컴퓨터의 `damso-server/backend/data/integrations/anthropic.json`에만 저장하고, 이 폴더는 `.gitignore`로 제외돼 있습니다.
- 팀이 키 하나를 같이 쓴다면 비밀번호 관리자나 1:1 메시지로 전달하고, 받은 사람이 아래 3단계 화면에 붙여넣습니다. 채팅방·이슈·커밋에는 적지 않습니다.
- 가능하면 [Anthropic Console](https://console.anthropic.com/)에서 사람마다 키를 따로 발급하세요. 한 사람의 키만 폐기할 수 있고 사용량도 따로 보입니다.

## macOS / Linux

준비물: [Homebrew](https://brew.sh)(macOS), 여유 디스크 약 6GB(목소리 합성 포함 시 10GB).

```bash
brew update && brew install node uv postgresql@18
```

```bash
scripts/setup.sh
```

```bash
scripts/damso.sh start
```

1. `setup.sh`가 서버·앱·3D 서재의 의존성을 설치하고, 마지막에 Anthropic API 키를 한 번 물어봅니다. 붙여넣으면 내 컴퓨터에만 저장되고, Enter로 건너뛰면 3단계에서 등록할 수 있습니다. 목소리 합성까지 쓰려면 `scripts/setup.sh --with-voice`로 실행합니다.
2. `damso.sh start`가 DB를 만들고 서버(8000)·앱 미리보기(8081)·3D 서재(5174)를 켭니다. 처음에는 Whisper 모델(약 1.6GB)을 내려받습니다.
3. 설치 때 키를 넣지 않았다면 <http://127.0.0.1:8000/dev/llm>에서 등록합니다. 이 화면에서 등록하면 예시 7건이 바로 호출되어 사용량이 발생합니다.
4. <http://127.0.0.1:8081>에서 가입 → 가족 코드 연결 → 질문에 답합니다. 부모·자녀 계정이 하나씩 필요합니다(브라우저 두 개 또는 시크릿 창).

끌 때는 `scripts/damso.sh stop`, 상태는 `scripts/damso.sh status`, 로그는 `tmp/run/`에 있습니다.

`brew install postgresql@18`의 마지막 단계가 실패하면 `brew update` 후 `brew postinstall postgresql@18`을 실행하세요.

## Windows

준비물: Git, Node.js, [uv](https://docs.astral.sh/uv/). PostgreSQL은 스크립트가 프로젝트 전용으로 내려받습니다.

```powershell
npm ci --prefix damso-library
npm ci --prefix damso-mobile
cd damso-server/backend
uv sync --python 3.14
.venv/Scripts/python.exe -X utf8 scripts/run-local.py
```

다른 터미널에서 저장소 루트로 돌아와 화면을 켭니다.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-damso-preview.ps1
```

이후 3~4단계는 macOS와 같습니다. 목소리 합성은 `uv sync --python 3.14 --extra tts`로 설치합니다.

## 가벼운 컴퓨터라면

`damso-server/backend/.env.local`(첫 실행 때 자동 생성)에 아래 줄을 추가하면 작은 음성 인식 모델(약 460MB)을 씁니다. 정확도는 떨어집니다.

```
WHISPER_MODEL=small
```

## 확인 명령

| 대상 | 명령 |
| --- | --- |
| 서버 테스트 (전용 테스트 DB 사용) | `cd damso-server/backend && .venv/bin/python scripts/test-backend.py` |
| 앱 테스트·타입·린트 | `cd damso-mobile && npm test && npm run typecheck && npm run lint` |
| 3D 서재 빌드 | `cd damso-library && npm run build` |

서버 테스트는 `damso.sh start`로 DB가 켜져 있어야 합니다. AI 호출은 모두 모의 응답을 쓰므로 키와 사용량이 필요 없습니다.

## 더 읽을 문서

- [현재 구현 범위와 남은 일](README_DEVELOPMENT.md)
- [서버 실행·설정 상세](damso-server/backend/RUNBOOK.md) · [API 명세](damso-server/backend/API_CONTRACT.md)
- [앱 화면과 API 연결](damso-mobile/README.md) · [브랜치 운영](BRANCHES.md)
