#!/bin/bash
# macOS/Linux: start, stop or inspect the local Damso stack.
#   scripts/damso.sh start   server+DB+worker (8000), app preview (8081), 3D library (5174)
#   scripts/damso.sh stop    stop what this script started, then the project PostgreSQL
#   scripts/damso.sh status  show which parts are listening
# A port that is already in use is left alone; nothing is force-killed on start.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="$ROOT/tmp/run"
BACKEND="$ROOT/damso-server/backend"
PY="$BACKEND/.venv/bin/python"
NAMES=(server app library)
PORTS=(8000 8081 5174)

listening() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

# Each part runs in its own session so `stop` can end the whole process tree.
launch() { # name dir command...
  local name="$1" dir="$2"; shift 2
  (
    cd "$dir" || exit 1
    nohup python3 -c 'import os,sys; os.setsid(); os.execvp(sys.argv[1], sys.argv[1:])' "$@" \
      >"$RUN/$name.log" 2>&1 &
    echo $! >"$RUN/$name.pid"
  )
}

wait_for() { # port seconds
  local i=0
  until listening "$1"; do i=$((i + 1)); [ "$i" -ge "$2" ] && return 1; sleep 1; done
}

start() {
  mkdir -p "$RUN"
  [ -x "$PY" ] || { echo "먼저 설치하세요: cd damso-server/backend && uv sync --python 3.14"; exit 1; }
  for dir in damso-mobile damso-library; do
    [ -d "$ROOT/$dir/node_modules" ] || { echo "먼저 설치하세요: npm ci --prefix $dir"; exit 1; }
  done
  if listening 8000; then echo "8000 포트 사용 중: 기존 서버를 그대로 둡니다."
  else launch server "$BACKEND" "$PY" scripts/run-local.py; fi
  if listening 5174; then echo "5174 포트 사용 중: 기존 3D 서재를 그대로 둡니다."
  else launch library "$ROOT/damso-library" node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort; fi
  if listening 8081; then echo "8081 포트 사용 중: 기존 앱 미리보기를 그대로 둡니다."
  else launch app "$ROOT/damso-mobile" node node_modules/expo/bin/cli start --web --localhost --port 8081; fi
  echo "켜는 중입니다. 처음 실행은 Whisper 모델을 내려받느라 몇 분 걸릴 수 있어요."
  wait_for 8000 600 || { echo "서버가 뜨지 않았습니다. 로그: $RUN/server.log"; exit 1; }
  wait_for 5174 60 || echo "3D 서재가 뜨지 않았습니다. 로그: $RUN/library.log"
  wait_for 8081 120 || echo "앱 미리보기가 뜨지 않았습니다. 로그: $RUN/app.log"
  status
  echo "앱: http://127.0.0.1:8081   AI 키 설정: http://127.0.0.1:8000/dev/llm"
}

stop() {
  for name in "${NAMES[@]}"; do
    local file="$RUN/$name.pid"
    [ -f "$file" ] || continue
    local pid; pid="$(cat "$file")"
    # Negative PID targets the session's process group created in launch().
    kill -TERM -- "-$pid" 2>/dev/null && echo "$name 종료"
    rm -f "$file"
  done
  if [ -x "$PY" ] && [ -f "$BACKEND/data/postgres/PG_VERSION" ]; then
    (cd "$BACKEND" && "$PY" scripts/postgres-local.py stop >/dev/null 2>&1) && echo "PostgreSQL 종료"
  fi
  status
}

status() {
  for i in 0 1 2; do
    if listening "${PORTS[$i]}"; then echo "  ${NAMES[$i]} (${PORTS[$i]}): 실행 중"
    else echo "  ${NAMES[$i]} (${PORTS[$i]}): 꺼짐"; fi
  done
  if listening 5433; then echo "  postgres (5433): 실행 중"; else echo "  postgres (5433): 꺼짐"; fi
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) echo "사용법: scripts/damso.sh start|stop|status"; exit 2 ;;
esac
