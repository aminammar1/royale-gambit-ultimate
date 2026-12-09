#!/usr/bin/env bash
# PostToolUse (Edit|Write|MultiEdit): run Prettier on the client file Claude just changed. Never fails the edit.
file=$(jq -r '.tool_input.file_path // empty')
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
prettier="$root/apps/desktop/node_modules/.bin/prettier"
case "$file" in
  "$root"/apps/desktop/src/api/generated/*) ;;
  "$root"/apps/desktop/src/*.ts|"$root"/apps/desktop/src/*.tsx|"$root"/apps/desktop/src/*.css)
    [ -x "$prettier" ] && (cd "$root/apps/desktop" && "$prettier" --write --log-level silent "$file") ;;
esac
exit 0
