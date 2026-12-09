#!/usr/bin/env bash
# vite.sh start|stop — Vite-only dev server on :1420 for screenshots. The pidfile lets the
# project's Stop hook (.claude/hooks/containers.sh) kill exactly this server, nothing else.
set -uo pipefail
port="${PORT:-1420}"
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
state="${XDG_RUNTIME_DIR:-/tmp}/rg-claude"; mkdir -p "$state"
pidfile="$state/screenshot-vite.pid"; log="$state/screenshot-vite.log"
case "${1:-}" in
  start)
    if ss -ltn "sport = :$port" | grep -q ":$port"; then echo "port $port is busy (tauri:dev or an old server); not starting" >&2; exit 1; fi
    (cd "$root/apps/desktop" && exec setsid pnpm dev --port "$port" >"$log" 2>&1 </dev/null) &
    echo $! >"$pidfile"
    for _ in $(seq 60); do curl -fs -o /dev/null http://localhost:$port && { echo "vite up on :$port"; exit 0; }; sleep 0.5; done
    echo "vite did not start, see $log" >&2; exit 1 ;;
  stop)
    [ -f "$pidfile" ] && { kill -TERM -- "-$(cat "$pidfile")" 2>/dev/null; rm -f "$pidfile"; }
    sleep 1; ss -ltn "sport = :$port" | grep -q ":$port" && { echo "port $port still busy" >&2; exit 1; }
    echo "port $port free" ;;
  *) echo "usage: vite.sh start|stop" >&2; exit 2 ;;
esac
