# 담소 브랜치 운영

`main`은 통합 기준이며 작업 브랜치는 `Agent-Core`, `Frontend`, `backend` 세 개를 사용합니다. 모든 작업 브랜치는 전체 프로젝트를 유지합니다. 브랜치별로 다른 영역의 파일을 삭제하지 않습니다.

| 브랜치 | 담당 범위 |
| --- | --- |
| `main` | 검증한 작업을 병합하는 통합 기준 |
| `Agent-Core` | STT(CLOVA Speech)·LLM(HCX-007) 제공자 연결, 공통 프롬프트, 요약·꼬리질문 생성 및 AI 검증 |
| `Frontend` | `damso-mobile/`, `damso-library/`, 화면과 API 연결, 사용자 인터랙션 |
| `backend` | 인증·가족·질문·서재 API, PostgreSQL·Alembic, 작업 큐·파일 권한·운영 |

## 영역 경계

- AI 코드는 현재 `damso-server/backend/app/llm.py`, `speech.py`, `prompts/`, `summary_styles.py`에 있습니다. 실제 파일 위치는 유지합니다.
- 서버 API·스키마·마이그레이션은 `backend`에서 관리합니다. AI 결과 스키마나 작업 큐처럼 양쪽에 영향을 주는 변경은 함께 확인합니다.
- 공통 API 규약은 `damso-server/backend/API_CONTRACT.md`를 기준으로 맞춥니다.
- TTS·음성 클로닝은 `damso-server/backend/app/voice.py`(OmniVoice, 로컬)에 있으며 AI 담당 범위에서 관리합니다.

## 통합 방법

1. 작업을 시작할 때 `main`의 최신 변경을 담당 브랜치에 병합합니다.
2. 담당 영역의 변경만 커밋하고 키·DB·업로드·로컬 산출물은 포함하지 않습니다.
3. 관련 테스트를 통과한 뒤 담당 브랜치를 `main`으로 병합합니다.
4. 병합된 `main`을 나머지 작업 브랜치에도 반영합니다. 공유 브랜치의 이력을 강제로 덮어쓰지 않습니다.

2026-10-23 정리 시 기존 작업 브랜치는 모두 `main`의 조상임을 확인했습니다. `main`은 변경하지 않았으며 미커밋 모바일 API 연결 작업은 `Frontend`, 서버 연결 현황 문서는 `backend`에 배분했습니다. 기존에 통합된 AI 코드는 세 작업 브랜치 모두에서 사용할 수 있습니다.
