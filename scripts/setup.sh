#!/bin/bash
# macOS/Linux: install everything a fresh clone needs, then print the next step.
#   scripts/setup.sh               server, app and 3D library
#   scripts/setup.sh --with-voice  also the optional voice cloning engine (large)
# Nothing here stores or needs an API key; register yours after starting (see SETUP.md).
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VOICE=0
[ "${1:-}" = "--with-voice" ] && VOICE=1

need() { command -v "$1" >/dev/null 2>&1; }
fail() { echo "✗ $1"; echo "  $2"; exit 1; }

need node || fail "Node.js가 없습니다." "https://nodejs.org 에서 LTS 버전을 설치하세요. (macOS: brew install node)"
need npm || fail "npm이 없습니다." "Node.js를 다시 설치하세요."
need uv || fail "uv가 없습니다." "macOS: brew install uv   /   그 외: https://docs.astral.sh/uv/"

# The backend runs a project-local PostgreSQL from installed binaries.
PG=""
if need pg_ctl; then PG="$(command -v pg_ctl)"
else
  for keg in /opt/homebrew/opt/postgresql@* /usr/local/opt/postgresql@*; do
    [ -x "$keg/bin/pg_ctl" ] && PG="$keg/bin/pg_ctl"
  done
fi
[ -n "$PG" ] || fail "PostgreSQL이 없습니다." "macOS: brew update && brew install postgresql@18   /   Linux: 배포판의 postgresql 패키지"
echo "✓ node $(node --version), uv, PostgreSQL ($PG)"

echo "→ 서버 의존성 설치 (Python 3.14는 uv가 내려받습니다)"
if [ "$VOICE" = 1 ]; then (cd "$ROOT/damso-server/backend" && uv sync --python 3.14 --extra tts)
else (cd "$ROOT/damso-server/backend" && uv sync --python 3.14); fi

echo "→ 앱 의존성 설치"
npm ci --prefix "$ROOT/damso-mobile" --no-audit --no-fund
echo "→ 3D 서재 의존성 설치"
npm ci --prefix "$ROOT/damso-library" --no-audit --no-fund

# Ask once for the Anthropic API key and store it only on this computer.
# The key never goes into Git: damso-server/backend/data/ is ignored.
KEY_FILE="$ROOT/damso-server/backend/data/integrations/anthropic.json"
save_key() { # reads the key from stdin so it never appears in argv or shell history
  "$ROOT/damso-server/backend/.venv/bin/python" -c '
import json, os, sys
key = sys.stdin.readline().strip()
if not 16 <= len(key) <= 512 or not key.isascii() or any(c.isspace() for c in key):
    sys.exit(1)
target = sys.argv[1]
os.makedirs(os.path.dirname(target), mode=0o700, exist_ok=True)
fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as handle:
    json.dump({"api_key": key}, handle)
' "$KEY_FILE"
}
KEY_STEP="http://127.0.0.1:8000/dev/llm 에서 본인 Anthropic API 키 등록"
if [ -f "$KEY_FILE" ]; then
  KEY_STEP="Anthropic API 키는 이미 등록돼 있습니다 (바꾸려면 http://127.0.0.1:8000/dev/llm)"
elif [ -t 0 ]; then
  echo
  echo "Anthropic API 키를 붙여넣고 Enter를 누르세요. 입력은 화면에 보이지 않습니다."
  echo "나중에 등록하려면 그냥 Enter를 누르세요."
  printf "> "
  IFS= read -rs KEY_INPUT || KEY_INPUT=""
  echo
  if [ -n "$KEY_INPUT" ]; then
    if printf '%s\n' "$KEY_INPUT" | save_key; then
      KEY_STEP="Anthropic API 키를 이 컴퓨터에 저장했습니다 (바꾸려면 http://127.0.0.1:8000/dev/llm)"
    else
      echo "✗ 키 형식이 올바르지 않아 저장하지 않았습니다. 나중에 설정 화면에서 등록하세요."
    fi
  fi
  unset KEY_INPUT
fi

cat <<EOF

✓ 설치 완료. 다음 순서로 진행하세요.

  1) scripts/damso.sh start
     처음 실행은 음성 인식 모델(약 1.6GB)을 내려받아 몇 분 걸립니다.
  2) $KEY_STEP
     키는 내 컴퓨터의 damso-server/backend/data/ 에만 저장되고 Git에 올라가지 않습니다.
  3) http://127.0.0.1:8081 에서 앱 열기

  끌 때: scripts/damso.sh stop      상태 확인: scripts/damso.sh status
EOF
[ "$VOICE" = 1 ] || echo "  목소리 합성까지 쓰려면: scripts/setup.sh --with-voice (약 3GB 추가)"
