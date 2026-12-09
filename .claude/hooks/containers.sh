#!/usr/bin/env bash
# Teardown guard for Amine's rule "stop containers after any Docker run" and the port-1420 Vite clash.
#   containers.sh start  (SessionStart): remember which compose containers were already up.
#   containers.sh stop   (Stop): stop the screenshot Vite server; flag compose containers this
#                        session started, once each, so Claude tears them down before finishing.
set -uo pipefail
input=$(cat)
sid=$(jq -r '.session_id // "none"' <<<"$input")
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
state="${XDG_RUNTIME_DIR:-/tmp}/rg-claude"
mkdir -p "$state"
seen="$state/$sid.seen"

ours() {
  docker ps -q --filter "label=com.docker.compose.project.working_dir=$root/infra/compose" 2>/dev/null
}

if [ "${1:-}" = start ]; then
  ours >"$seen"
  exit 0
fi

# 1. The Vite server started by the ui-screenshots skill (it writes this pidfile; process group leader).
pidfile="$state/screenshot-vite.pid"
if [ -f "$pidfile" ]; then
  pid=$(cat "$pidfile")
  if ps -o args= -p "$pid" 2>/dev/null | grep -Eq 'pnpm|vite'; then
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
  fi
  rm -f "$pidfile"
fi

# 2. Compose containers that appeared during this session and were not flagged yet.
[ "$(jq -r '.stop_hook_active // false' <<<"$input")" = true ] && exit 0
# No baseline (the session began before this hook existed): take today's containers as the baseline.
if [ ! -f "$seen" ]; then ours >"$seen"; exit 0; fi
new=$(ours | grep -vxF -f "$seen" || true)
[ -z "$new" ] && exit 0
printf '%s\n' "$new" >>"$seen"
names=$(docker ps --format '{{.Names}}' --filter "label=com.docker.compose.project.working_dir=$root/infra/compose" | tr '\n' ' ')
printf 'Compose containers started during this session are still running: %s\nAmine wants them stopped after use: run `make down` and confirm with `docker ps`, unless Amine asked to keep them up.\n' "$names" >&2
exit 2
