<h1><img src="damso-mobile/assets/damso-logo.png" width="72" alt="담소 앱 로고" valign="middle" /> 담소 · Damso</h1>

## Overview

질문 하나로 부모와 자녀가 이야기를 나누는 앱입니다. 각자 편한 시간에 글이나 음성으로 답하면, 가족이 함께 보는 서재에 이야기를 모을 수 있습니다.

## 로그인·계정 복구

카카오·Google·네이버·이메일로 시작할 수 있습니다. 간편로그인은 처음 가입할 때 이름과 부모/자녀 역할을 확인하고, 기존 사용자는 같은 가족·서재 계정으로 로그인합니다. 설정에서 로그인 방법을 연결·해제할 수 있습니다. 개발자 콘솔 등록 전에는 이메일 가입을 이용해주세요.

작성 중인 이야기를 다시 열거나 이전 입력으로 복구할 수 있고, 비밀번호 재설정과 휴대폰 일일 알림을 지원합니다. 소셜 로그인·SMTP의 실제 서비스 설정과 실기기 검증은 별도입니다. [설정 및 검증 안내](damso-server/backend/RUNBOOK.md)

## Features & Demo

### 오늘의 질문과 음성 답변

기본 질문에는 글이나 음성으로 답할 수 있습니다. 서버에 연결된 상태에서 녹음하면 서버의 Whisper 모델이 음성을 글로 옮기고, Claude가 제목과 1인칭 요약 초안을 만듭니다. 작성자가 초안을 읽어 보고 제출하면 가족이 읽을 수 있습니다.

<p><img src="docs/readme/questions.webp" width="280" alt="오늘의 질문 화면에 표시된 마이크 버튼과 글로 남기기 메뉴" /></p>

*Expo 웹 미리보기의 질문 화면입니다. 질문과 가족 정보는 예시입니다.*

### 기억의 서재와 가족 앨범

서재에서는 공개한 이야기를 날짜나 작성자로 찾아볼 수 있습니다. 작성자가 원문이나 원음을 공유했다면 글을 읽거나 녹음을 들을 수도 있습니다. 3D 서재에서는 책을 누르면 이야기 목록이, 액자를 누르면 가족 앨범이 열립니다.

<p><img src="docs/readme/library.webp" width="400" alt="담소의 3D 서재에 렌더링된 책장과 벽의 액자" /></p>

*로컬 Expo 웹에서 열어 본 3D 서재입니다. 액자 속 사진은 예시입니다.*

## Architecture

```mermaid
flowchart TD
    subgraph INPUT["1. 가족 연결과 답변"]
      A["가족 연결을 마친 계정으로 로그인"] --> B["기본 질문·추가 질문 확인"]
      B --> C{"답변 방식 선택"}
      C -->|"음성"| D["원음 업로드·비공개 보관"]
      C -->|"글"| E["작성한 원문 저장"]
    end

    subgraph WORK["2. 전사·요약과 검토"]
      D --> F["전사 작업 등록"]
      F --> G["워커가 Whisper로 전사"]
      E --> H["요약 작업 등록"]
      G --> H
      H --> I["워커가 Claude로 제목·1인칭 초안 생성"]
      I --> J{"현재 답변 리비전인가?"}
      J -->|"예"| K["작성자에게 초안 표시"]
      J -->|"아니요"| X["교체된 답변의 처리 결과 폐기"]
      G -->|"실패"| R{"재시도·다시 답하기·건너뛰기"}
      I -->|"실패"| R
      R -->|"재시도 가능"| W["실패한 작업 다시 요청"]
      W -->|"전사 작업"| G
      W -->|"요약 작업"| I
      R -->|"다시 답하기"| C
      R -->|"건너뛰기"| Z["공개 없이 질문 종료"]
      K --> S{"작성자의 선택"}
      S -->|"새 답변 작성"| C
    end

    subgraph SHARE["3. 가족 서재"]
      S -->|"확인·제출"| L["가족 서재에 이야기 공개"]
      L --> M["날짜·작성자별 조회 및 사진 첨부"]
      L --> N["공유 권한에 따라 원문·원음 제공"]
    end
```

계정을 연결한 뒤의 흐름입니다. 워커는 PostgreSQL에 기록된 전사·요약 작업을 처리합니다. 실패한 작업은 상태와 시도 횟수에 따라 다시 실행할 수 있습니다. [작업 처리 코드](damso-server/backend/app/processing.py) · [답변과 공개 API](damso-server/backend/API_CONTRACT.md#답변과-공개)

## Tech Stack

| 영역 | 기술 |
| --- | --- |
| 앱 | Expo, React Native, Expo Router, TypeScript |
| 3D | Three.js, React Three Fiber, Vite |
| 서버·데이터 | FastAPI, SQLAlchemy, Alembic, PostgreSQL |
| 음성·요약 | Whisper(faster-whisper, 로컬 전사), Claude Opus 5.5(요약·꼬리질문) |
| 목소리 | OmniVoice(로컬 음성 클로닝, 선택 설치 `uv sync --extra tts`) |

## How to Run

처음 받았다면 [SETUP.md](SETUP.md)의 순서대로 설치하세요. macOS는 `scripts/setup.sh` 후 `scripts/damso.sh start` 두 줄입니다. API 키는 저장소에 넣지 않고 각자 등록합니다.

Windows에서 Git과 Node.js를 준비합니다. 화면 미리보기는 계정과 AI 키 없이 열 수 있습니다.

```powershell
git clone https://github.com/Hyunhoim/Damso.git
cd Damso
npm ci --prefix damso-library
npm ci --prefix damso-mobile
powershell -ExecutionPolicy Bypass -File scripts/start-damso-preview.ps1
```

[앱 미리보기](http://localhost:8081)와 [3D 서재](http://localhost:5174)가 열립니다.

전사와 요약, 가족 계정 연결을 확인하려면 Python 3.14와 uv가 필요합니다. 별도 터미널에서 아래 명령을 실행합니다.

```powershell
cd damso-server/backend
uv sync --python 3.14
.venv/Scripts/python.exe -X utf8 scripts/run-local.py
```

macOS에서는 PostgreSQL을 먼저 설치한 뒤(`brew install postgresql@18`) 저장소 루트에서 `scripts/damso.sh start`로 서버·앱 미리보기·3D 서재를 한 번에 켭니다. `scripts/damso.sh stop`으로 끄고 `status`로 상태를 확인합니다.

[로컬 키 설정](http://127.0.0.1:8000/dev/llm)에서 STT·LLM 키를 등록합니다. [API 계약](damso-server/backend/API_CONTRACT.md)에 따라 가족 계정을 연결한 뒤 앱 설정에서 로그인합니다.

## Appendix

- **비동기 처리** · 전사와 요약을 별도 작업으로 실행합니다. 워커는 결과를 저장하기 전에 답변 리비전을 확인합니다. 그사이 답변이 바뀌었다면 이전 처리 결과를 저장하지 않습니다. [작업 처리 코드](damso-server/backend/app/processing.py)
- **공개 권한** · 작성자가 공개한 본문은 연결된 가족이 읽을 수 있습니다. 원문과 원음은 각각 공유하거나 해제할 수 있습니다. [답변 API](damso-server/backend/app/api/routes/answers.py)
- **개발 검증** · 저장소 루트에서 `npm test --prefix damso-mobile`로 25개 단위 테스트를 실행할 수 있습니다. [모바일 개발 기록](damso-mobile/README.md) · [백엔드 실행 가이드](damso-server/backend/RUNBOOK.md)
