# 담소 백엔드 실행·운영 안내

## 간편로그인 콘솔 등록과 실행 (2026-11-30)

참고한 실제 서비스와 적용 판단:

- [오늘의집 고객센터](https://ohou.se/contact_us)는 소셜 가입 계정·이메일 충돌에 대한 별도 안내를 제공합니다. 담소는 이메일만으로 자동 병합하지 않고 기존 로그인 후 연결하는 경로를 택했습니다.
- [숨고 공식 개인정보 안내](https://frontend-next.soomgo.com/terms/privacy/2026-10-22)는 카카오·네이버 가입의 SNS 계정 정보를 별도로 다룹니다. 담소도 제공자 식별정보와 자체 사용자·가족 기록을 분리했습니다. 이는 공개 안내를 참고한 설계 판단이며 해당 앱의 내부 서버 구현을 확인한 것은 아닙니다.
- 프로토콜은 [카카오 REST API](https://developers.kakao.com/docs/latest/ko/kakaologin/rest-api), [네이버 로그인 API](https://developers.naver.com/docs/login/api/api.md), [Google 서버 OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Expo WebBrowser](https://docs.expo.dev/versions/v58.0.0/sdk/webbrowser/)를 기준으로 구현했습니다.

이메일 가입과 함께 카카오·Google·네이버 로그인, 최초 이름·부모/자녀 역할 확인, 계정 연결·해제를 구현했습니다. 개발자 콘솔 등록 전에는 소셜 시작 요청에 503과 준비 중 안내를 반환합니다. 실제 인증으로 가장하는 임시 키나 운영용 모의 로그인 API는 없습니다.

`backend/.env.local`에 `.env.example`의 OAUTH_* 및 각 CLIENT_ID/CLIENT_SECRET을 설정한 뒤 API를 다시 실행합니다. 실제 키를 Git·Expo 공개 환경변수에 넣지 마세요. DB는 `alembic upgrade head`가 필요합니다. 이번 `e2e203000002`는 이메일을 선택 항목으로 넓히고 기존 사용자 password_enabled를 true로 유지하며 인증 테이블을 추가합니다. `kdh`의 음성 기능 마이그레이션과 향후 통합할 때는 두 head의 병합 revision이 필요합니다. 기존 음성 기능을 덮어쓰는 변경은 포함하지 않습니다.

개발용 제공자 콜백은 다음 주소입니다. 제공자 콘솔에는 `damso://...`가 아니라 아래 **서버 콜백**을 등록합니다.

- 카카오: `http://127.0.0.1:8000/api/v1/login/social/kakao/callback`
- Google: `http://127.0.0.1:8000/api/v1/login/social/google/callback`
- 네이버: `http://127.0.0.1:8000/api/v1/login/social/naver/callback`

카카오는 카카오 로그인 활성화·REST API 키와 (활성화했다면) Client Secret을 설정합니다. Google은 웹 애플리케이션 OAuth 클라이언트 ID·Secret과 동의 화면/테스트 사용자를 준비합니다. 네이버는 로그인 API를 선택한 애플리케이션의 Client ID·Secret과 서비스 URL·Callback URL을 등록합니다. 닉네임·이메일은 필요한 최소 범위만 요청하고, 실제 운영자·서비스에 맞는 개인정보 처리방침과 약관 주소를 콘솔에 등록합니다. 공개 운영 시 OAUTH_PUBLIC_BASE_URL과 세 콜백을 실제 HTTPS 주소로 바꿉니다.

앱 복귀 주소는 OAUTH_REDIRECT_URIS의 정확한 허용 목록으로 관리합니다. 기본 웹은 localhost/127.0.0.1:8081의 `/auth/callback`, 네이티브는 `damso://auth/callback`입니다. 웹 호스팅은 이 경로도 index.html로 전달해야 합니다. 휴대폰 시스템 브라우저도 접근 가능한 API 주소가 필요하며 개발 PC의 loopback 주소를 임의로 휴대폰 LAN 주소로 바꾸지 마세요. USB reverse를 쓰거나 접근 가능한 HTTPS 개발 서버로 맞춥니다.

실제 휴대폰(Expo Go)으로 시험할 때는 `scripts/damso.sh phone`을 씁니다. 각자 ngrok 계정의 무료 고정 도메인을 `backend/.env.local`의 `DAMSO_PHONE_URL=https://<도메인>.ngrok-free.app`에 넣고 `ngrok config add-authtoken`으로 인증해 둡니다. 이 모드는 API를 그 도메인으로 공개하고 서버의 OAUTH_PUBLIC_BASE_URL과 앱의 EXPO_PUBLIC_API_URL을 그 주소로 맞추며, 앱 번들은 Expo 터널(`exp://…exp.direct`)로 내보냅니다. 제공자 콘솔에는 `https://<도메인>/api/v1/login/social/<제공자>/callback`도 추가로 등록합니다. 개발 서버가 인터넷에 열리므로 시험이 끝나면 `scripts/damso.sh stop`으로 끕니다. 3D 서재(5174)는 이 모드에서 휴대폰에 열리지 않습니다.

새 Expo 공식 모듈 expo-web-browser·expo-crypto를 추가했고 SDK 58 내 호환 패치를 적용했습니다. Android/iOS 설치 앱은 다시 빌드해야 합니다. Expo Go에서 고정 scheme 인증을 실제 앱과 동일하게 시험하지 않습니다. 실제 제공자 테스트에는 콘솔 키·허용 사용자·일치하는 콜백 설정이 필요합니다.

검증은 `scripts/test-backend.py`의 독립 damso_test DB에서 수행하며 실제 제공자 HTTP는 MockTransport로 대체합니다. 브라우저 E2E도 제공자 인증 페이지와 사용자 정보를 가상 응답으로 대체했습니다. 이 결과가 실제 카카오·Google·네이버 계정 로그인이나 Android/iPhone 인증 복귀를 검증한 것은 아닙니다. 운영 reverse proxy·관측 도구에서도 인증 콜백의 query와 Authorization을 기록하지 않도록 설정해야 합니다.

FastAPI + PostgreSQL 기반 앱 서버입니다. 공식 Full Stack FastAPI Template의 인증·DB·마이그레이션 구조를 바탕으로 담소 기능을 추가했습니다. React 웹 프론트엔드는 가져오지 않았습니다. 원본 정보는 [UPSTREAM.md](UPSTREAM.md), 라이선스는 [LICENSE](LICENSE)를 참고하세요.

## 구현 범위

| 영역 | 동작 |
| --- | --- |
| 계정 | 이메일 가입, 부모/자녀 역할, Argon2 암호화, 로그인, 토큰 갱신, 현재/전체 기기 로그아웃, 비밀번호 변경, 탈퇴 |
| 가족 | 부모 1명 + 자녀 1명, 6자리 코드, 30분 만료, 재발급 시 이전 코드 무효화, 상대 확인, 연결 해제 |
| 질문 | 한국 시간 기준 역할별 일일 질문, 부모가 자녀에게 보내는 개별 질문, 미답변 개별 질문 취소 |
| 답변 | 글·음성 초안, 수정, 제출, 삭제. 제출하면 상대가 답하지 않아도 즉시 공개 |
| 기억의 서재 | 날짜·역할별 조회, 페이지 구분, 댓글, 공감. 2D/3D 화면은 같은 기록 API 사용 |
| 음성 | 오디오 형식 검사, 비공개 파일 저장, 권한 검사 후 재생·구간 요청, 삭제 |
| 설정 | 이름, 글자 크기 1.0~1.5, 알림 사용 여부, 알림 시간 저장 |
| 알림 | 가족 연결·질문·기록·댓글·공감의 앱 내부 알림, 읽음 처리 |
| STT·LLM | Whisper(로컬) 전사, Claude 호출·워커, 키 입력·테스트 화면, DB 작업 큐·재시도, 원문·전사·요약 초안 분리 |

**로컬 Whisper 전사와 Claude 요약을 사용합니다.** Whisper 모델이나 Claude 키가 준비되지 않으면 해당 작업은 `waiting_provider`에서 기다립니다. 키 등록 후 대기 작업이나 실호출 테스트에서 API 사용량이 발생합니다. 음성 클로닝은 아래 ‘목소리 합성’ 절을 참고하세요.

## macOS·Linux 실행

PostgreSQL을 직접 설치해야 합니다(macOS: `brew install postgresql@18`). `scripts/postgres-local.py`가 PATH 또는 Homebrew에서 `pg_ctl`을 찾아 `backend/data/postgres`에 프로젝트 전용 DB를 127.0.0.1:5433으로 띄웁니다. 시스템 서비스로 등록하지 않습니다. 아래 Windows 명령의 `.venv/Scripts/python.exe -X utf8`은 `.venv/bin/python`으로 바꿔 실행합니다.

```bash
cd damso-server/backend
uv sync --python 3.14
.venv/bin/python scripts/run-local.py
```

## Windows 실행

Python **3.14 이상**, `uv`가 필요합니다. 현재 작업 환경에는 `.venv`와 프로젝트 내부 Python 런타임을 준비해 두었습니다.

```powershell
cd damso-server/backend
uv sync --python 3.14
.venv/Scripts/python.exe -X utf8 scripts/run-local.py
```

의존성이 이미 설치되어 있으면 마지막 명령만 실행하세요. 설정 파일 최초 생성 → PostgreSQL → 마이그레이션 → 관리자·질문 생성 → API와 AI 워커 순서로 실행합니다. 기존 설정·계정·질문은 덮어쓰지 않습니다. 키 파일은 워커가 다시 읽으므로 키 등록 때 재시작할 필요가 없습니다.

- API 문서: <http://127.0.0.1:8000/docs>
- STT·Claude 키 등록: <http://127.0.0.1:8000/dev/llm>
- 생존 확인: <http://127.0.0.1:8000/health/live>
- 실제 DB 연결 확인: <http://127.0.0.1:8000/health/ready>
- API 요청 순서: [API_CONTRACT.md](API_CONTRACT.md)

PostgreSQL 18.6은 `127.0.0.1:5433`에서 동작합니다. 개발 DB는 `app`, 별도 테스트 DB는 `damso_test`입니다. 공식 EDB Windows 바이너리를 `tmp/postgresql/`에 준비하며 시스템 서비스·전역 DB를 설치하지 않습니다. 한글 경로 문제를 피하려고 임시 폴더에 프로젝트를 가리키는 junction을 만들지만, 실제 데이터는 `backend/data/postgres/`에 저장합니다.

`Ctrl+C`는 API와 함께 실행한 AI 워커를 종료합니다. DB는 유지됩니다. DB 종료 전 API를 종료하세요.

```powershell
.venv/Scripts/python.exe -X utf8 scripts/postgres-local.py status
.venv/Scripts/python.exe -X utf8 scripts/postgres-local.py stop
```

## 설정과 데이터

`backend/.env.local`은 DB·JWT·관리자 설정입니다. 상위 `damso-server/.env.local`의 기존 AI 키 파일과 별개이며 해당 파일을 읽거나 덮어쓰지 않습니다. 두 파일 모두 Git 추적 대상에서 제외합니다.

키 입력 화면은 Anthropic API 키를 `backend/data/integrations/anthropic.json`에 저장합니다. STT는 키가 없고 Whisper 모델 파일을 `backend/data/whisper`에 둡니다.

| 변수 | 용도 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL 주소. 로컬 도우미는 `postgres@127.0.0.1:5433/app`만 지원 |
| `SECRET_KEY` | JWT 서명·코드·토큰 해시 키. 변경 시 기존 로그인과 연결 코드 사용 불가 |
| `FIRST_SUPERUSER`, `FIRST_SUPERUSER_PASSWORD` | 최초 관리자 생성. 기존 계정 비밀번호를 자동 변경하지 않음 |
| `FRONTEND_HOST` | 기본 브라우저 허용 주소. 기본 `http://localhost:8081` |
| `BACKEND_CORS_ORIGINS` | 추가 허용 주소 JSON 배열. 기본 `["http://127.0.0.1:8081"]` |
| `STORAGE_ROOT` | 비공개 음성 경로. 기본 `backend/data/audio/` |
| `MAX_AUDIO_BYTES` | 파일 한도. 기본 25 MiB |
| `MAX_AUDIO_SECONDS` | 파일에서 길이 판독이 가능한 경우 적용하는 한도. 기본 600초 |
| `SMTP_*`, `EMAILS_FROM_EMAIL` | 선택 사항. 미설정 시 비밀번호 복구 요청은 503 |
| `ANTHROPIC_CONFIG_FILE` | Anthropic API 키 비공개 설정 파일 위치. API와 워커는 같은 파일을 사용해야 함 |
| `TTS_MODEL`, `TTS_MODEL_DIR` | 목소리 합성 모델(기본 `k2-fsa/OmniVoice`)과 저장 위치(약 3GB). 선택 의존성 `uv sync --extra tts`가 없으면 합성 요청은 대기 상태로 남음 |
| `WHISPER_MODEL`, `WHISPER_MODEL_DIR` | 로컬 전사 모델 이름(기본 `large-v3-turbo`, 가벼운 환경은 `small`)과 저장 위치. API와 워커가 공유 |
| `ENABLE_LLM_SETUP_UI` | 기본 false. `run-local.py`가 로컬 실행에만 true로 설정 |

로그인·코드 추측·업로드 등에 PostgreSQL 기반 요청 제한을 적용합니다. 일반 본문은 1 MiB, 업로드 본문은 파일 한도 + 1 MiB로 제한합니다. WAV, MP3, M4A/MP4, WebM/Matroska, Ogg, FLAC을 검사하며 비디오·재생 목록·외부 URL 참조를 허용하지 않습니다. 길이 정보가 없는 음성에도 파일 크기 제한은 항상 적용합니다.

- 초안, 수정 전 원문, 전사문, AI 요약 초안은 작성자만 조회합니다.
- `/submit`에서 확정한 글만 공개합니다. 원본 음성은 `share_audio: true`를 명시해야 공유합니다. 글에서 지운 부분이 음성으로 노출되는 것을 방지하기 위한 구분입니다.
- AI는 원문을 덮어쓰거나 자동 제출하지 않습니다. 작성자가 `/submit`을 요청하면 기본적으로 생성된 요약 초안을 공개합니다. `text`로 직접 확정한 글을 보내거나 `use_summary:false`로 원문을 선택할 수 있습니다. 이미 공개된 기록은 뒤늦은 AI 처리로 바뀌지 않습니다.
- 연결 해제 후 각자 본인 기록을 보관합니다. 이전 상대·새 상대에게 과거 연결 기록을 공개하지 않습니다.
- 제출한 본문은 조용히 덮어쓸 수 없습니다. 삭제 후 다시 작성합니다. 답변 삭제 후 연결되지 않은 음성도 별도로 삭제할 수 있습니다. 탈퇴하면 본인 음성 파일도 제거합니다.
- 날짜는 `Asia/Seoul`, DB 시각은 UTC입니다. 기본 질문은 부모 10개·자녀 10개를 순환합니다. 서비스 질문 수는 콘텐츠 기획에 맞춰 늘리세요.

## STT·LLM 연결

STT는 `app/speech.py`의 faster-whisper 어댑터를 사용합니다. 비공개 로컬 음성을 16 kHz·모노 PCM으로 변환해 서버 안에서 전사하며 음성을 외부로 보내지 않습니다. 모델은 `scripts/prepare-whisper.py`가 처음 한 번 Hugging Face에서 내려받고(`large-v3-turbo` 약 1.6GB, `small`은 약 460MB), 모델이 없으면 STT 작업은 `waiting_provider`로 대기합니다.


LLM은 `app/llm.py`의 Claude 제공자(공식 `anthropic` SDK, 구조화 출력)를 사용합니다. 안전 분류기가 요청을 거절하면 서버 측 대체 모델로 한 번 더 처리합니다. `python -m app.worker`는 반복 실행, `--once`는 최대 한 작업만 처리합니다. 음성→STT→LLM은 두 번의 작업 처리이므로 단일 `--once`로 전체 흐름이 끝나지 않습니다. 키가 없으면 외부 호출 없이 기다립니다. API를 직접 `uvicorn`으로 실행했다면 워커도 별도 실행해야 합니다. 로컬 실행 스크립트와 Docker 구성은 워커를 함께 준비합니다.

공통 프롬프트는 `app/prompts/damso_v1.txt`, 버전은 `damso-v1.11`입니다. 작성자 관점의 1인칭 요약과 전사문 말투 유지(auto, 기본)와 선택적 고정 문체(diary), 원문 사실·부정·불확실성 보존, 무리한 감정 창작 금지, 단일 존댓말 꼬리질문, 대화 중단 존중을 지시합니다. 입력은 system 지시와 분리된 user JSON으로 전달합니다. Claude의 구조화 출력을 사용합니다.

음성 → STT 작업 → 전사 성공 → LLM 작업 순서입니다. 글이 명시되면 그 글을 입력으로 사용합니다. LLM은 `status`, `title`, `summary`, `follow_up_question`을 반환하고, 질문이 없으면 빈 문자열을 서버에서 null로 바꿉니다. 필드·타입·길이를 검사하며 잘못된 결과는 원문을 보존한 채 실패로 기록합니다. 실패 작업은 최대 3회 시도합니다. 원문 수정 시 revision을 올리고 이전 작업 결과를 폐기합니다. HTTP 호출 중 DB 잠금을 유지하지 않고, 중단된 running 작업은 3분 뒤 다시 확보할 수 있습니다.

호출 주소는 고정되어 있으며 리다이렉트·환경 프록시를 사용하지 않습니다. 시간·응답 크기 제한과 정해진 오류 코드만 사용하며 키·원문을 포함할 수 있는 외부 오류 메시지는 반환하지 않습니다. 이 제한과 프롬프트만으로 모든 인젝션·내용 누락이 해결되는 것은 아닙니다.

## 키 등록과 순차 테스트

`/dev/llm`은 개발 PC의 loopback 접속만 허용하며, 다른 origin·위조 Host·CSRF 헤더 없는 쓰기를 거절합니다. 기본 설정에서는 비활성화되므로 공개 운영 관리화면으로 쓰지 않습니다. 브라우저에 URL을 직접 입력해 열어주세요.


Anthropic API 키 등록 후에는 예시 7건을 순서대로 호출합니다. '형식 확인'은 내용의 정확성을 보증하지 않습니다. 직접 입력한 테스트도 서재에 자동 저장하지 않습니다. CLI 검증은 아래처럼 수행합니다.

```powershell
.venv/Scripts/python.exe -X utf8 scripts/test-claude-live.py
.venv/Scripts/python.exe -X utf8 scripts/test-claude-storage.py
.venv/Scripts/python.exe -X utf8 scripts/evaluate-ai.py
```

첫 명령은 합성 예시 7건을 실호출합니다. 두 번째는 **damso_test만 초기화**하고 합성 계정으로 실제 워커 → 요약 초안 → 제출 → 자녀 서재 공개를 한 번 실호출합니다. 세 번째 명령은 합성 전사문으로 Claude의 요약과 꼬리질문을 평가합니다. 세 명령 모두 실제 API 사용량이 발생하며 `data/llm-tests/`에 키 없는 보고서를 저장합니다. 일반 회귀 테스트는 모의 응답만 사용합니다.

## Docker와 외부 배포

```powershell
cd damso-server
docker compose --env-file backend/.env.local -f compose.backend.yml up --build -d
```

Compose는 DB 마이그레이션·시드와 Whisper 모델 준비가 끝나면 API·워커를 시작합니다. 첫 실행 시 `prepare-whisper`가 Hugging Face에서 모델을 받아 `damso-whisper-data` 볼륨에 저장합니다. API와 워커는 볼륨을 읽기 전용으로 공유하고 재시작 시 재사용합니다. 다운로드 실패 시 `docker compose --env-file backend/.env.local -f compose.backend.yml logs prepare-whisper`에서 확인할 수 있습니다.

Claude를 쓰려면 공유 integrations 볼륨에 `anthropic.json`을 등록하세요. 로컬 키 파일은 자동 복사되지 않으며 OmniVoice는 기본 이미지에 포함되지 않습니다. 네이티브 DB와 Docker DB는 별도 저장소를 쓰며 둘 다 기본 호스트 포트가 5433입니다.

외부 배포에는 HTTPS 프록시, 실제 프론트 주소, 별도 저장 볼륨과 앱 전용 DB 계정을 설정하세요. 로컬 postgres 슈퍼유저는 개발용입니다. 전달 헤더를 신뢰할 프록시 IP도 제한해야 IP별 요청 제한이 올바르게 동작합니다. 현재 로컬 실행은 proxy headers를 비활성화합니다.

백업은 DB와 음성 디렉터리, 비밀 설정 파일을 함께 보관해야 합니다. API를 중지한 상태에서 `pg_dump -Fc`와 음성 디렉터리 복사로 같은 시점의 백업을 남기고, 별도 DB에서 복원을 먼저 검증하세요. `data/postgres` 삭제 또는 `docker compose down -v`는 데이터 삭제를 의미합니다.

## 검증·유지관리

```powershell
cd damso-server/backend
.venv/Scripts/python.exe -X utf8 scripts/test-backend.py
.venv/Scripts/ruff.exe check app integration checks
.venv/Scripts/ruff.exe format app integration checks --check
.venv/Scripts/mypy.exe app
.venv/Scripts/ty.exe check app
.venv/Scripts/python.exe -X utf8 -m alembic check
.venv/Scripts/python.exe -X utf8 -m app.maintenance
```

테스트는 `damso_test`만 초기화합니다. 원본 템플릿의 `tests/`는 현재 정책과 다른 과거 테스트이므로 직접 실행하지 마세요. 만료 세션·코드·요청 제한 기록은 `app.maintenance`로 정리합니다. 이 명령은 사용자·이야기·음성을 지우지 않습니다.

## 가족 호칭 표시

자녀는 `PATCH /api/v1/families/me/settings`에 `{"parent_label":"어머니"}`를 보내 현재 연결에서 사용할 부모님 호칭을 저장합니다. 기본값은 성별을 가정하지 않는 `부모님`이며, `엄마`, `아빠`, `어머니`, `아버지` 중 선택할 수 있습니다. 설정은 자녀 본인에게만 적용되고 연결 해제 후 새 가족에 계승되지 않습니다. 서재 응답의 `author_story_label`을 표시하면 `어머니의 이야기`, `나의 이야기`, `민수의 이야기`처럼 읽는 사람에 맞게 나타납니다. 본문 문자열을 치환하지 않으며 기존 저장 본문을 다시 생성하지 않습니다.

로그인 전 미리보기의 호칭은 기기 내 설정이고, 로그인 후 호칭은 자녀의 연결별 서버 설정에 저장합니다.

## 첫 설정과 자동 말투 정리 (2026-10-20)

모바일 `/onboarding`에서 호칭을 설정하고 말투 유지 안내를 확인합니다. 문체 선택 단계는 제거했습니다. 기본 `auto`는 원문의 존댓말·반말·회상형 표현을 살린 1인칭이며 말투가 모호하면 해요체를 씁니다. 반복을 줄여도 원문에 없는 감정·반응·사실은 추가하지 않습니다. LLM 입력은 음성이 아닌 전사문입니다.

설정에서만 고정 문체(diary)를 선택할 수 있습니다. 서버는 프로필의 `summary_style`을 저장하고 워커가 작업 시작 시 작성자 설정을 읽어 서버가 관리하는 지시를 사용합니다. 신규 계정 기본값은 auto입니다. `c5e202100001` 마이그레이션은 이전 필수 선택을 auto로 전환하며 기존 초안·공개 본문은 수정하지 않습니다. 모바일도 이전 설정의 호칭·역할·완료 여부를 보존하며 auto로 전환합니다.

로그인 후 문체는 서버 프로필에 저장하고 프론트에도 동기화합니다. 로그인 전 미리보기 설정만 기기 내 저장을 사용합니다. 모의 API·회귀 검사로 배선을 검증했으며 v1.6의 Speech→HCX 실호출 1건은 연결 검증 기록에 남겼으며 실제 사용자 음성이나 TTS 청취 평가는 하지 않았습니다. 과거 실호출 보고서는 당시 프롬프트의 결과입니다.

현재 문체는 `auto`, `diary`만 지원합니다. `c6e202100001`은 삭제된 conversational/formal 설정을 auto로 전환합니다. 기존 이야기와 diary 선택은 유지합니다.


## 재답변·추가 질문 확인

마이그레이션 c7e202100001 이후 워커를 실행합니다. 모바일 설정의 로그인에서 가족 연결을 마친 계정으로 접속하면 실제 질문·서재·요약을 사용합니다. access token은 메모리, refresh token은 네이티브 보안 저장소/웹 탭 sessionStorage에 보관해 로그인 복원을 지원합니다. 앱에 가입·코드 발급·상대 확인 화면을 제공합니다.

웹은 http://localhost:8081, API 기본값은 http://127.0.0.1:8000 입니다. 실기기에서는 EXPO_PUBLIC_API_URL에 기기에서 접근 가능한 서버 주소를 지정하고 배포 시 HTTPS를 사용합니다. API 키는 모바일이 아닌 서버의 로컬 개발 설정 화면에만 등록합니다. 녹음 권한은 사용자가 녹음 시작을 눌렀을 때 요청합니다.

2026-10-20 검증: 서버 74개, 모바일 기존 테스트 6개, 타입·린트·웹 export 통과. alembic check에서 추가 변경 없음. HCX 실제 3개 상태 호출과 브라우저의 no_story→재답변→요약 확인→공개→상대방의 다음 날 예약 흐름을 확인했습니다. 실제 날짜를 기다린 검증 대신 날짜를 고정한 서버 테스트로 다음 날 노출을 확인했습니다. Android/iOS 실기기 녹음·빌드와 OS 푸시 알림은 검증/구현 범위에 포함되지 않습니다.


## 2026-10-21 사진·앨범·질문 3개 한도

`c8e202100001`로 업그레이드한 뒤 API와 워커를 다시 시작합니다. StoryPhoto 테이블과 종류별 추가 질문 유일 제약이 추가됩니다. 현재 로컬 앱 DB와 테스트 DB에 적용했습니다. 사진도 STORAGE_ROOT의 비공개 파일이므로 DB와 파일을 함께 백업합니다. 공개 정적 디렉터리에 연결하지 않습니다.

최신 질문 정책과 사진 API는 API_CONTRACT.md의 2026-10-21 절을 따릅니다. 서버 82개 검사를 통과했고, 동시 질문 발송 제한·기본/AI/가족 예약 3개 공존·사진 권한·메타데이터 제거·가족 해제·삭제 정리를 확인했습니다. 테스트는 모의 AI 제공자를 사용하여 외부 API 비용이 발생하지 않습니다.

브라우저에서 이야기 사진 등록·확대·가족 앨범 표시와 세 가지 손글씨 전환을 확인했습니다. Android/iOS 사진 선택과 HEIC 변환은 실기기 확인이 남아 있습니다. HEIC 파일을 서버에 직접 보내는 것은 지원하지 않습니다.


### 원문·원음 조회 추가 검증

`c9e202100001` 마이그레이션으로 원문 텍스트 공유 선택을 추가했습니다. 기존 데이터는 false를 유지합니다. API와 워커 재시작 후 85개 서버 테스트 및 Alembic 모델 일치를 확인했습니다. 작성자만 공유 변경, 명시적 가족 공유·해제, 원음 Range 재생, 가족 종료 시 접근 차단을 검사합니다.

웹에서는 인증 후 임시 Blob URL로 원음을 재생하고 화면을 닫으면 플레이어와 URL을 해제합니다. 네이티브는 Bearer 헤더를 붙여 원래 미디어 경로를 사용합니다. 실제 Android/iOS 청취는 별도 확인이 필요합니다. 브라우저 재생 검증에는 합성한 테스트음을 사용했으며 실제 발화/STT 정확도 평가는 하지 않았습니다.

## 2026-11-23 전체 점검

서버 회귀 검사 93개 및 ruff·mypy·ty를 통과했습니다. 기존 실제 app DB 대신 damso_test만 초기화했습니다. 데이터 모델 변경은 없어 새 마이그레이션은 없습니다. 이전 작업 실패가 재답변의 처리 상태에 섞이지 않도록 현재 revision만 반환합니다.

`GET /answers/{id}/input-history`와 `POST /answers/{id}/input-history/{revision}/restore`로 본인 초안의 직전 입력을 복구합니다. 복구도 기존 replace-input 정책을 적용해 현재 입력을 이력으로 남기고 새 revision·처리 작업을 만듭니다. 가족은 이 이력에 접근할 수 없습니다. 초안 목록은 skip/limit으로 추가 조회합니다.

비밀번호 재설정은 사용자 행 잠금 아래 token_version을 검사해 동시 요청에도 한 번만 성공합니다. 성공하면 모든 기존 세션을 폐기합니다. SMTP 미설정은 503, SMTP 발송 거절도 503이며 메일을 보냈다고 반환하지 않습니다. SMTP_HOST, SMTP_PORT, SMTP_TLS/SMTP_SSL, SMTP_USER, SMTP_PASSWORD, EMAILS_FROM_EMAIL과 FRONTEND_HOST를 실제 발신 서비스에 맞게 설정하세요. 비밀 값은 서버 환경에만 두세요. 로컬 수신기 검증은 외부 메일 도달성을 보증하지 않습니다.

새 `scripts/evaluate-ai.py`는 합성 전사문 15건을 HCX에 순차 호출하고 프롬프트 버전·해시와 결과를 비공개 data/llm-tests에 저장합니다. 실제 API 사용량이 발생합니다. 2026-11-23의 v1.11 검증은 15건 형식 통과, 합성 음성 2건 Speech→HCX 4.97/5.20초였습니다. 실제 고령 사용자 인식률·사투리 정확도나 평균 지연을 뜻하지 않습니다. 불확실성 축약과 꼬리질문의 전제는 작성자 확인이 필요합니다.

## 전사 설정 조정 (2026-12-03)

Whisper가 말이 끝난 뒤 무음에서 "시청해주셔서 감사합니다" 같은 문장을 지어내는 문제가 있어 `app/speech.py`의 `TRANSCRIBE_OPTIONS`를 조정했습니다(단어 타임스탬프와 무음 구간 필터, 온도 0). 목소리 복제 음성 20건 비교에서 지어낸 끝말이 3건에서 0건으로, 평균 글자 오류율이 10.3%에서 4.1%로 줄었습니다. 실제 사람 녹음으로는 아직 확인하지 않았습니다. 비교 방법은 `evals/README.md`를 보세요.

## 목소리 합성 (2026-11-30)

`app/voice.py`의 OmniVoice 어댑터가 사용자가 직접 등록한 목소리 샘플로 그 사용자의 공개 이야기를 읽습니다. 샘플과 합성 음성은 `STORAGE_ROOT`에만 저장하고 외부로 보내지 않습니다.

- 설치: `uv sync --python 3.14 --extra tts` 후 `scripts/prepare-tts.py`(또는 `run-local.py`)가 모델을 한 번 내려받습니다. 설치하지 않아도 나머지 기능은 그대로 동작합니다.
- 흐름: `POST /voice`(동의 필수, 5~30초) → `POST /library/{id}/speech`(작성자만) → 워커가 합성 → `GET /library/{id}/speech/content`.
- 워커는 답변의 전사·요약 작업을 먼저 처리한 뒤 합성 작업을 처리합니다. Apple M4 기준 14초 분량 합성에 약 35초가 걸렸고, 합성 중에는 다른 작업이 기다립니다.
- 규칙: 본인 목소리만 등록, 본인 이야기에만 사용, 가족 청취는 이야기별 `share_voice`를 켠 경우만, 합성 음성임을 응답과 화면에 표시, `DELETE /voice` 또는 탈퇴 시 샘플·합성 음성·공유 설정을 모두 삭제. 합성 중 동의가 철회·교체되거나 이야기가 바뀌면 결과를 버립니다.
- 검증: 서버 통합 테스트 `integration/test_voice.py`(모의 모델)와, 합성 한국어 음성 1건으로 등록 → 합성 → 재생까지 실제 서버 확인. 실제 사람 목소리의 유사도 평가는 하지 않았습니다.
