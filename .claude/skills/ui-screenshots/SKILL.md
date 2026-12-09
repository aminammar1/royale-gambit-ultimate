---
name: ui-screenshots
description: Take Day and Night Edition screenshots of a client screen next to its design board.
disable-model-invocation: true
---

# UI screenshots, both editions

No `tauri:dev` (slow, fills the disk): Vite only plus a stub for Tauri `invoke`.

1. `.claude/skills/ui-screenshots/scripts/vite.sh start`. It runs Vite on :1420 in its own process group and writes a pidfile. The Stop hook kills it at the end of the turn; `vite.sh stop` does it sooner. Never `pkill -f` (it kills your own shell).
2. With Playwright, before navigating, add the stub from `scripts/tauri-stub.js` as an init script (`browser_run_code_unsafe`: `await page.addInitScript({ path: '<abs path>' })`). Extend its `responses` if the screen calls other commands.
3. Open `http://localhost:1420/<route>`. Set the viewport to the board's size.
4. Editions follow the system setting by default: `browser_emulate_media` with `colorScheme: "light"` (Day), then `"dark"` (Night). Screenshot each.
5. Save as `design/newsprint/shots/<board>-day.png` and `<board>-night.png` (design/ is gitignored, local only). Read the board and both shots and list the differences.
6. `.claude/skills/ui-screenshots/scripts/vite.sh stop`, and confirm port 1420 is free.
