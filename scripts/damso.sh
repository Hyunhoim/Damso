#!/bin/bash
# macOS/Linux: start, stop or inspect the local Damso stack.
#   scripts/damso.sh start   server+DB+worker (8000), app preview (8081), 3D library (5174)
#   scripts/damso.sh stop    stop what this script started, then the project PostgreSQL
#   scripts/damso.sh phone   same, reachable from a real phone over the internet:
#                            the server through your ngrok domain (DAMSO_PHONE_URL in
#                            damso-server/backend/.env.local), the app through an Expo tunnel
#   scripts/damso.sh status  show which parts are listening
# A port that is already in use is left alone; nothing is force-killed on start.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="$ROOT/tmp/run"
BACKEND="$ROOT/damso-server/backend"
PY="$BACKEND/.venv/bin/python"
NAMES=(server app library tunnel)
PORTS=(8000 8081 5174)
PHONE_URL=""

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
  elif [ -n "$PHONE_URL" ]; then
    # Social login callbacks must come back through the public address the phone can reach.
    launch server "$BACKEND" env OAUTH_PUBLIC_BASE_URL="$PHONE_URL" "$PY" scripts/run-local.py
  else launch server "$BACKEND" "$PY" scripts/run-local.py; fi
  if listening 5174; then echo "5174 포트 사용 중: 기존 3D 서재를 그대로 둡니다."
  else launch library "$ROOT/damso-library" node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort; fi
  if listening 8081; then echo "8081 포트 사용 중: 기존 앱 미리보기를 그대로 둡니다."
  elif [ -n "$PHONE_URL" ]; then
    # --clear: EXPO_PUBLIC_API_URL is inlined at bundle time, so drop bundles built for 127.0.0.1.
    launch app "$ROOT/damso-mobile" env EXPO_PUBLIC_API_URL="$PHONE_URL" node node_modules/expo/bin/cli start --tunnel ngrok --clear --port 8081
  else launch app "$ROOT/damso-mobile" node node_modules/expo/bin/cli start --web --localhost --port 8081; fi
  if [ -n "$PHONE_URL" ] && [ ! -f "$RUN/tunnel.pid" ]; then
    launch tunnel "$ROOT" ngrok http 8000 --url="$PHONE_URL" --log=stdout
  fi
  echo "켜는 중입니다. 처음 실행은 Whisper 모델을 내려받느라 몇 분 걸릴 수 있어요."
  wait_for 8000 600 || { echo "서버가 뜨지 않았습니다. 로그: $RUN/server.log"; exit 1; }
  wait_for 5174 60 || echo "3D 서재가 뜨지 않았습니다. 로그: $RUN/library.log"
  wait_for 8081 120 || echo "앱 미리보기가 뜨지 않았습니다. 로그: $RUN/app.log"
  status
  if [ -n "$PHONE_URL" ]; then phone_info
  else echo "앱: http://127.0.0.1:8081   AI 키 설정: http://127.0.0.1:8000/dev/llm"; fi
}

phone() {
  local env_file="$BACKEND/.env.local"
  PHONE_URL="$(sed -n 's/^DAMSO_PHONE_URL=//p' "$env_file" 2>/dev/null | tail -1 | tr -d '"' | sed 's:/*$::')"
  case "$PHONE_URL" in
    https://*) ;;
    *) echo "먼저 ngrok 고정 도메인을 $env_file 에 넣으세요:"
       echo "  DAMSO_PHONE_URL=https://<내-도메인>.ngrok-free.app"; exit 1 ;;
  esac
  command -v ngrok >/dev/null || { echo "ngrok이 필요합니다: brew install ngrok"; exit 1; }
  ngrok config check >/dev/null 2>&1 || { echo "ngrok 인증이 필요합니다: ngrok config add-authtoken <토큰>"; exit 1; }
  mkdir -p "$RUN"
  if { listening 8000 || listening 8081; } && [ ! -f "$RUN/phone" ]; then
    echo "시뮬레이터 모드로 켜져 있습니다. 먼저 scripts/damso.sh stop 을 실행하세요."; exit 1
  fi
  touch "$RUN/phone"
  start
}

phone_info() {
  # Expo's tunnel doesn't print its URL when run in the background; ask its ngrok inspector.
  local i=0 url="" port
  while [ -z "$url" ] && [ "$i" -lt 90 ]; do
    for port in 4040 4041 4042; do
      url="$(curl -s "http://127.0.0.1:$port/api/tunnels" 2>/dev/null | grep -o 'https://[A-Za-z0-9-]*-8081\.exp\.direct' | head -1)"
      [ -n "$url" ] && break
    done
    [ -z "$url" ] && { i=$((i + 1)); sleep 1; }
  done
  url="${url/https:/exp:}"
  if curl -sf "$PHONE_URL/api/v1/utils/health-check/" -H 'ngrok-skip-browser-warning: 1' >/dev/null; then
    echo "  서버 공개 주소: $PHONE_URL (연결됨)"
  else echo "  서버 공개 주소: $PHONE_URL (아직 응답 없음, 로그: $RUN/tunnel.log)"; fi
  if [ -n "$url" ]; then echo "iPhone의 Expo Go에서 이 주소를 여세요: $url"
  else echo "앱 터널 주소를 아직 못 찾았습니다. 로그: $RUN/app.log"; fi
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
  rm -f "$RUN/phone"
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
  phone) phone ;;
  stop) stop ;;
  status) status ;;
  *) echo "사용법: scripts/damso.sh start|phone|stop|status"; exit 2 ;;
esac
