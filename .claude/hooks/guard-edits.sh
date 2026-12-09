#!/usr/bin/env bash
# PreToolUse (Edit|Write|MultiEdit|NotebookEdit): refuse hand edits to generated, applied,
# locked or secret files. Exit 2 sends the reason back to Claude.
set -uo pipefail
input=$(cat)
file=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // empty' <<<"$input")
[ -z "$file" ] && exit 0
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
rel="${file#"$root"/}"
block() { printf 'Blocked edit to %s: %s\n' "$rel" "$1" >&2; exit 2; }

case "$rel" in
  apps/desktop/src/api/generated/*)
    block "generated file. Edit contracts/openapi/<service>.yaml, then run 'pnpm gen:api' in apps/desktop." ;;
  .env.example) ;;
  .env|.env.*|*/.env|*/.env.*)
    block "local secrets. Change .env.example instead and tell Amine what to set." ;;
  pnpm-lock.yaml|*/pnpm-lock.yaml|*/go.sum|*/Cargo.lock|*/uv.lock)
    block "lockfile. Let the package manager update it (inside Docker for services, ADR-18)." ;;
  services/*migrations/*.sql)
    if git -C "$root" cat-file -e "main:$rel" 2>/dev/null; then
      block "this migration is already on main and may be applied. Add a new numbered migration instead."
    fi ;;
esac
exit 0
