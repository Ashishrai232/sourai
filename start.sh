#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<'EOF'
Usage: ./start.sh [--help]

Launch the SOURAI local stack:
  - Python 3.12 stdlib SQLite REST API (default: http://127.0.0.1:8000)
  - Vite + React + TypeScript UI (http://127.0.0.1:5173)

Environment variables:
  SOURAI_API_HOST   Backend bind host (default: 127.0.0.1)
  SOURAI_API_PORT   Backend bind port (auto-picks free port from 8000 if unset)
  SOURAI_UI_PORT    Frontend Vite port (auto-picks free port from 5173 if unset)
  SOURAI_DB_PATH    SQLite database path (default: ./data/organizer.db)
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 is required to run the SOURAI local API." >&2
  exit 1
fi

if [[ ! -d "$ROOT_DIR/frontend/node_modules" ]]; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "Error: npm is required to install frontend dependencies." >&2
    exit 1
  fi
  echo "Installing frontend dependencies in frontend/node_modules..."
  npm --prefix "$ROOT_DIR/frontend" install
fi

VITE_BIN="$ROOT_DIR/frontend/node_modules/.bin/vite"
if [[ ! -x "$VITE_BIN" ]]; then
  echo "Error: Vite executable not found at $VITE_BIN." >&2
  exit 1
fi

pick_free_port() {
  local host="$1"
  local start_port="$2"
  python3 - "$host" "$start_port" <<'PY'
import socket
import sys

host = sys.argv[1]
start = int(sys.argv[2])
for port in range(start, start + 50):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind((host, port))
            print(port)
            sys.exit(0)
        except OSError:
            continue
sys.exit(1)
PY
}

export SOURAI_API_HOST="${SOURAI_API_HOST:-127.0.0.1}"
if [[ -z "${SOURAI_API_PORT:-}" ]]; then
  SOURAI_API_PORT="$(pick_free_port "$SOURAI_API_HOST" 8000)"
fi
export SOURAI_API_PORT

if [[ -z "${SOURAI_UI_PORT:-}" ]]; then
  SOURAI_UI_PORT="$(pick_free_port 127.0.0.1 5173)"
fi
export SOURAI_UI_PORT

BACKEND_PID=""
FRONTEND_PID=""
CLEANED_UP=0

stop_pid_tree() {
  local pid="$1"
  if [[ -z "$pid" ]]; then
    return 0
  fi
  if command -v pkill >/dev/null 2>&1; then
    pkill -TERM -P "$pid" 2>/dev/null || true
  fi
  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  if [[ "$CLEANED_UP" -eq 1 ]]; then
    return 0
  fi
  CLEANED_UP=1

  stop_pid_tree "$FRONTEND_PID"
  stop_pid_tree "$BACKEND_PID"

  if [[ -n "$FRONTEND_PID" ]]; then
    wait "$FRONTEND_PID" 2>/dev/null || true
  fi
  if [[ -n "$BACKEND_PID" ]]; then
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
}

trap cleanup EXIT INT TERM

poll_http() {
  local url="$1"
  local watch_pid="$2"
  local label="$3"
  local attempts=40
  local i=0

  while [[ "$i" -lt "$attempts" ]]; do
    if ! kill -0 "$watch_pid" 2>/dev/null; then
      echo "Error: $label process exited prematurely." >&2
      return 1
    fi
    if python3 - "$url" <<'PY'
import sys
import urllib.request

try:
    with urllib.request.urlopen(sys.argv[1], timeout=1.0) as resp:
        sys.exit(0 if 200 <= resp.status < 400 else 1)
except Exception:
    sys.exit(1)
PY
    then
      return 0
    fi
    sleep 0.25
    i=$((i + 1))
  done

  echo "Error: Timed out waiting for $label at $url." >&2
  return 1
}

cd "$ROOT_DIR"

python3 -m backend.server &
BACKEND_PID=$!

poll_http "http://${SOURAI_API_HOST}:${SOURAI_API_PORT}/api/health" "$BACKEND_PID" "SOURAI backend API"

"$VITE_BIN" --config "$ROOT_DIR/frontend/vite.config.ts" --host 127.0.0.1 --port "$SOURAI_UI_PORT" "$ROOT_DIR/frontend" &
FRONTEND_PID=$!

poll_http "http://127.0.0.1:${SOURAI_UI_PORT}/" "$FRONTEND_PID" "SOURAI Vite frontend"

echo "SOURAI UI:  http://127.0.0.1:${SOURAI_UI_PORT}"
echo "SOURAI API: http://${SOURAI_API_HOST}:${SOURAI_API_PORT}"

wait "$FRONTEND_PID"
