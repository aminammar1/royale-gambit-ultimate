# Royale Gambit Ultimate

**A chess training app that looks like a vintage chess newspaper.**

Play a friend or a world champion, analyse any position with Stockfish 19, review your games with a coach beside you, solve puzzles, learn from lessons, videos and books, and keep your whole game archive in one place. It all comes in a Day Edition printed on paper and a warm Night Edition.

![The title screen, Night Edition](docs/screenshots/title-night.webp)

> **Status:** version 1.5, a test release for Windows, macOS and Linux. The online features run on a test server, which may be down at times; everything local keeps working. See the [disclaimer](#disclaimer).

## Download and install

| System | Download |
| --- | --- |
| Windows 10 and 11 (64-bit) | [RoyaleGambitUltimate-windows-x64-setup.exe](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-windows-x64-setup.exe) |
| macOS (Intel and Apple Silicon) | [RoyaleGambitUltimate-macos-universal.dmg](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-macos-universal.dmg) |
| Linux, any distribution (x86_64) | [RoyaleGambitUltimate-linux-x86_64.AppImage](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-linux-x86_64.AppImage), or the one-line install below |
| Debian, Ubuntu (amd64) | [RoyaleGambitUltimate-linux-amd64.deb](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/RoyaleGambitUltimate-linux-amd64.deb) |

These links always give the newest version. Every release, its notes and a `SHA256SUMS` file to check the downloads are on the [Releases](https://github.com/aminammar1/royale-gambit-ultimate/releases/latest) page.

**Windows:** open the `.exe`. It installs for your user only (no administrator rights), then opens the app; it is in the Start menu after that. The installer is not signed yet, so Windows SmartScreen may warn the first time: choose **More info**, then **Run anyway**. Uninstall it from Settings → Apps.

**macOS:** open the `.dmg` and drag the app to Applications. It is not signed with an Apple certificate yet, so the first time macOS refuses to open it: open System Settings → Privacy & Security, scroll down to the message about Royale Gambit Ultimate and choose **Open Anyway**.

**Linux (x86_64), one command:**
```sh
curl -fsSL https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/install.sh | sh
```
The [script](scripts/install.sh) needs no root. It downloads the AppImage, checks it against `SHA256SUMS`, puts it in `~/.local/share/royale-gambit-ultimate/`, links `royale-gambit-ultimate` in `~/.local/bin`, and adds the app and its icon to your applications menu. Run it again to update. To remove it: `curl -fsSL https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/install.sh | sh -s -- --uninstall`. Your games and settings stay in `~/.local/share/dev.royalegambit.ultimate`; `--purge` in place of `--uninstall` removes them too and signs this computer out, so the next install starts fresh.

**Linux, by hand:** on Debian or Ubuntu, install the `.deb` with `sudo apt install ./RoyaleGambitUltimate-linux-amd64.deb`. On any distribution, download the AppImage, run `chmod +x RoyaleGambitUltimate-linux-x86_64.AppImage` and open it. AppImages need FUSE 2: `libfuse2` on Debian and Ubuntu (`libfuse2t64` on 24.04), `fuse-libs` on Fedora, `fuse2` on Arch.

Stockfish 19 comes inside the app on every system. You don't need to install it.

---

## New in 1.5

Version 1.5 brings three releases at once: the world champions (1.3), Learn (1.4) and your coach (1.5).

### Play the world champions
Ten world champions, from Tal to Sindarov, each as a kid and at his peak: twenty bots. Each opens with his own repertoire, then plays at his rating on the Stockfish inside the app, so they work offline. Take back, offer a draw or resign as in any game, and review it in one click.

<table><tr>
<td width="50%"><img alt="The champions page, Day Edition" src="docs/screenshots/champions-day.webp"></td>
<td width="50%"><img alt="A game against Bobby Fischer at 13, Night Edition" src="docs/screenshots/champion-game-night.webp"></td>
</tr></table>

### Learn
**The Path** takes a beginner from the board to simple endgames: nine chapters, 35 lessons, each a few steps on the board and then practice puzzles. Your place is kept, and nothing is locked.

<table><tr>
<td width="50%"><img alt="The Path, Day Edition" src="docs/screenshots/learn-day.webp"></td>
<td width="50%"><img alt="A lesson on forks, Night Edition" src="docs/screenshots/lesson-night.webp"></td>
</tr></table>

**Videos** play a YouTube video or live stream beside a board of your own; save moments, and the board follows them as the video plays. **Books** open a chess book you have as a PDF beside a board, with a page turn and a position kept for each page.

<table><tr>
<td width="50%"><img alt="Carlsen against Niemann at the 2024 World Blitz, beside the same position" src="docs/screenshots/videos-day.webp"></td>
<td width="50%"><img alt="Capablanca's Chess Fundamentals beside its board" src="docs/screenshots/books-day.webp"></td>
</tr></table>

### Your coach
Pick one of six mascots, one per piece, and give it a name. On Game Review it comments on the key moments: praise for good moves, a warning and the better idea for mistakes. Choose its colour, an accessory and when it speaks in Settings › Coach, or switch it off.

<table><tr>
<td width="50%"><img alt="The coach on Game Review, Night Edition" src="docs/screenshots/review-coach-night.webp"></td>
<td width="50%"><img alt="Settings › Coach, Day Edition" src="docs/screenshots/coach-settings-day.webp"></td>
</tr></table>

### Also new
- **Puzzles that climb:** each rated puzzle solved first try aims 50 points higher, up to 1000 above your rating; a miss, a hint or the solution takes it back 100. Storm and Rush start harder too, and offline practice climbs the same way.
- **Delete account:** Settings › Accounts & sync removes your account from every server, then from this computer.
- **Full screen:** a setting, or F11 on any page.
- **Settings kept:** every setting you change now comes back after a restart.

---

## What it does

| | |
| --- | --- |
| **The front page**: the day's quote from a world champion, quick ways into each section, the daily puzzle as a chess column, and your recent games with both accuracies. | ![The front page, Night Edition](docs/screenshots/home-night.webp) |
| **Analysis** with Stockfish 19 running on your computer: best move, the top three lines, an eval bar and arrows on the board. It works offline. **Live accuracy** grades every move as it is played or pasted, with both players' accuracy and an eval graph. | ![Analysis, Day Edition](docs/screenshots/analysis-day.webp) |
| **Game review**: accuracy for each side, a game rating, the opening, accuracy by phase, key moments, and every move classed from Brilliant to Blunder. With no connection, the game is reviewed on your computer instead. | ![Game review](docs/screenshots/review-day.webp) |
| **Play** at one board: clocks from bullet to classical, Chess960, odds games, positions you set up yourself, players kept on this computer with their own Elo ratings, and every finished game saved. | ![Play setup](docs/screenshots/play-day.webp) |
| **Puzzles**: rated puzzles that climb with you as you solve them, a daily puzzle and its calendar, Storm, Rush, a ladder of twelve levels and themes. A starter pack works offline. | ![Puzzles, Night Edition](docs/screenshots/puzzles-night.webp) |
| **Library**: import your games from Lichess, Chess.com or over-the-board tournaments, plus PGN files of up to 300 MB, and search them all. A player's card shows their record and the openings they play with each colour. | ![The archive, Night Edition](docs/screenshots/library-night.webp) |
| **Your player card**: pick your country and a username. No email or password is needed to start, and the card stays on your computer. | ![Registration](docs/screenshots/register-day.webp) |
| **Sign in** with an emailed code or with your Lichess account, or play without an account. Beside the form: every undisputed world champion. | ![Sign in, Night Edition](docs/screenshots/signin-night.webp) |
| **Night Edition**: its own warm palette, not an inverted Day. Every screen comes in both. Settings also hold your linked accounts. | ![Settings, Night Edition](docs/screenshots/settings-night.webp) |

**Also in the app:**
- **Opening explorer:** masters' games, the Lichess database and your own games.
- **Profile:** your ratings, the rating history and your reviewed games over time.
- **Board themes and piece sets:** twelve boards, nine piece sets (two in 3D), arrows and highlights in your colours, soft board sounds.

### Works offline
The app is local-first. Play, the champions, analysis, live accuracy, the Path's lessons, books, practice puzzles and your saved games work with no connection. A game review runs on your computer when the review server cannot be reached; it is shown but not saved to your account. The features that need the server show a clear "needs connection" note and never block the board: sign-in, rated puzzles, the coach, the library and the explorer. Videos need the internet, not the server.

### Analysis grading and game review
Both grade moves with the same method: Stockfish 19 at depth 18 with two lines, and the same formulas for classes, accuracy and game rating. Live accuracy on the Analysis page runs on the Stockfish inside the app, as you play or paste moves. The Review page asks the review server, which saves the review for the Library and your Profile. When the server is out of reach, the Review page uses the app's Stockfish too. The two can differ by about a point of accuracy, and a few moves can change class, because the engine's answer at a fixed depth depends a little on its earlier searches. The saved review is the server's. How each number is computed: [`docs/review/game-review-method.md`](docs/review/game-review-method.md).

---

## How it is built

```mermaid
flowchart LR
  subgraph App["Desktop app (Tauri 2)"]
    UI["React + TypeScript UI<br/>chess.js · grading.ts"]
    Core["Rust core<br/>SQLite · OS keychain · PDF books"]
    SF["Stockfish 19<br/>analysis · grading · review · champions"]
    UI -- invoke --> Core --> SF
  end
  subgraph Server["Server (Docker)"]
    GW[gateway]
    AP["auth-profile<br/>Spring Boot"]
    AN["analysis<br/>Go + Stockfish pool"]
    GA["games<br/>Go"]
    PZ["puzzles<br/>Go"]
    RV["review + coach<br/>FastAPI"]
    DB[("PostgreSQL · Redis · RabbitMQ")]
    GW --> AP & AN & GA & PZ & RV
    RV -- "positions" --> AN
    AP & AN & GA & PZ & RV --- DB
  end
  UI -- "HTTPS: REST, SSE" --> GW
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

**Game review and analysis.** The Analysis page grades on the app's own engine. The Review page asks the server, and falls back to the app's engine when the server is out of reach:

```mermaid
sequenceDiagram
  participant P as Review page
  participant L as App's Stockfish + grading.ts
  participant G as gateway
  participant R as review
  participant A as analysis
  P->>G: POST /v1/reviews (PGN)
  G->>R: forward
  R-->>P: 202, then each graded move over SSE
  loop positions, ten at a time
    R->>A: POST /v1/analysis/batch (depth 18, 2 lines)
    A-->>R: lines, from White's view
  end
  R-->>P: done: accuracies, game rating, key moments (saved)
  alt server out of reach (offline, timeout, 502-504)
    P->>L: each position at depth 18, 2 lines
    L-->>P: the same classes and accuracies (shown, not saved)
  end
```

**Sign-in.** An emailed code (or Lichess) gives a 15-minute access token and a refresh token, kept in the OS keychain. The gateway and every service that holds user data check the token's signature themselves, with keys from `auth-profile`:

```mermaid
sequenceDiagram
  participant C as Desktop app
  participant G as gateway
  participant A as auth-profile
  participant S as a service
  C->>G: POST /v1/auth/email/start (email)
  G->>A: forward, A mails a six-digit code
  C->>G: POST /v1/auth/email/verify (code)
  A-->>C: access token (15 min) + refresh token
  Note over C: refresh token in the OS keychain
  C->>G: a request with the access token
  G->>G: check the signature (cached JWKS)
  G->>S: forward
  S->>S: check it again, read the user id
```

More in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/diagrams/`](docs/diagrams) and [`docs/DECISIONS.md`](docs/DECISIONS.md).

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

Contributions are welcome: bug reports, ideas and pull requests. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for how to start, the house rules and the checks to run.

- Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
- Security problems are reported privately, as [`SECURITY.md`](SECURITY.md) explains, never in a public issue.
- What the app does for accessibility, and what it does not do yet: [`ACCESSIBILITY.md`](ACCESSIBILITY.md).
- Issues use forms: bug report, feature request or accessibility barrier.

---

## Disclaimer

**A test version.** Version 1.5 is still in testing. The online features (sign-in, rated puzzles, saved reviews, the Library and the explorer) run on a test server, not on production servers. That server may be slow, down or offline at times, and its data may be reset. If it cannot be reached for a while, contact the owner of the project, Mohamed Amine Ammar (see [Contact](#contact)).

**No warranty.** The app is given as it is, without any warranty, as the GPL says. Use it at your own risk.

**Use it fairly.** Royale Gambit is made for training, study and fun. The author, Mohamed Amine Ammar, is not responsible if anyone uses it to cheat, or for anything else anyone does with it, including any misuse or abuse. Using its engine, analysis or bots to get help during a game you are playing, online or over the board, is cheating and breaks the fair-play rules of chess sites, clubs and federations. Don't do it. Anyone who uses the software that way does so on their own responsibility.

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
- **The book in the Books screenshot:** J. R. Capablanca, *Chess Fundamentals* (1921), public domain, from [Project Gutenberg](https://www.gutenberg.org/ebooks/33870).
- **The video in the Videos screenshot:** Take Take Take on YouTube, played through YouTube's embed.
- **Fonts:** Playfair Display, Source Serif 4 and IBM Plex, all under the SIL Open Font License.
- **Board sounds:** CC0. Credits in `apps/desktop/src/assets/sounds/CREDITS.md`.
- **Piece sets:** credited in `apps/desktop/src/assets/pieces/CREDITS.md`.
- **World champions' photos:** credited in [`assets/wc-pictures/CREDITS.md`](assets/wc-pictures/CREDITS.md). Some licences are still being confirmed before the first public release.

Royale Gambit Ultimate is an independent project. It is not affiliated with Lichess, Chess.com or the Stockfish team.

---

## Contact

Made by **Mohamed Amine Ammar**: [ammar.mohamdamine@gmail.com](mailto:ammar.mohamdamine@gmail.com) · GitHub [@aminammar1](https://github.com/aminammar1)
