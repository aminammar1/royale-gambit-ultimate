# Releasing the desktop app

`.github/workflows/release.yml` builds the installers: Windows (NSIS `.exe`, one click, per user), macOS (one universal `.dmg` for Intel and Apple Silicon, signed ad hoc and checked in CI: signature, both architectures, Stockfish natively and under Rosetta, the app starting) and Linux (`.deb` and AppImage, on Ubuntu 22.04 so older systems run it). A tag builds all three, so every release has every system; pull requests leave macOS out, and a manual run with `mac` ticked builds it alone. Every build talks to the server in `RG_GATEWAY_URL` at the top of the workflow; a new server address means a new build (`docs/SETUP.md`, ADR-21).

## Steps

1. **Version.** Set the same version in `apps/desktop/package.json`, `apps/desktop/src-tauri/tauri.conf.json` and `apps/desktop/src-tauri/Cargo.toml` (then `cargo check` updates `Cargo.lock`). Settings → About shows it.
2. **Server.** The test server is up and public: `make prod-status` is all green.
3. **Try the installers first.** Actions → release → Run workflow, on the branch to release. The installers are kept as the run's artifacts for a week. Install the `.exe` on Windows and the AppImage on Linux, and go once through sign-in, a puzzle, a game and its review against the live server.
4. **Notes.** Before tagging, write `docs/releases/v<version>.md`: what the release brings, for players, by area. The release job puts it at the top of the release's description (the merged pull requests follow) and stops if it is missing.
5. **Tag.** On `main`, after the branch is merged: `git tag v<version>` and `git push origin v<version>`. The tag must equal the app's version with a `v` (`v1.0.0`, not `v1`): the release job checks it and stops otherwise. The tag builds the installers again and publishes a GitHub release with its notes (step 4) and the list of merged pull requests. The release job renames the installers by OS without the version (`RoyaleGambitUltimate-windows-x64-setup.exe`, `-macos-universal.dmg`, `-linux-amd64.deb`, `-linux-x86_64.AppImage`), so the README's `releases/latest/download/` links always give the newest one, and adds `install.sh` and `SHA256SUMS`. A `v0.*` tag is marked as a pre-release.

## Signing

The installers are **not signed** yet. Windows SmartScreen warns on first launch ("More info" → "Run anyway"); tell testers so. Linux needs nothing. Before a public release:
- **Windows:** a code-signing certificate, set as Tauri's `bundle.windows.certificateThumbprint` or a signing command, with the certificate in CI secrets.
- **macOS:** an Apple Developer account (paid) for a Developer ID certificate and notarization (`APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` in CI secrets). Until then the build is signed ad hoc only, and testers allow it once in System Settings → Privacy & Security.
