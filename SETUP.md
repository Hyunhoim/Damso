# 담소 개발 환경 만들기

저장소를 받은 뒤 내 컴퓨터에서 서버·앱·3D 서재를 켜는 방법입니다. macOS/Linux와 Windows의 실행 명령을 아래에 정리했습니다.

## 한눈에 보기

| 구성 | 기술 | 키 필요 |
| --- | --- | --- |
| 요약·꼬리질문 | HyperCLOVA X HCX-007 | CLOVA Studio API 키 |
| 음성 → 글 | CLOVA Speech 장문 인식 | Secret Key와 Invoke URL |
| 목소리 합성 | OmniVoice, 내 컴퓨터에서 실행 (선택 설치) | 없음 |
| 서버·DB | FastAPI, PostgreSQL 18 | 없음 (로컬 비밀값 자동 생성) |

## API 키는 저장소에 넣지 않습니다

CLOVA Studio 키와 CLOVA Speech 설정은 로컬 설정 화면에서 등록합니다. 등록 값은 Git에서 제외된 `damso-server/backend/data/integrations/`에 저장됩니다.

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

1. `setup.sh`가 서버·앱·3D 서재의 의존성을 설치합니다. 목소리 합성도 쓰려면 `scripts/setup.sh --with-voice`를 실행합니다.
2. `damso.sh start`가 DB를 만들고 서버(8000)·앱 미리보기(8081)·3D 서재(5174)를 켭니다.
3. <http://127.0.0.1:8000/dev/llm>에서 CLOVA Speech와 HCX-007 설정을 등록합니다. 이 화면에서 등록하면 예시 7건이 바로 호출되어 사용량이 발생합니다.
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

Windows Android 실기기·에뮬레이터와 팀 서버 연결 방법은 [모바일 실행 안내](damso-mobile/README.md#Windows-Android-에뮬레이터)를 참고하세요.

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
