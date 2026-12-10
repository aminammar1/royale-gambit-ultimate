# Royale Gambit Ultimate

**A chess training app that looks like a vintage chess newspaper.**

Play at one board with a friend, analyse any position with Stockfish 19, see both players' accuracy move by move, review your games, solve puzzles and keep your whole game archive in one place. It all comes in a Day Edition printed on paper and a warm Night Edition.

![The title screen, Night Edition](docs/screenshots/title-night.webp)

> **Status:** v1.0.0 is the first test release, for Windows, macOS and Linux. The online features run on a test server, which may be down at times; everything local keeps working.

## Download and install

| System | Download |
| --- | --- |
| Windows 10 and 11 (64-bit) | [RoyaleGambitUltimate-windows-x64-setup.exe](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-windows-x64-setup.exe) |
| macOS, Apple Silicon and Intel | [RoyaleGambitUltimate-macos-universal.dmg](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-macos-universal.dmg) |
| Linux, any distribution (x86_64) | [RoyaleGambitUltimate-linux-x86_64.AppImage](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-linux-x86_64.AppImage), or the one-line install below |
| Debian, Ubuntu (amd64) | [RoyaleGambitUltimate-linux-amd64.deb](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-linux-amd64.deb) |

These links always give the newest version. Every release, its notes and a `SHA256SUMS` file to check the downloads are on the [Releases](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest) page.

**Windows:** open the `.exe`. It installs for your user only (no administrator rights), then opens the app; it is in the Start menu after that. The installer is not signed yet, so Windows SmartScreen may warn the first time: choose **More info**, then **Run anyway**. Uninstall it from Settings → Apps.

**macOS:** open the `.dmg` and drag the app into Applications. The app is not notarized by Apple yet, so the first launch is blocked: open **System Settings → Privacy & Security**, scroll down and choose **Open Anyway** next to Royale Gambit Ultimate (or run `xattr -dr com.apple.quarantine "/Applications/Royale Gambit Ultimate.app"` in Terminal). After that it opens normally.

**Linux (x86_64), one command:**
```sh
curl -fsSL https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/install.sh | sh
```
The [script](scripts/install.sh) needs no root. It downloads the AppImage, checks it against `SHA256SUMS`, puts it in `~/.local/share/royale-gambit-ultimate/`, links `royale-gambit-ultimate` in `~/.local/bin`, and adds the app and its icon to your applications menu. Run it again to update. To remove it: `curl -fsSL https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/install.sh | sh -s -- --uninstall`. Your games and settings stay in `~/.local/share/dev.royalegambit.ultimate`.

**Linux, by hand:** on Debian or Ubuntu, install the `.deb` with `sudo apt install ./RoyaleGambitUltimate-linux-amd64.deb`. On any distribution, download the AppImage, run `chmod +x RoyaleGambitUltimate-linux-x86_64.AppImage` and open it. AppImages need FUSE 2: `libfuse2` on Debian and Ubuntu (`libfuse2t64` on 24.04), `fuse-libs` on Fedora, `fuse2` on Arch.

Stockfish 19 comes inside the app on every system. You don't need to install it.

---

## What it does

| | |
| --- | --- |
| **The front page**: the day's quote from a world champion, quick ways into each section, the daily puzzle as a chess column, and your recent games with both accuracies. | ![The front page, Night Edition](docs/screenshots/home-night.webp) |
| **Analysis** with Stockfish 19 running on your computer: best move, the top three lines, an eval bar and arrows on the board. It works offline. **Live accuracy** grades every move as it is played or pasted, with both players' accuracy and an eval graph. | ![Analysis, Day Edition](docs/screenshots/analysis-day.webp) |
| **Game review**: accuracy for each side, a game rating, the opening, accuracy by phase, key moments, and every move classed from Brilliant to Blunder. | ![Game review](docs/screenshots/review-day.webp) |
| **Play** at one board: clocks from bullet to classical, Chess960, odds games, positions you set up yourself, players kept on this computer with their own Elo ratings, and every finished game saved. | ![Play setup](docs/screenshots/play-day.webp) |
| **Puzzles**: rated puzzles, a daily puzzle and its calendar, Storm, Rush, a ladder of twelve levels and themes. A starter pack works offline. | ![Puzzles](docs/screenshots/puzzles-day.webp) |
| **Library**: import your games from Lichess, Chess.com or over-the-board tournaments, plus PGN files of up to 300 MB, and search them all. A player's card shows their record and the openings they play with each colour. | ![The archive, Night Edition](docs/screenshots/library-night.webp) |
| **Your player card**: pick your country and a username. No email or password is needed to start, and the card stays on your computer. | ![Registration](docs/screenshots/register-day.webp) |
| **Sign in** with an emailed code or with your Lichess account, or play without an account. Beside the form: every undisputed world champion. | ![Sign in, Night Edition](docs/screenshots/signin-night.webp) |
| **Night Edition**: its own warm palette, not an inverted Day. Every screen comes in both. Settings also hold your linked accounts. | ![Settings, Night Edition](docs/screenshots/settings-night.webp) |

**Also in the app:**
- **Opening explorer:** masters' games, the Lichess database and your own games.
- **Profile:** your ratings, the rating history and your reviewed games over time.
- **Board themes and piece sets:** twelve boards, nine piece sets (two in 3D), arrows and highlights in your colours, soft board sounds.

### Works offline
The app is local-first. Play, analysis, live accuracy, practice puzzles and your saved games work with no connection. The features that need the server show a clear "needs connection" note and never block the board: sign-in, review, rated puzzles, the library and the explorer.

---

## How it is built

```
 Desktop app (Tauri 2)                      Server (Docker)
 ┌────────────────────────────┐            ┌──────────────────────────────────────────┐
 │ React + TypeScript UI      │   HTTPS    │ gateway ─┬─ auth-profile  (Spring Boot)  │
 │ Rust core: SQLite,         │ ─────────► │          ├─ analysis      (Go, Stockfish)│
 │   OS keychain, Stockfish 19│  REST, SSE │          ├─ games         (Go)           │
 └────────────────────────────┘            │          ├─ puzzles       (Go)           │
                                           │          └─ review        (FastAPI)      │
                                           │ PostgreSQL · Redis · RabbitMQ            │
                                           └──────────────────────────────────────────┘
```

| Part | Stack |
| --- | --- |
| Desktop client | [Tauri 2](https://tauri.app), React 19, TypeScript (strict), Vite, Tailwind CSS v4, Zustand, Motion; Rust core with rusqlite and the OS keychain |
| Chess | [chess.js](https://github.com/jhlywa/chess.js) for standard chess, [chessops](https://github.com/niklasf/chessops) for Chess960, [Stockfish 19](https://stockfishchess.org) bundled with the app and in the `analysis` service |
| Services | Go + Gin (`gateway`, `analysis`, `games`, `puzzles`), Python + FastAPI (`review`), Java + Spring Boot (`auth-profile`) |
| Data | PostgreSQL (one database per service), Redis (cache, rate limits), RabbitMQ (events and jobs, outbox pattern) |
| Contracts | OpenAPI per service and JSON Schema per event in [`contracts/`](contracts), written before the code |
| Quality | Vitest, `cargo test` and clippy, Testcontainers integration tests, contract checks, a Compose smoke test in CI |

Rules between the parts:
- The client talks only to the gateway.
- Each service owns its own database.
- Engine scores always leave from White's point of view.
- Chess rules come from maintained libraries and are never hand-written.

More in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/DECISIONS.md`](docs/DECISIONS.md).

---

## Run it from source

**You need:**
- Docker with Compose, git and make.
- Node.js (current LTS) with pnpm, and Rust (stable, via [rustup](https://rustup.rs)).
- On Linux, Tauri's system libraries (WebKitGTK 4.1 and friends). See [Tauri's prerequisites](https://tauri.app/start/prerequisites/) or [`docs/SETUP.md`](docs/SETUP.md).

You never install Go, Java or Python: every service builds, runs and is tested inside Docker.

```bash
git clone https://github.com/aminammar1/royale-gambit-ultimate.git
cd royale-gambit-ultimate

make up                # the server: every service plus Postgres, Redis, RabbitMQ and a dev mail inbox
cd apps/desktop
pnpm install
pnpm tauri:dev         # the desktop app (fetches the pinned Stockfish build the first time)
```

The app talks to the local gateway at `http://localhost:8080`. Sign-in codes sent in development land in Mailpit at http://localhost:8025.

| Command | What it does |
| --- | --- |
| `make up` / `make down` | Start / stop the whole server stack |
| `make infra` | Only Postgres, Redis, RabbitMQ and Mailpit |
| `make watch` | Rebuild a service's container when its files change |
| `make logs S=<service>` | Follow one service's logs |
| `make check` | Every check: all services and the desktop app |
| `make check-svc S=<service>` | One service's tests, inside its Docker toolchain image |
| `make smoke` | Every service in Docker plus the contract check |
| `make clean` | Free disk: Rust build output, caches, leftover test volumes |
| `pnpm check` (in `apps/desktop`) | Typecheck, lint, Vitest, `cargo test`, clippy |

---

## Contributing

Contributions are welcome: bug reports, ideas and pull requests.

1. **Open an issue first** for anything larger than a small fix, so we can agree on the approach.
2. **Read the docs that apply:**
   - [`docs/ROADMAP.md`](docs/ROADMAP.md): what is being built and in what order.
   - [`docs/DECISIONS.md`](docs/DECISIONS.md): the decisions that are settled.
   - [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): the rules between the parts.
   - [`docs/SERVICES.md`](docs/SERVICES.md): the section of the service you touch, and its working checklist.
   - [`docs/DESIGN.md`](docs/DESIGN.md): for UI work, the tokens and the newspaper look.
3. **Contract first.** An API or event change starts in `contracts/`. Breaking changes get a new `/v2/` path.
4. **Follow the house rules:**
   - Every service has health endpoints, JSON logs, `problem+json` errors and config from environment variables.
   - Integration tests use Testcontainers, not mocks of the database or broker.
   - The UI uses the design tokens only: no new colours, no shadows.
   - TypeScript stays strict, and Rust code has no `unwrap()` outside tests.
5. **Keep it green.** Run the check for what you changed (`make check-svc S=<name>` or `pnpm check`) before opening a pull request.
6. **Commits** follow [Conventional Commits](https://www.conventionalcommits.org) (`feat(review): …`, `fix(desktop): …`), one logical step each. Pull requests use the [template](.github/pull_request_template.md): why, what changed, how it was verified, risk.

Never commit secrets: real values live in your own `.env`, which git ignores. [`.env.example`](.env.example) only holds development defaults.

---

## Licence

Royale Gambit Ultimate is free software under the **GNU General Public License v3.0 or later**. See [`LICENSE`](LICENSE). You may use, study, share and change it. Anything you distribute that is built from it must also be released under the GPL.

**Third-party parts keep their own licences:**
- **Stockfish 19:** GPL-3.0. Its licence ships with the app.
- **chessops:** GPL-3.0.
- **chess.js:** BSD-2-Clause.
- **Puzzles:** the Lichess puzzle database, CC0.
- **Opening names:** [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), CC0.
- **Over-the-board games:** the Lichess broadcast database, CC BY-SA 4.0.
- **Fonts:** Playfair Display, Source Serif 4 and IBM Plex, all under the SIL Open Font License.
- **Board sounds:** CC0. Credits in `apps/desktop/src/assets/sounds/CREDITS.md`.
- **Piece sets:** credited in `apps/desktop/src/assets/pieces/CREDITS.md`.
- **World champions' photos:** credited in [`assets/wc-pictures/CREDITS.md`](assets/wc-pictures/CREDITS.md). Some licences are still being confirmed before the first public release.

Royale Gambit Ultimate is an independent project. It is not affiliated with Lichess, Chess.com or the Stockfish team.

---

## Contact

Made by **Mohamed Amine Ammar**: [ammar.mohamdamine@gmail.com](mailto:ammar.mohamdamine@gmail.com) · GitHub [@aminammar1](https://github.com/aminammar1)
