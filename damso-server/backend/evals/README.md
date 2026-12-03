# 모델 품질 평가

어떤 STT·LLM 조합이 나은지 같은 입력으로 비교하기 위한 도구입니다. 자동 테스트(`scripts/test-backend.py`)는 모의 응답으로 흐름만 확인하므로, 모델 품질은 여기서 따로 잽니다.

| 대상 | 실행 | 입력 | 결과 |
| --- | --- | --- | --- |
| 음성 인식(STT) | `.venv/bin/python scripts/evaluate-stt.py` | `data/eval/stt/<화자>/s01…s20` 녹음 ([녹음 안내](RECORDING.md)) | `data/eval/reports/*-stt.md` |
| 요약(LLM) | `.venv/bin/python scripts/evaluate-ai.py` | 합성 답변 15건 (`app/llm_cases.py` + 스크립트 안) | `data/llm-tests/*-completion-eval.md` |

## 음성 인식

- 후보: `turbo-current`(서버 현재 설정. 끝 무음에서 말을 지어내지 않도록 조정한 값), `turbo-basic`(조정 전 기본 설정), `small`, `large-v3`. 서버 설정은 `app/speech.py`의 `TRANSCRIBE_OPTIONS`에 있고 평가 스크립트가 그 값을 그대로 씁니다. `--candidates`로 고르고, 없는 모델은 `--download`로 받습니다.
- CLOVA Speech는 `--clova`를 붙이고 `data/integrations/clova-speech.json`(`secret_key`, `invoke_url`)이 있을 때만 돌립니다. 건당 과금됩니다.
- 지표: 글자 오류율(공백·문장부호 제외), 완전 일치 건수, 정답에 없는 끝말을 지어낸 건수, 음성 1초당 처리 시간.
- 숫자를 "12만 원"처럼 아라비아 숫자로 적으면 정답("십이만 원")과 달라 오류로 잡힙니다. 숫자 문장(s07, s08, s18)은 표의 문장을 직접 보고 판단하세요.
- 사람 녹음이 모이기 전에 도구를 시험하려면 `--make-synthetic Yuna`(macOS 음성) 또는 `--make-clone 음성파일 --clone-text "그 음성의 내용"`(목소리 복제, tts 설치 필요)으로 연습용 세트를 만듭니다. 폴더 이름이 `synthetic`·`clone`으로 시작하면 참고용 표에만 나오고 실제 녹음 결과와 섞이지 않습니다.

## 요약

- 실행하면 Claude API가 15번 호출됩니다(과금).
- `evals/llm_expectations.json`의 규칙으로 상태, 꼭 남아야 할 표현, 들어가면 안 되는 표현, 꼬리질문 유무, 문장 어미, 길이를 자동 검사합니다. 통과가 "좋은 요약"을 뜻하지는 않습니다.
- 검토표(`.md`)에 원문·요약·꼬리질문을 나란히 싣고 사람이 표시할 칸을 둡니다.
- 예전에 저장한 결과나 다른 모델의 결과 파일도 같은 규칙으로 다시 채점할 수 있습니다: `scripts/evaluate-ai.py --grade 결과.json` (API 호출 없음).
