<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-night.webp">
  <img alt="Royale Gambit: a chess training app printed like a vintage chess newspaper. Three pages from the app: the champions, a lesson on forks, and the coach." src="docs/readme/banner-day.webp">
</picture>

# Royale Gambit Ultimate

**A chess training app that looks like a vintage chess newspaper.**

Play a friend at one board or a world champion at any age, analyse with Stockfish 19, learn from your first move to your first endgame, review your games with a coach you name, solve puzzles that climb with you, and keep your whole archive in one place. Every page comes in a Day Edition printed on paper and a warm Night Edition; this README shows the one that matches your GitHub theme.

> **Status:** version 1.5 is a test release for Windows, macOS and Linux, not a production release. The online features run on a test server, which may be down at times; everything local keeps working. See the [disclaimer](#disclaimer).

[Download](#download-and-install) · [What's in it](#whats-in-it) · [Where each part runs](#where-each-part-runs) · [How it is built](#how-it-is-built) · [Run it from source](#run-it-from-source) · [Contributing](#contributing) · [Disclaimer](#disclaimer)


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

## What's in it

Each part says where it runs: **in the app** (your computer, offline too) or **on the server** (signed in, through the gateway).

| | |
| --- | --- |
| **The front page.** The day's quote from a world champion, quick ways into each section, the daily puzzle as a chess column, and your recent games with both accuracies.<br><br>*Runs:* in the app; your rating and reviewed games come from the server when you are signed in. | ![The front page, Night Edition](docs/screenshots/home-night.webp) |
| **Play** at one board: clocks from bullet to classical, Chess960, odds games, positions you set up yourself, players kept on this computer with their own Elo ratings, and every finished game saved.<br><br>*Runs:* in the app, saved in SQLite. | ![Play setup](docs/screenshots/play-day.webp) |
| **The champions** *(new in 1.3).* Ten world champions, Tal to Sindarov, each as a kid and at his peak: twenty bots with the champion's ratings and opening books. They accept a draw only when the engine sees it level, and a finished game opens in Review in one click.<br><br>*Runs:* in the app, on its own Stockfish; offline too. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/champion-game-night.webp"><img alt="A game against Bobby Fischer at 13" src="docs/screenshots/champion-game-day.webp"></picture> |
| **Analysis** with Stockfish 19 on your computer: best move, the top three lines, an eval bar and arrows. **Live accuracy** grades every move as it is played or pasted, with both players' accuracy and an eval graph.<br><br>*Runs:* in the app; the server's engine (`analysis`) only when the app's cannot start. | ![Analysis, Day Edition](docs/screenshots/analysis-day.webp) |
| **Game review**: accuracy for each side, a game rating, the opening, accuracy by phase, key moments, and every move classed from Brilliant to Blunder.<br><br>*Runs:* on the server (`review`, which asks `analysis` for every position) and saved to your account; with no connection, in the app instead, shown but not saved. | ![Game review](docs/screenshots/review-day.webp) |
| **The coach** *(new in 1.5).* Pick one of six mascots, one per piece (a lion, a cat, a bear, an elephant, a pony and a mouse), name it, and it comments on the key moments of your reviewed games: praise for the good moves, a warning and the better idea for the bad ones. Dress it on Settings › Coach, or switch it off.<br><br>*Runs:* the sentences come from the server (`review`, from templates and Stockfish's facts, no language model); the mascot, its name and its look stay in the app. Hidden on an offline review. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/review-coach-night.webp"><img alt="The coach commenting on a brilliant move in Game Review" src="docs/screenshots/review-coach-day.webp"></picture> |
| **Puzzles**: rated puzzles that climb with you (each one solved first try aims 50 points higher, up to 1000 above your rating; a miss takes it back 100), a daily puzzle and its calendar, Storm, Rush, a ladder of twelve levels and themes.<br><br>*Runs:* rated puzzles on the server (`puzzles`, 46,724 from the Lichess database); a starter pack of 179, checked with Stockfish, in the app for offline practice, which climbs the same way. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/puzzles-rated-night.webp"><img alt="Rated puzzles, with the climb" src="docs/screenshots/puzzles-rated-day.webp"></picture> |
| **Learn** *(new in 1.4).* **The Path**: nine chapters and 35 lessons from the board to simple endgames, each a few steps on the board then practice puzzles, with your place kept. **Videos**: a YouTube video or live stream beside a board of your own, with moments that jump the board. **Books**: your own PDF beside a board, with a page turn and a position saved per page.<br><br>*Runs:* in the app. Videos need the internet but not the server; books are read from your disk and never uploaded. | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/videos-night.webp"><img alt="A video of Carlsen against Niemann beside a board with the same position" src="docs/screenshots/videos-day.webp"></picture> |
| **Library**: import your games from Lichess, Chess.com or over-the-board tournaments, plus PGN files of up to 300 MB, and search them all. A player's card shows their record and the openings they play with each colour.<br><br>*Runs:* on the server (`games`). | ![The archive, Night Edition](docs/screenshots/library-night.webp) |
| **Your player card**: pick your country and a username. No email or password is needed to start.<br><br>*Runs:* in the app; it goes to the server (`auth-profile`) when you sign in. | ![Registration](docs/screenshots/register-day.webp) |
| **Sign in** with an emailed code or your Lichess account, or play without one. **Delete account** in Settings removes the account and its data from every service, then this computer's copy.<br><br>*Runs:* on the server (`auth-profile`, then `review`, `games` and `puzzles` delete their part); the sign-in token is kept in your OS keychain. | ![Sign in, Night Edition](docs/screenshots/signin-night.webp) |
| **Night Edition**: its own warm palette, not an inverted Day. Settings also hold the board themes, piece sets, sounds and your linked accounts.<br><br>*Runs:* in the app. | ![Settings, Night Edition](docs/screenshots/settings-night.webp) |

**Also in the app:**
- **Opening explorer:** masters' games, the Lichess database and your own games (on the server, `games`).
- **Profile:** your ratings, the rating history and your reviewed games over time.
- **Board themes and piece sets:** twelve boards, nine piece sets (two in 3D), arrows and highlights in your colours, soft board sounds.

### Every page

<table>
<tr>
<td width="25%"><img alt="Title screen" src="docs/screenshots/title-night.webp"><br><sub>Title screen</sub></td>
<td width="25%"><img alt="Front page" src="docs/screenshots/home-night.webp"><br><sub>Front page</sub></td>
<td width="25%"><img alt="Play" src="docs/screenshots/play-day.webp"><br><sub>Play</sub></td>
<td width="25%"><img alt="Champions" src="docs/screenshots/champions-night.webp"><br><sub>Champions</sub></td>
</tr>
<tr>
<td><img alt="Analysis" src="docs/screenshots/analysis-day.webp"><br><sub>Analysis</sub></td>
<td><img alt="Review" src="docs/screenshots/review-day.webp"><br><sub>Review</sub></td>
<td><img alt="Puzzles" src="docs/screenshots/puzzles-night.webp"><br><sub>Puzzles</sub></td>
<td><img alt="Learn: Videos" src="docs/screenshots/videos-night.webp"><br><sub>Learn · Videos</sub></td>
</tr>
<tr>
<td><img alt="Learn" src="docs/screenshots/learn-day.webp"><br><sub>Learn · the Path</sub></td>
<td><img alt="A lesson" src="docs/screenshots/lesson-night.webp"><br><sub>A lesson</sub></td>
<td><img alt="Library" src="docs/screenshots/library-night.webp"><br><sub>Library</sub></td>
<td><img alt="Settings › Coach" src="docs/screenshots/coach-settings-day.webp"><br><sub>Settings › Coach</sub></td>
</tr>
<tr>
<td><img alt="Registration" src="docs/screenshots/register-day.webp"><br><sub>Registration</sub></td>
<td><img alt="The coach step" src="docs/screenshots/coach-step-night.webp"><br><sub>Registration · the coach</sub></td>
<td><img alt="Sign in" src="docs/screenshots/signin-night.webp"><br><sub>Sign in</sub></td>
<td><img alt="Settings" src="docs/screenshots/settings-night.webp"><br><sub>Settings</sub></td>
</tr>
<tr>
<td><img alt="A champion game" src="docs/screenshots/champion-game-night.webp"><br><sub>A champion game</sub></td>
<td><img alt="Review with the coach" src="docs/screenshots/review-coach-day.webp"><br><sub>Review · the coach</sub></td>
<td><img alt="Rated puzzles" src="docs/screenshots/puzzles-rated-night.webp"><br><sub>Rated puzzles</sub></td>
<td><img alt="A book" src="docs/screenshots/books-day.webp"><br><sub>Learn · Books</sub></td>
</tr>
</table>

## Where each part runs

| Part | In the app (your computer) | On the server |
| --- | --- | --- |
| Play, the champions | Everything: rules, clocks, the bots on the app's Stockfish, saved games | Nothing |
| Analysis and live accuracy | Stockfish 19 and the grading math | `analysis`, only when the app's engine cannot start |
| Game review | The page; the whole review when the server is out of reach | `review` with `analysis`: the saved review |
| The coach | The mascot, its name, look and when it speaks | `review`: the sentences for each key moment |
| Puzzles | The starter pack (179) for offline practice | `puzzles`: the full set, ratings, the climb, Storm, Rush, the ladder |
| Learn | The Path, your progress, the video player page, your books | Nothing (videos come from YouTube) |
| Library and explorer | Nothing | `games` |
| Card, sign-in, delete account | The card, the token in the OS keychain | `auth-profile`, and every service deletes its part |

### Works offline
The app is local-first. Play, the champion bots, analysis, live accuracy, practice puzzles, Learn's Path and your own books, and your saved games work with no connection; Learn's videos need the internet but not the server. A game review runs on your computer when the review server cannot be reached; it is shown but not saved to your account. The features that need the server show a clear "needs connection" note and never block the board: sign-in, rated puzzles, the library and the explorer.

### Analysis grading and game review
Both grade moves with the same method: Stockfish 19 at depth 18 with two lines, and the same formulas for classes, accuracy and game rating. Live accuracy on the Analysis page runs on the Stockfish inside the app, as you play or paste moves. The Review page asks the review server, which saves the review for the Library and your Profile. When the server is out of reach, the Review page uses the app's Stockfish too. The two can differ by about a point of accuracy, and a few moves can change class, because the engine's answer at a fixed depth depends a little on its earlier searches. The saved review is the server's. How each number is computed: [`docs/review/game-review-method.md`](docs/review/game-review-method.md).

---

## How it is built

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/map-night.webp">
  <img alt="Map: on your computer, the app's screens call the Rust core, which runs Stockfish 19. Over HTTPS, the screens talk only to the gateway, which routes to auth-profile, review, games, puzzles and analysis; review asks analysis for every position. The services keep PostgreSQL (one database each), Redis and RabbitMQ events." src="docs/readme/map-day.webp" width="560">
</picture>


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
- **Fonts:** Playfair Display, Source Serif 4 and IBM Plex, all under the SIL Open Font License.
- **Board sounds:** CC0. Credits in `apps/desktop/src/assets/sounds/CREDITS.md`.
- **Piece sets:** credited in `apps/desktop/src/assets/pieces/CREDITS.md`.
- **The book in the Books screenshot:** J. R. Capablanca, *Chess Fundamentals* (1921), public domain, from [Project Gutenberg](https://www.gutenberg.org/ebooks/33870).
- **World champions' photos:** credited in [`assets/wc-pictures/CREDITS.md`](assets/wc-pictures/CREDITS.md). Some licences are still being confirmed before the first public release.

Royale Gambit Ultimate is an independent project. It is not affiliated with Lichess, Chess.com or the Stockfish team.

---

## Contact

Made by **Mohamed Amine Ammar**: [ammar.mohamdamine@gmail.com](mailto:ammar.mohamdamine@gmail.com) · GitHub [@aminammar1](https://github.com/aminammar1)
