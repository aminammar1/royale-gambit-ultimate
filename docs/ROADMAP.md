# Roadmap: from first commit to the finished product

The whole product, in order, built as **vertical slices**: each milestone delivers a client feature together with the service it needs. Work **one milestone at a time**. A milestone is done only when its acceptance checks pass and the evidence (test output, screenshots, compose run) is shown. Update the Status column when merged.

**Rules**
- Build only the current milestone. Later ones are listed so you know where the app is going. Never create a service, table or screen "for later".
- A service is created in the milestone that first needs it, from its language's template or reference service (ADR-12), with its contract written first (`contracts/openapi/<name>.yaml`).
- Every milestone ends with `make check` green and `make up` still starting everything.
- **Design first** (from 2026-12-18): every new feature or screen is drawn in Claude Design, Amine judges it, and only then is it built.

| Version | Theme | Milestones | Status |
| --- | --- | --- | --- |
| **Platform** | Monorepo, contracts, gateway, auth | P1–P2 | ☑ |
| **v1.0** | Train: board, local game, analysis, review, puzzles, profile | M0–M7 | ◐ (M3 variations, rest of M7 left) |
| **v1.1** | Library: import and search games | M8–M9 | ☑ (built before v1.0) |
| **v1.2** | Polish: every screen size, colours across platforms, start screen, sidebar, Library pages, accuracy | — | ◐ (v1.2.0, v1.2.1 and v1.2.2 released; the colours wait on the Windows test) |
| **v1.3** | World champion bots | M10 | ☑ (built 2026-12-16, local commits; release screenshots on release day) |
| **v1.4** | Learn: the beginner Path, YouTube mode and Books | M13–M14 | ☑ (built and accepted on Linux 2026-12-17; Windows and macOS checks go to a point release) |
| **v1.5** | AI coach, first step: a named mascot on Game Review | M17 | ☑ (built 2026-12-18, with the v1.5 fixes; local commits) |
| **v1.6** | Kids mode (the last v1 release) | M15 | ☐ (design canvas waiting) |
| **v2.0** | Production: deploy, observability, backups, auto-update; Chess.com sign-in and the champions' games (Lichess sign-in and the explorer are built) | M16, rest of M11–M12 | ☐ |
| **v3.0** | Mobile | M18 | ☐ |

Milestone status: P1 ☑ · P2 ☑ · M0 ☑ · M1 ☑ · M2 ◐ · M3 ◐ · M4 ☑ · M5 ☑ · M6 ☑ · M7 ◐ · M8 ☑ · M9 ☑ · M10 ☑ · M11 ◐ · M12 ◐ · M13 ☑ · M14 ☑ · M17 ☑ (◐ = partly built, out of order; see each milestone's notes)

**Where we are (2026-12-15, v1.2.2 released and in testing with friends; nothing is pushed or released until that testing ends):**
- **Built:** P1, P2, M0, M1, M4, M5, M6 (plus Storm, Rush, ladder, themes, the daily calendar), M8, M9.
- **Built since, local commits while friends test v1.2.2 (2026-12-18):** v1.3 champion bots (M10), v1.4 Learn (M13, M14), v1.5 the coach's mascot (M17) with its fixes: 3D mascots, Delete account, puzzles that climb.
- **Mostly built:**
  - M2: piece sets, sounds, arrows and highlights done; saved themes and following the system for Day/Night are not.
  - M3: the local Stockfish 19 runs the Analysis page (infinite search, Full or Light load), the server engine is the fallback; variations are not built.
  - Live accuracy on the Analysis page: built (2026-12-09, below M3); the Review page reviews on the local engine when the server is out of reach (2026-12-14, v1.2.1).
  - M7: Home, Profile, sign-in, the card, About (Settings) and the Windows and Linux installers (`docs/RELEASE.md`) are done; the outbox, settings sync, signed installers and the v1.0.0 tag are not.
  - M11: Lichess sign-in done; Chess.com is not.
  - M12: Explorer done; the champions' games wait on a source.
- **Left for v1.0, in the suggested order:**
  1. M3 variations (main line plus one level of side lines).
  2. The rest of M7.
- **v1.2 Polish (2026-12-11):** v1.2.0 tagged with the screens, start screen, sidebar, Library pages and accuracy; the colours wait on the Windows test (below).
- ☑ **v1.2.1 (2026-12-14, released):** fixes for short and scaled screens, the sign-in mail, the nav, the macOS engine, countries in the Library, and the offline review (below, under v1.2). Released with a Mac build (tested in CI only).
- ☑ **v1.2.2 (2026-12-15, released, the current release):** scaled Windows screens print as they do at 100%, more fixes for Windows' 125% and 150% (below, under v1.2).
- **Showcase website (2026-12-19):** `website/`, a static Next.js page on Vercel (royale-gambit-ultimate.vercel.app): every feature with the README's screenshots, downloads from the latest GitHub release, the star count baked at build and refreshed in the browser. Design canvas: claude.ai artifact "Royale Gambit: showcase website".
- **v1.5.0 (prepared 2026-12-18):** one release for 1.3, 1.4 and 1.5, version 1.5.0 in the app, notes in `docs/releases/v1.5.0.md`; waiting on Amine's go to push and tag.
- **Version plan (replanned 2026-12-15, then 2026-12-18):** v1.3 world champion bots (M10), v1.4 Learn (M13 the Path, M14 YouTube mode and Books, replanned 2026-12-16), v1.5 the coach's mascot (M17, moved ahead of kids mode on 2026-12-18; the full AI coach later), v1.6 kids mode (M15), the last v1 release. Milestone ids stay as they were. Then v2.0: production (M16), Chess.com sign-in (M11) and the champions' games (M12); then v3.0 mobile (M18).

---

# Platform

## P1: Monorepo, contracts, templates, local stack
- Layout from `ARCHITECTURE.md`. Root `Makefile`: `up`, `down`, `logs`, `watch`, `infra`, `check`, `check-svc S=`, `check-desktop`, `smoke`; service checks run inside each service's Docker `toolchain` stage (ADR-18). `docs/SETUP.md` lists the toolchain.
- `infra/compose`: PostgreSQL (one database per service via init scripts), Redis, RabbitMQ with the `rg.events` exchange, MailHog, published on localhost for inspection tools. Profiles: `infra` (those four only), `full` (infra + every service container), and optional `obs` with OpenTelemetry collector, Jaeger, Prometheus, Grafana.
- `contracts/`: the event envelope schema, an example contract for each template, the first fixtures (perft FENs, two PGNs). A real service contract is written in the milestone that creates the service.
- Three **template services**, each with health endpoints, JSON logs, trace propagation, problem+json errors, Dockerfile, migrations, one real test and a README: Go + Gin (used for `gateway` in P2, then `analysis`, `puzzles`, `games`, `learn`), FastAPI (`review` in M5), Spring Boot (`auth-profile` in P2). Templates live in `services/_templates/` and are copied, not shared as a library.
- GitHub Actions: change detection per path, per-service check, image build, compose smoke test.
**Accept:** `make infra` starts only the four infrastructure containers and prints healthy; `make up` starts everything; every template builds, runs and passes its checks with only Docker on the host; `make check` runs every template's tests; CI is green on a no-op change; a change under `services/x` only runs x's job.

## P2: Gateway and auth-profile
- `gateway` (Go, from the Go template, no database): JWT validation with cached JWKS, rate limit (Redis), CORS, request id, routing table per service, 429 and 401 problem+json.
- `auth-profile` (Spring Boot, from its template): guest token, email code sign-in (code expiry, attempt limits, MailHog in dev), RS256 JWT with 15 min access and rotating refresh tokens, JWKS endpoint, profile create/read/update (username, country, settings), events `user.registered` and `profile.updated`.
**Accept:** integration tests for expiry, replay, wrong code, refresh rotation and reuse detection; a request with a bad token never reaches a service; the full email sign-in works against MailHog through the gateway.

---

# v1.0: Train

## M0: Desktop scaffold, tokens, shell
- `apps/desktop`: Tauri 2 + Vite + React + TS strict + Tailwind v4 + shadcn/ui (radius 0) + Motion + Zustand + Vitest + ESLint + Prettier; Rust fmt and clippy.
- Scripts: `dev`, `tauri:dev`, `build`, `tauri:build`, `test`, `lint`, `typecheck`, `check` (typecheck + lint + test + `cargo test` + `cargo clippy -- -D warnings`).
- `src/styles/tokens.css` implements `DESIGN.md` for both editions; fonts bundled via @fontsource.
- App shell: masthead strip, left nav with the section icons and names from `DESIGN.md` (Home, Play, Analyze, Review, Puzzles, Settings, Profile; Library, Bots, Learn appear with their milestones), the `Logo`, and the Hall of Champions widget (halftone thumbnails pre-processed offline from `assets/wc-pictures/`; confirm the photo licences before release). The player slot shows `Guest · Unregistered` until M7.
- Generated API client setup (`openapi-typescript`) pointing at the gateway.
**Accept:** `pnpm check` passes; `pnpm tauri:dev` opens the window; screenshots of the shell in Day and Night; CLAUDE.md commands match reality.

## M1: Board and local game (offline)
- `src/chess/`: game model over chess.js (make/undo, promotion choice, history, result and reason, PGN import/export with headers).
- Themed board: drag and click-to-move, legal-move hints, last-move and check highlights, coordinates, flip.
- Local game screen: score-sheet move list, optional clocks (5+0, 10+5, 15+10, custom), auto-flip, resign/draw, take back a move, new game, copy PGN, save to local SQLite.
**Accept:** unit tests for castling (both sides, through check rejected), en passant, all promotions, stalemate, threefold, 50-move rule, insufficient material, PGN round-trip; scholar's-mate and stalemate playthroughs with screenshots.

*Built 2026-12-02 (Amine: "a very smooth experience", built in one go, then fixed step by step):* the Play page (`features/play`) for two people at one board, from `local-game.png`. Smooth first: **every move glides**. Before, a piece moving later in board order (most of Black's moves, a White move taken back) had its element moved by React and jumped; pieces are now drawn in key order. The promotion choice stands **on the board at the square**, as on chess sites. The clocks read timestamps and re-render only themselves (no change to the board while they run, measured). Auto-flip turns the board once the move has landed. Clocks: untimed, 5+0, 10+0, 10+5, 15+10, custom. The flag falls on time, and the game is drawn when the other side cannot mate (chessops's per-side rule). Mate, stalemate, threefold, fifty moves and insufficient material end the game on their own, as on chess sites. Resign (the side to move), offer and answer a draw (moving on declines it), take back while the game is on, look back through the moves, copy the PGN, new game (it asks first during a game). A finished game is saved at once in SQLite (`local_games`, migration 0006, `game_save`). The game is held outside the page, so it survives a visit to another section. Left for later: the list of saved games and their sync to `games` (outbox), names other than the card's and "Guest", the time control and auto-flip kept in settings, and the Analysis page using the on-board promotion choice.

*Built 2026-12-03 (Amine: the Play page "feels cringe"; a setup page first, as on chess sites; done in one go):* Play opens on a **setup page** (`SetupPage.tsx`, in the language of `bots-roster.png`): the players kept on this computer (`local_players`, migration 0007, `players_*` commands), each with the rating they set; the board shows the start with each player at their side (picked there, Swap, Random). Time control by kind (Bullet, Blitz, Rapid, Classical, Untimed, Custom). Start position: Standard, **Chess960** (by number, or drawn), **Odds** (pawn and move, knight, rook, queen, given by either side) or **Set up** (a board editor: trays of pieces and an eraser, side to move; chess.js says why a board cannot start). **Rated** games (two listed players, a fair start, both sides having moved) move both ratings by Elo with FIDE's K, saved in the game's own transaction; WhiteElo and BlackElo go in the PGN. The game page is plainer: the board large, each player's strip with their king, rating, material edge and clock; a match card opens the game and a result card closes it (crown, flag, clock, handshake or scales; the rating change; Rematch swaps sides, the odds with them), badges on the kings. Board fixes: a dragged piece leaves its square empty (no faded copy); no square follows the pointer (no framed square under a dragged piece, no tint after a click), and the last move's target lights up when the piece lands. Players have a picture (a piece, a face or an animal; initials until they pick), and both Play pages stack the panel under the board in a narrow window. Pieces glide on an ease-in-out curve over 200 ms instead of jumping; Play's icons are solid (Phosphor Fill); the time control opens as a dropdown over the page, one row per kind; a finished game opens on the Analysis page ("Analyze the game"). The time control is picked as on Chess.com: one button ("10 min (Rapid)") opening every choice by kind, then Start game; the board shows both clocks. Left for later: a rating per time-control kind, the setup choices kept across restarts, the list of saved games.
*Fixes (2026-12-06 to 12-07, PR #18):*
- **Set-up board:** works like chess sites' editors.
  - A click takes a piece off, a drag moves it, and a drag off the board removes it.
  - Tray pieces are clicked or dragged on.
  - Any number of kings can be placed; Start still needs one per side. `placement()` reads the FEN itself, because chess.js drops extra kings.
  - The board fits the window.
- **Players:** Edit and Remove sit side by side on a player's row. Remove asks on the row itself, and Escape keeps the player.

*Accepted 2026-12-03:* the last acceptance items: a stalemate played through on the Play page (Sam Loyd's ten moves, `localGame.test.ts`) beside the scholar's mate, and both games screenshotted to the end in Day and Night on the Newspaper board (result card, rating change, "Saved on this computer").

## M2: Board customization and editions
- Settings: four board presets, piece-set picker (placeholder + slot for the print set), toggles (coordinates, highlights, legal hints, arrows, sounds, auto-flip default), live preview, saved themes in SQLite, Day/Night switch following the system, soft sounds with a global mute.
**Accept:** instant theme changes with no flash; persists across restarts; contrast checks pass in both editions; screenshot grid of 4 presets x 2 editions.

*Pulled forward (2026-11-26):* the Board & pieces page with the five square themes of `board-customization.png` (Newspaper default, pieces outlined so they read on black squares), the display switches (coordinates, last move, legal-move hints, arrows) and a live preview, saved in the local SQLite `settings` table with the edition. Left for M2: piece sets, sounds, saved themes, following the system for Day/Night per board.
*Arrows (2026-12-06 to 12-07, PR #18):* an Arrows colour row and an Arrow style choice (Printed, Lichess, Broad, Thin, Dashed) on Board & pieces, each style shown as a sample. The Lichess style is round and see-through, with no elbow for knights. The preview stays in view while the page scrolls.

*Pulled forward (2026-11-27):* the board's own drawing layer in place of react-chessboard's (which now only lends the Classic pieces): glides with no jump at the end, press-to-pick and frame-by-frame drag with the square beneath outlined, as on chess sites; board sounds mastered warmer, one per kind (move, capture, check, castle, promote), that vary knock to knock and sound when the piece lands; Piece speed (Fast by default), right-button arrows and marked squares, highlight colours from the theme or the player's choice, wood grain on the wood themes. See `docs/DESIGN.md` Board themes and Motion.

## M3: Local engine and analysis board
- Rust `engine/`: spawn Stockfish sidecar, UCI handshake and options (Threads = cores-1, Hash 256 MB, MultiPV 3), serialized queue, `info` parsing, White-normalized scores, throttled events, clean shutdown, restart on death. TS `engine/` client.
- Analysis page: paste FEN/PGN or set up a position; eval bar; best-move box; top 3 lines as a printed table; best-move arrow; variations (mainline + one level); engine on/off, depth and infinite.
**Accept:** Rust tests for UCI parsing (cp, mate, bounds, multipv, wdl) and perspective; integration test starts the real binary and gets `bestmove`; UI stays at 60 fps during infinite analysis; no zombie processes after quit.

*Pulled forward (2026-11-26) from M1 and M3, ahead of both:* the `src/chess` game model over chess.js (play, FEN/PGN in, PGN out, engine lines in SAN), the themed `react-chessboard` (Newsprint preset, last move, check, engine arrows, click or drag, promotion choice) and the Analysis page from `analysis.png` (score sheet, eval bar, best move, top three lines, Flip, Copy PGN, set up a position), running on the server engine (ADR-05 amended). Left for M1: the local game, clocks and saving games. Left for M3: the local Stockfish sidecar, infinite analysis, variations.

*Local engine built (2026-12-09, Amine: native Stockfish 19 only, with a load setting; Stockfish 19 Lite, the stockfish.js WebAssembly build, kept for later: M7 installer size, a fallback, or M18 mobile):* the release of `analysis` is bundled (`pnpm engine:fetch`, checksum per platform, `bundle.externalBin`), started by the Rust core with `tokio::process` rather than the shell plugin (ENGINE.md). One task owns the process: a new search stops the running one and waits for its `bestmove`, lines leave from White's view at most about ten a second per line, a process that dies is started again once, and `quit` then kill on exit. The page asks the local engine first and the server for the rest of the session when it cannot answer. Depth gains ∞ (until the position changes), and a Load choice sits under it: Full (every core but one, 256 MB) or Light (one core, 64 MB). Checked: the UCI fixtures of `analysis` pass in Rust; the real binary finds a best move, scores Black's mate in one as −1 for White, replaces an infinite search, and leaves no process after `quit`; the page keeps the screen's frame rate while lines stream (measured in Chromium through Vite, not yet in the app's own webview). Left for M3: variations (their own PR).

*Live accuracy built (2026-12-09):* both accuracies, the eval graph and each move's class on the Analysis page update as moves are played or arrive, like a broadcast's live view; the base for Learn's YouTube and book training (M13, M14). A second local Stockfish grades the game (Light load, the review's depth 18 and two lines), the server engine when none runs; the review math is copied to TypeScript (`src/chess/grading.ts`, ADR-08 amended) and passes the review's golden cases. The game rating shows when the PGN gives the ratings. The openings table now holds the positions named lines pass through, for the Book class. Left: Chess960 (as the review). *Done 2026-12-14 (v1.2.1):* offline review on the same code, the Review page's fallback.

## M4: `analysis` service
- Go service from the template (the first Go service after the gateway): Stockfish process pool, priority queue (live over batch), `POST /v1/analysis/positions`, `POST /v1/analysis/batch`, SSE stream, Redis cache keyed by EPD + depth + multipv + engine version, White-normalized scores, pool restart on crash.
- Stockfish binary in the image, version pinned and checked at start.
**Accept:** the same UCI parser fixtures as M3 pass; cache hit under 20 ms p95; killing a Stockfish process mid-request recovers; a load test of 50 concurrent batches does not starve a live request; no zombie processes.
*Pulled forward (2026-11-26, Amine works out of order), before M3:* built as specified, with Stockfish 19. Its UCI parsing fixtures live in `contracts/fixtures/uci/` and are the ones M3's Rust parser must pass. The Go template was retired after it (ADR-12): `services/analysis` is the Go reference. The cache key also holds the 50-move count and a fingerprint of the positions since the last capture or pawn move, because Stockfish's answer depends on both (Amine, 2026-11-26, after the chess review showed a repetition poisoning the plain position's entry).

## M5: `review` service and Review page
- FastAPI service from the template: `POST /v1/reviews` (PGN only; a game id is accepted from M8) returns 202; worker consumes `review.requested`, calls `analysis` per batch, computes win%, classification, accuracy, key moments (numbers, glyphs and the best move; no written commentary, that belongs to the coach in M17); SSE progress; cancel; `review.completed`.
- Review page: board, eval graph (ink line, no fills), annotated score sheet with glyphs and red marks, key-moments list with "show best" arrows, progress and cancel.
**Accept:** golden-file tests in `contracts/fixtures/review/` match hand-computed numbers; the blunder fixture flags the right ply; cancel leaves no running work; a job survives a worker restart; client shows a clear state when offline.
*Done (2026-12-07).* Amine's choices: Chess.com's classes and bands (Brilliant to Blunder, Miss, Forced, Book), the moves filling in while the engine works, the class icons redrawn as ink stamps, and a score "like Chess.com" (an accuracy fitted to Chess.com's own numbers, plus a game-rating estimate). The service reviews at depth 18, two lines, through `analysis`, and streams each graded move; Lichess's accuracy (matched on 6 games) stands until the calibration runs. A 41-move game reviewed in about 30 s; cancel, ask again, and a restart mid-run all resume. The page opens on the start position, like Analysis; Review buttons on Play (after a game), Analysis, Profile and Home; Profile and Home show both accuracies of reviewed games when signed in. Left for later: the calibration run (needs Chess.com usernames), "train on puzzles from these mistakes", `games` consuming `review.completed` and "review all unreviewed" (M8/M9 follow-ups), offline review with the local engine (M3), Chess960 review (since done: the calibration, `review.completed` in `games`, "review all unreviewed" on 2026-12-08, the offline review on 2026-12-14). A guest's reviews last as long as the guest token (about 15 minutes); asking again re-reviews from the cache.
*Finished (2026-12-08, Amine: "finish all the game review feature"):*
- **Calibration:** accuracy fitted on 828 rated games of 18 players from 173 to 3483 (Amine's own and public accounts at every level, each band weighing the same), 4.57 points from Chess.com's per player per game for a player left out of the fit (6.15 with Lichess's constants). The story of the fit is in `docs/review/game-review-method.md`.
- **Game rating:** shown, from the opponent's rating and the gap between the two accuracies (accuracy alone barely tracks strength), 153 rating points off for a player left out of the fit; none without the opponent's rating.
- **Phases and opening:** each side's accuracy in the opening, middlegame and endgame, and the opening reached, on the Review page.
- **Profile, From the reviews:** accuracy and game rating over the reviewed games, by colour, speed and phase, game by game, moves of each class per game, openings by accuracy, and "Review unreviewed games" (25 at a time).
- **Library:** `games` consumes `review.completed`; cards show both accuracies, and a Review filter keeps the reviewed or the unreviewed.
- **Fixes:** older reviews are computed again by the current method when read; a resigned game keeps its result; the accuracies in Home's and Profile's game rows no longer break the row.
- **Still left:** "train on puzzles from these mistakes" (not scheduled), Chess960 review, and a guest's reviews outliving the guest token. *Done 2026-12-14:* offline review with the local engine.
*Next tries to improve the review (Amine, 2026-12-08; each measured with `calibrate.py` on the cached searches, before and after, as `docs/review/game-review-method.md` §9.4 says):*
1. **More players where the fit is thin:** 1600–1999 has 18 sides, under 1200 is the least accurate (about 8 points). Add club players there and refit; a refit of the cached games (`data/raw/review-calibration-cache.json`, outside git) takes about 20 minutes, new games about 3.5 a minute of engine time.
2. **A win% curve that depends on the players' ratings:** a +2 position is easier to convert at 2400 than at 800. Likely the largest gain left for both accuracy and the classes. *Tried in v1.2 (2026-12-11): no gain (held-out error 4.53 against fit-v3's 4.20), dropped; the move-accuracy curve follows the mover's rating instead.*
3. **Engine depth and lines:** measure the error at depth 20–22 and with 3 lines (Great would see past the second-best move); keep the cheapest setting that helps.
4. **Brilliant's "left to be taken" test:** a full exchange evaluation on the square instead of attackers and defenders.
5. **Time use:** read the `%clk` comments of imported games and show time per move and time trouble beside the classes.
6. ☑ **Offline review** on the local engine, on the live accuracy's code: done 2026-12-14 (v1.2.1), the Review page's fallback (`docs/ENGINE.md`).
7. **Brilliant needs calibrating (noted 2026-12-18, not scheduled):** tested against Chess.com on real games, Brilliant is rarely found here where Chess.com finds it, so Game Review needs adjusting later: fit the Brilliant test (the sacrifice and "left to be taken" rules, item 4, and its win% bands) on games Chess.com marked, as the accuracy was fitted. No work on it in v1.5.

## M6: `puzzles` service and Puzzles page
- Go service from the template; `scripts/build-puzzles` imports a balanced Lichess subset (I download `lichess_db_puzzle.csv.zst` into `data/raw/`); endpoints next, attempt, daily; Glicko-lite rating; event `puzzle.attempted`.
- A small bundled starter pack (generated by the same importer) so puzzles also work offline; the full set comes from the service. Puzzle player: opponent's first move auto-plays, solve, retry/solution/hint, alternative mates accepted, rating and history, daily puzzle "chess column" component.
**Accept:** validator tests including alternative mates; rating fixtures; importer reproducible; daily puzzle deterministic per date; screenshots of solved, failed and hint states.
*Done (2026-12-04).* Glicko-1 from 1500 / deviation 100 (was 200; floor 50, provisional above 75 since 2026-12-07); only a first attempt is rated, a hint or the solution makes it unrated. Signed in, puzzles are rated by the service; a guest (whose token changes every few minutes) and an offline player practise the starter pack, unrated. The set is built into the service (`services/puzzles/seed/`): 46,724 puzzles from the Lichess file of 2026-12-01 (`cmd/build-puzzles`), and a 180-puzzle starter pack in the app.
*Added (2026-12-04, Amine asked for Lichess / Chess.com variety):* a Puzzles front page with rank names and a bar to the next rank; Puzzle Storm (three minutes, −10 s a mistake, +3 s for five in a row) and Puzzle Rush (three strikes), unrated, best scores kept (`POST /v1/puzzles/runs`, idempotent by run id); a ladder of twelve 200-point levels (ten first-try solves each, stars for accuracy); Themes in five sections with accuracy per theme. No design boards yet: built from the tokens, to be reviewed.
*Added (2026-12-05 to 12-07, PR #18, Amine's reviews):*
- **The daily calendar:** every day's puzzle, missed days playable. A daily puzzle stays on its day (no Skip or Next into rated puzzles), and "To the calendar" returns with the day filling in.
- **Smaller rating steps:** see the Glicko numbers above.
- **In-board promotion picker:** Puzzles and Analysis now pick the promotion on the board, as Play does.
- **Show the solution:** goes back to the start and plays the line move by move.
- **Hint:** colours the square of the piece to move.
- **Storm and Rush:** nothing over the board; the rules and results sit in the right column.
- **Names:** puzzles are named by theme and rating, with no numbers.
- **No rating chart on the Puzzles page:** the puzzle rating history lives in the Profile.

## M7: Sign-in, Home, Profile, packaging → v1.0
- First run: country with flag, username, player card badge (local profile); then optional email sign-in against `auth-profile`; guest stays available. Token in the OS keychain. Profile sync through the outbox.

*Pulled forward (2026-11-25, Amine works out of order):* the Start screen, sign-in page (email and Lichess), Welcome and step 2, and the card's sync with `GET/PUT /v1/profile`: each account's card lives on the server and comes back on any machine; a guest card is uploaded when its player signs in; registering while signed in saves to the server first (409 username-taken shows on the field). Left for M7: the outbox (an unsynced card is retried at the next sign-in, not in the background), settings sync, and the Profile page.
*Profile and Home (2026-12-04):* the Profile page (card with puzzle rating and peak, W·D·L and score, notes, a twelve-week rating chart, results with REVIEW opening the Review page since M5) and Home's chess column, recent games and the nav slot's rating. Only the player's own games count: local games where the card's name sat at a side, and imports under the Library's My games names (verified Chess.com linking waits for M11).
*Profile reworked (2026-12-05 to 12-07, PR #18):* a sports page of the player's own games, kept up to date.
- **Each account apart:** each Lichess or Chess.com account shows the site's own ratings at every speed. They come from `GET /v1/players/ratings` (`games`), with Lichess's rating history for the chart. The From filter, card, ratings table and chart keep accounts apart.
- **Rating pools:** Chess960 is its own pool. `puzzle` is a pool too: the Lichess puzzle rating and its history, shown beside the app's own puzzle rating ("Puzzles here"). Chess.com is left out because it publishes only best and lowest tactics ratings.
- **Score:** it still comes from the games filed here.
- Home front page (masthead, quick actions, daily puzzle column, recent games, halftone on mastheads only). Profile page (card, rating chart, results table). The card rating is the puzzle rating from `puzzles`. About screen.
- Installers for Windows, macOS, Linux via CI; signing steps in `docs/RELEASE.md`.
**Accept:** clean install on all three OSes → first run → play → review → puzzle; app works as a guest with the backend down (local features), with clear offline states for the rest; v1.0 tag only when Amine says so.

---

# Not scheduled
Shown on the boards but in no milestone yet: "Train on puzzles from these mistakes" (Review), a Language setting, "Set up a position" presets on the local game. Add them to a milestone before building.

---

# v1.1: Library

## M8: `games` service and import
- Go service from the template: save and search games, import jobs by username from Chess.com (monthly archives, User-Agent with contact info) and Lichess (NDJSON export), dedupe by game hash, ECO opening tagging, `import.requested`/`game.imported`/`game.saved`, consumes `review.completed`.
- PGN file import in the client.
**Accept:** import 100+ games for a real username on both sites; re-import adds nothing; rate-limit and malformed-PGN tests; progress over SSE.

*Pulled forward (2026-11-28, Amine's order: M8, M9, then M12 with the rest of M11):* the `games` service, built as specified and accepted: 300 of DrNykterstein's games from Lichess and 300 of Hikaru's from Chess.com through the gateway, and a second import saved 0. Amine's choices: imports cap at 2,000 games a username; the User-Agent names the project's GitHub page, never a person's email. Left for later: consuming `review.completed` (M5, when `review` exists); the PGN file import in the client comes with the Library page (M9).

## M9: Library page ("card catalogue")
- Client sync of local games through the outbox; search by player, opening, result, date, source; filters and sort; virtualized list; "review all unreviewed"; per-player stats (openings, win/draw/loss by color, common mistakes).
**Accept:** a 10k-game fixture searches in under 200 ms server-side; offline shows local games only; screenshots in both editions.


*Pulled forward (2026-11-28), with M8:* the Library page as specified, on the `games` service: search by player, opening and words, result and dates, paged cards (thirty at a time, more on scroll), the player's record (`GET /v1/games/stats`), imports followed live and PGN files, a card opening in Analysis. Accepted: a 10,000-game library searches in under 200 ms (a test seeds it); screenshots in both editions with 2,000 real games. My choice, to confirm with Amine: the archive needs an account (a guest's identity is new each session). Left for later (done 2026-12-08 with M5: accuracies on the cards, a Review filter, and "Review unreviewed games" with the errors per game on the Profile): a guest's local games and their sync through the outbox (need local games, M1).

*Added 2026-11-30 (Amine's requests):* deleting games (one card, one player's games, or the whole archive; deleted games leave My games at once) and the archive's size on the server, with a line saying nothing is kept on this computer; **over-the-board imports**: a titled player found by name in FIDE's list (Lichess's copy, with photos) and their finished games from the tournaments Lichess broadcasts, moves only; **player photos** on the player card (the FIDE photo with its credit, or the Chess.com avatar), fetched through `games`. Fixed: Chess.com accounts whose archive list answers 404 (MagnusCarlsen) are read month by month; a username with a space says what a username is; an import that finds no games says so; over-the-board imports leave out knockout games never played and forfeits without a move.

*Reworked 2026-12-01 (Amine: "the same ease as Chess.com", to see one's own games or prepare against an opponent):* one search box. Its words search the catalogue as they are typed, and its suggestions offer players already in the archive, titled players from FIDE's list (their tournament games are imported) and the words as a Lichess or Chess.com username to import; the player chosen becomes a tag in the box. One row of filters (played as, result, speed, source) with Sort by the count. The player card adds the openings they play most **with White and with Black** (`openings_white`, `openings_black` on `/v1/games/stats`); a click shows those games. "Fetch new games" imports a player's newest games from where they came from. Dropped from the page: the opening chips, the ECO box, the date range and the import tabs (the search box does their work). The same day: the Library **opens on the player's own games**. Their names are kept in the local settings (`library_my_names`): the first username imported into an empty archive, or any player marked "This is me". They are offered first as "My games". A player's games are written **from their side** (vs opponent, Won/Lost/Drawn, colour, their rating first), and the player's record and openings sit above the cards. Their own names are per computer, not per account: they move to the profile if that matters.

*Reworked again 2026-12-01, after Amine tested it (the old layout read better; titled players' usernames differ between the sites; imports and dates must be under the player's control; the page jumped while games loaded):* the search box now **previews real accounts** as one types: the Chess.com account of that name (with its title and the name the player gives) and up to three Lichess accounts (the exact one, then titled ones), from `GET /v1/players/accounts`, next to FIDE's titled players. Choosing one fills the **Import games** panel, back on the right as before (Lichess, Chess.com, OTB tabs, a username box), now with **how many games** (newest 50 to 2,000) and **which years** for every site (`from_year`/`to_year` no longer only for `otb`). Speed is a row of chips again; the catalogue has a **Played** filter (last 7, 30, 90, 365 days, or between two dates). Games arriving from an import, or a card taken out, no longer flash the bar, blank the count or collapse the player card; the list is not cut back to its first page once one reads on; the window keeps room for its scrollbar so nothing shifts sideways when cards arrive. *Same day, after more testing:* deleting thousands of games timed out and deleted none (no index on `game_positions.game_id`; migration 0009, and the gateway gives `/v1/games` 60 s). Over-the-board imports read a server-side index of Lichess's broadcast database first (ADR-20 amended), then crawl only newer tournaments. **Done in its own PR (Amine's decision, 2026-12-01): Chess960 / Freestyle games, fully supported.** Imported, listed and opened in Analysis like any game: chessops beside chess.js for 960 games (ADR-03 to amend), Stockfish's Chess960 mode in `analysis`, `games` filing them without the Go library replaying them, a `variant` field in the contracts. The broadcast index already keeps them (`otb_games.variant`). The Library filters by variant (Any, Standard, Chess960; `variant` on `GET /v1/games`).
*Reorganized 2026-12-08 (Amine: the Library "looks very chaotic and misses the database import"; organized by players, sources, openings, custom games and databases, not only the search):* a **shelf** beside the catalogue. The archive: every game, My games by where they came from (Lichess, Chess.com, over the board, with the name of each site), custom games (filed from a PGN). The **databases**: named collections kept apart from the archive (create, rename, delete with their games), each searched and filtered like the archive; a PGN file of up to 300 MB is filed into one in parts of 2,000 games, with a progress bar (5,200 games in 11 s on the dev stack). The players with the most games and the player's own openings by family, each a click away. A database's games stay out of the archive's search, player cards, explorer and imports, and the same game may be in both (`collections`, migration 0013; `GET /v1/games/shelves`, `/v1/collections`). Below 1,600 pixels the import panel goes under the shelf. Left: the games played here (SQLite) on the shelf, which waits for their sync (outbox).

---

# v1.2: Polish

*Planned 2026-12-11 (Amine, after installing v1.0.1 on Windows): a fix release before the bots release, tagged v1.2.0.*
- **Every screen size:** tablets (768 px wide) to 5120 px super-ultrawide, at Windows' 125% and 150% scale and on Macs. The window fits the monitor on start; reading pages keep a maximum width, board pages let the board grow; checked in Chromium (WebView2) and WebKit (WebKitGTK, macOS).
- **Colours across platforms:** the Windows installer and the Linux AppImage both print differently from `pnpm tauri:dev`. The AppImage bundles its own WebKitGTK (2.50, from the Ubuntu 22.04 build runner) and forces GTK's Adwaita theme (`GTK_THEME=Adwaita:dark|light`), while dev uses the system's WebKitGTK (2.54) and theme. Compare the tokens side by side in all three, and check what Day/Night "follow the system" picks in each.
- **Start screen:** a slower newsreel, smaller champion portraits on the poster wall.
- **Sidebar:** the same items in a modern desktop-app nav (an indicator that glides between items, a collapse the player controls, shortcuts), from a new design board.
- **Library in separate pages:** My games, Databases and Players, with Import as a side panel, from a new design board, in place of one page with a shelf, cards and a right column.
- **Accuracy:** a win% curve that depends on the players' ratings, Book moves scored 100, a softer second blunder in a row, more players in 1600–1999; each kept only if the held-out error drops (`docs/review/game-review-method.md` §9.4). The review and the live accuracy change together (ADR-08).
**Accept:** screenshots of every page across the screen sizes in both editions; the colours match between dev, the AppImage and Windows; the held-out errors before and after each accuracy change; the Windows installer tested at 125% or 150%.

*Built 2026-12-11, tagged v1.2.0 (the nav at its old size after a first test, instant hover and selection, no shortcut hints):*
- **Screens:** the window opens maximized when 1440×900 does not fit the monitor (1080p at 125% or 150%); pages stop at 120 rem on ultrawide screens; Analysis and Settings stack below 1024 px; checked at 768×1024, 1024×768, 1280×720, 1366×768, 3440×1440 and 5120×1440 with no sideways overflow.
- **Start screen:** cuts 125 → 350 ms, last frame 1.2 s, portraits about 40 % smaller in seven slower rows.
- **Sidebar** (`design/newsprint/part-left-navigation-v1.2.png`): groups Train · Archive · You, a gliding current-page mark, a rail the player chooses (Ctrl+B, kept in settings) and always below 1200 px, tooltips on the rail, Ctrl+1–8, compact champion and player rows.
- **Library** (`design/newsprint/library-v1.2.png`): My games, Databases and Players as tabs and routes, games as rows (cards as an option), filters as chips on one sticky row, Import as a side panel with the archive's size. Left: the Players list's record and openings columns (one request a player), a database's size and last change (not in the API).
- **Accuracy (method fit-v3):** the move-accuracy curve follows the mover's rating; held-out error 4.57 → 4.20. The win% curve by rating (4.53), Book moves at 100 (4.58) and a softer second blunder (4.57) did not help and were dropped (`docs/review/game-review-method.md` §8.5). Left: more players in 1600–1999.
- **Left for v1.2.x:** the colours across Windows, the AppImage and dev, from Amine's Windows screenshots; the first-run edition (Day or follow the system).

*v1.2.1 (2026-12-14), fixes, released:*
- **Short and scaled screens:** a page opens at its top (the shared scrolling column kept the last page's place, which hid the Puzzles title). Every size is in rem, so the root font size scales the whole page down on short windows: to 85 % at 100 % scale, to 75 % at 150 % and above. Settings has a Page size choice (Auto, 85 %, 100 %, 115 %). The window starts hidden and shows once it is sized; the minimum height is 360 px. Checked at 1366×768, 1536×864, 1920×1080 and 2560×1440, each at 100, 125, 150 and 175 %.
- **Sign-in mail:** sent under the server's own name (`hostname` in the test compose), it lands in the inbox with SPF, DKIM and DMARC passing, and the HTML part arrives.
- **Nav:** a rule between the champion row and the account.
- **macOS:** the Intel half of the universal Stockfish reads its network from the Apple half at a fixed offset, which signing moved. The release job now patches the offset after signing and checks it (`scripts/mac-stockfish-net.mjs`). The Mac build runs only when asked (`workflow_dispatch` input `mac`).
- **Offline review:** when the review server cannot be reached (offline, a timeout, the gateway answering 502 to 504), the Review page reviews the game on the app's Stockfish (its own `review` engine slot) with the same math and settings; shown, not saved. Checked against the server on two games: accuracies within 1.3 points, about nine moves in ten in the same class (`docs/ENGINE.md`). The README gains architecture diagrams.
- **Library, countries:** a player's record shows their results against each opponent country as a league table, most wins first, and My games names the country the player wins most against. The Players page has a country column and filter. `games` looks the countries up in the background from each site's profile and from FIDE federations (`player_countries`, migration 0014).

*v1.2.2 (2026-12-15), fixes, released (the current release, in testing with friends):*
- **Scaled screens, again:** at 125% and up a 1080p screen is only 1536 by 824 CSS pixels (1280 by 672 at 150%), and the layouts switch on the window's width in pixels, so Home and Puzzles stacked their columns however small v1.2.1 made the text. The app now zooms the page out where the screen's work area at its scale is smaller than a 1080p one at 100% (`zoom_for` in `src-tauri/src/lib.rs`), as a browser's Ctrl+minus does: the page gets the room and the size it has at 100%. Larger screens keep their scale (1440p at 125%, 4K at 200%), and short windows at 100% keep v1.2.1's smaller print. Checked on Linux at 200% (WebKitGTK); Windows waits on its test.

---

# v1.3: World champion bots

## M10: World champion bots
*Replanned 2026-12-15, an open test feature:* ten champions, Tal, Fischer, Karpov, Kasparov, Kramnik, Anand, Carlsen, Ding, Gukesh and Sindarov, each as a kid and at his peak. Ratings, sources and the strength rules are in `docs/bots/champions.md`. **No `bots` service:** the app's own Stockfish plays the bots, so they work offline (ADR-05 amended, ADR-22).
1. **Design first:** the bot picker (the v1.3 canvas in `design/README.md`, built on `bots-roster.png`), checked before any code.
2. **Engine:** a fourth engine slot, `bot`, in the Rust core. A request can carry a strength (`elo` 1320–3190, or `skill` 0–20 with a node limit), which sets `UCI_LimitStrength`, `UCI_Elo` and `Skill Level`, validated like every other field. Tests cover the options sent and refused values.
3. **Roster:** `features/bots/roster.ts`, the twenty bots: name, version, age or year, rating, source line, a short line about the champion at that age, and the opening repertoire (SAN lines checked by chess.js in a test).
4. **Avatars:** twenty drawn SVG portraits in ink (no photos), the kid as the same face younger, each with the champion's name beside it.
5. **Picker page:** a Bots item in the nav (Train), the champions list, a Kid or Peak choice, Play as, time control, Start.
6. **Game:** Play's game page with the bot at one side: it opens from its repertoire, then searches on the `bot` slot after a human-like wait. Takeback, resign and draw as on Play (the bot accepts a draw only when the engine sees it level or worse). The game is saved in SQLite with the bot's name (migration: the opponent's bot id on `local_games`), and Review opens it in one click.
7. **Weak kids:** fit the node limits of Carlsen 904 and Gukesh 1291 by bot-against-bot matches against `UCI_Elo 1320`, written in `docs/bots/champions.md`.
**Accept:** strength order over N bot-against-bot games (kid Carlsen < kid Gukesh < UCI_Elo 1320 < kid Fischer…); every bot move is legal; the board stays at 60 fps while the bot thinks; no engine process is left after the app quits; screenshots of the picker and a game in Day and Night.

*Built 2026-12-15 (steps 1 to 6, local commits only while friends test v1.2.2):*
- **Engine:** the `bot` slot with `elo`, `skill`, `nodes` and `movetime`, checked against the real binary (a skill-0 bot plays a legal move, then full strength comes back).
- **Roster:** the twenty bots, each line of every book checked legal by chess.js.
- **Portraits:** the champions' photos engraved in ink (`scripts/engrave.py`), each with the flag he played under then (the Soviet flag for Tal and the young Karpov, Kasparov and Kramnik). In Night they print on a shaded paper plate, never inverted.
- **Champions page:** in the nav under Train (Ctrl+3). It lists the champions and shows the chosen bot with Kid or Peak, Play as, time control and Start.
- **Game:** Play's page with the champion in one seat. He thinks on the `bot` slot, answers draw offers from the engine, takes back to your move, resigns for you if you resign, and is never rated. The game is saved with his id (migration 0009), and the end card leads with Review.
*Measured 2026-12-16 (step 7 and the strength run, `scripts/bot-strength.mjs`, `docs/bots/champions.md`):*
- **Weak kids:** kid Carlsen now plays 12% of his moves at random on top of Skill Level 0. He measures 915 against his 904 over 400 games (he was about 1294). Kid Gukesh measures 1272 against his 1291 as he was, so he is unchanged.
- **Every other bot:** each played 60 games against Stockfish 100 below and 100 above his rating. All 18 measured within their ±92 interval. The mean gap is −14; peak Carlsen measured 2907 ± 92.
- **Order:** holds from kid Carlsen through the kids to the peaks. The peaks, often under 30 apart, cannot be ranked by matches.
- **Clean quit (2026-12-16, checked in the app on Linux):** with the bot's Stockfish running, closing the window, a SIGTERM and a SIGKILL sent while the bot was searching all left no Stockfish within a second. A normal exit quits each engine slot (`quit`, then a kill after 500 ms). If the app dies without running that, Stockfish reads the end of its input as `quit` (`uci.cpp`), on every system. So Windows (Task Manager) and macOS (Force Quit) are covered the same way, by reasoning; not tried there.
- **Smoothness:** tested by hand in the app.
- **Left:** the screenshots of the picker and a game in Day and Night, on release day.

---

# v1.4: Learn

*Replanned 2026-12-16 (Amine):* Learn has three parts, built in this order: the **Path**, **YouTube mode** and **Books**. Books moved here from v2. A Learn item joins the nav (Train). **Design first:** the Learn canvas (Path, lesson, YouTube split screen and player, the embed fallback, Book split screen with the page turn) is approved before any feature code.

## M13: The Path
- A complete beginner tutorial, in order: the board; how each piece moves; check and mate; castling, en passant and promotion; stalemate and draws; basic mates; tactics (forks, pins, skewers, discovered attacks); opening principles; simple endgames.
- Each lesson is a few short steps (a line of text and the board showing it), then **practice puzzles on the board**: positions written for the lesson, and for the tactics chapters puzzles of that theme from the bundled set. Solving reuses the puzzle player (hint, retry, show the solution).
- **Progress and resume:** each finished step and solved puzzle is kept; the Path opens on "Continue" at the exact step left. Nothing is locked: the order is advised, any lesson can be opened.
- Lessons ship with the app (they work offline, like the puzzle starter pack); every lesson's positions and solutions are checked by chess.js in a test.
- **Progress is local only** (decided 2026-12-16): SQLite on this computer (`learn_progress`), no `learn` service and no sync in v1.4; sync comes in v2 with the production backend (ADR-01: a service with no job yet does not exist yet; ADR-22 amended).
- **Every practice puzzle is checked with the bundled Stockfish** (`apps/desktop/scripts/learn-check.mjs`): the line's moves are the best, and every other last move that wins as well is accepted (`accepted.json`), so a beginner is never marked wrong for a good move.
**Accept:** every chapter above with its lessons and practice; every lesson position and solution legal and checked by chess.js; quitting mid-lesson and starting the app again resumes at the same step; screenshots in Day and Night next to the Learn canvas.

*Built 2026-12-17 (local commits on `feat/v1.4-learn`):*
- **The Path:** nine chapters, 35 lessons, 87 practice puzzles, written for the app; the tactics chapter also uses puzzles of the bundled Lichess set. Learn sits in the nav under Train, marked New.
- **Lessons:** steps (a figure with arrows and marked squares, a few lines, a key idea; the arrow keys turn them), then practice on the board with hint, retry, show the solution and skip, then a done card with the marks and the next lesson.
- **Progress:** each step and puzzle mark saved in `learn_progress` (migration 0010) as it changes; the Path's Continue opens the newest lesson left at its step.
- **Checks:** every position and line legal by chess.js (`course.test.ts`); every puzzle checked by Stockfish at depth 20, with the accepted moves in `accepted.json`, which the test holds to the lessons. The chess reviewer's findings are fixed.
- **Screenshots:** Day and Night of the Path, a lesson, Videos and Books in `design/screenshots/v1.4-learn/` (gitignored, 2026-12-17).

## M14: YouTube mode and Books
**YouTube mode**
- **Spike first** (Error 153: YouTube refuses an embed that does not say which site it is on, and the app's page is `tauri://localhost` on Linux and macOS, `http://tauri.localhost` on Windows): make an embed play in all three webviews, record the approach as an ADR. *Decided 2026-12-16:* the app serves a small player page from a local address on the player's own machine, so the official embed sees a normal origin; the official embed stays (live streams included), and no stream is ever downloaded or extracted.
- Split screen: a chess video or live stream on one side, an interactive board on the other. A custom player in the app's colours and type built around the official embed (YouTube's IFrame Player API): our controls sit under the video, never over it; YouTube's branding and ads are left alone.
- **Fallback** for a video that refuses to embed (error 153, or 101/150 when the owner turns embedding off): a clear notice, Open on YouTube in the system browser, and the board and saved moments still work beside it.
- Saved on this computer: each video's time and board position, and moments (a time, a position, a note) that jump the board.
**Books**
- The player opens their own PDF with the system's file picker; the app never ships or hosts a book. The file is read by the Rust core (no file access in the web layer) and rendered with pdf.js.
- Split screen: the book on one side, an interactive board on the other. Pages turn with a page-curl so it reads like a real book; the curl's shading gradient is approved as an exception to the no-gradients rule (2026-12-16).
- Saved on this computer: each book's page and the board position on each page.
**Accept:** a public video and a live stream play in the app on Windows, macOS and Linux (or the ADR says which cannot and the fallback shows); a refused video shows the fallback; video time, page and board come back after a restart; the page turn keeps the screen's frame rate on a 300-page PDF; screenshots in Day and Night.

*YouTube mode built 2026-12-17 (local commits on `feat/v1.4-learn`, ADR-23):*
- **Player page:** served by the Rust core on `127.0.0.1`; the webview's CSP gains `frame-src http://127.0.0.1:*`. Controls under the video: play, ±10 s, the place with the moments marked, speed, mute and volume, Live and Go to live, Save moment (M).
- **Board and moments:** a board of one's own (Paste FEN, Flip, back and forward, Open this position in Analysis); moments keep a time, a note and the board, and the board follows them as the video reaches them. The video can pause when a piece moves. Your videos lists the videos opened, to reopen or remove.
- **Fallback:** errors 2, 5, 100, 101, 150 and 153, a page that never answers (20 s) and a player page that cannot start each show their reason, Open on YouTube (the Rust core opens only a YouTube watch address) and a place kept by hand.
- **Kept on this computer:** the place, the board and the moments (`learn_videos`, migration 0011). A live stream reopens at live. A video opened at its place reports 0 until it plays; that 0 is ignored (it used to overwrite the place).
- **Checked on Linux:** a video and a live stream play through the player page in WebKitGTK 2.54 from a `tauri://localhost` page, and in Chromium. Two embeds a channel refuses gave error 150 there, which shows the fallback.
- **YouTube's control bar hidden (ADR-23 amended):** the app's controls are the only ones, with a full screen that takes the video and the controls together; captions show when a video has them.
- **Kept while away:** the video page stays mounted, hidden and paused, while another page shows, so coming back finds the same frame at the same second (a video removed from the list is let go).
- **Not done:** a captions switch (the IFrame API has no supported one), the Set up board (Paste FEN and Analysis cover it).
- **To check on Windows and macOS:** WebView2 (`http://tauri.localhost`) and WKWebView framing `http://127.0.0.1` (mixed content, the local network permission on macOS); the AppImage's bundled WebKitGTK and its GStreamer plugins playing YouTube's codecs; the system firewall prompting for the loopback listener on Windows.

*Books built 2026-12-17 (local commits on `feat/v1.4-learn`):*
- **Opening a book:** Open a PDF… (the system's file picker, `tauri-plugin-dialog`, called from Rust only) or a PDF dropped on the window. The Rust core checks the file (exists, starts `%PDF-`, at most 500 MB), keeps its path in `learn_books` (migration 0012) and gives the web layer an id; a drop reaches the page as an event with no path. A placeholder title ("untitled", "Microsoft Word - …") gives way to the file's name.
- **Reader:** pdf.js (`pdfjs-dist`, its fonts, maps and wasm decoders bundled under `/pdfjs/`, the CSP gains `'wasm-unsafe-eval'`) draws the pages at the screen's density, sixteen kept drawn. A printed spread with page 1 alone, or one page; zoom 50–200 %; go to page; Page Up/Down and the arrows turn. The turn folds the leaf at the spine in the page's plane (620 ms, the approved curl shading; a 3D turn drew black triangles in WebKitGTK and swung a single page out of the book), both pages drawn before it starts; reduced motion turns at once. A book opens on its saved board set down, not played out. While it opens, its frame shows the title, a running line and the step (reading the file, its pages, drawing the page left at); the first pages are drawn before they show, then fade in together.
- **Layout (design canvas, Book · open):** the book on the left in a ruled frame, plain pages (no turned-up corner); the controls as wide as the spread; the board in a column of its own on the right (400 px, the divider moves it from 320 to 640), the book first when stacked. The board's header picks the page it goes with and links to Analysis beside Paste FEN and Flip; Save to page and Clear share one row; the positions list follows. A position is saved to a page with a note; opening or turning to that page brings it back. Below 480 px for the book, one page.
- **Kept on this computer:** the page left at and the boards saved with pages. The book stays open when the page is left, as it was (its board, one or two pages, zoom, and the board's width): the nav and Learn's tabs come back to the lesson, video or book left open (every section but Puzzles keeps its last page; a section's own item keeps it too).
- **Checked on Linux (Chromium through Vite, the Rust core stubbed):** a 300-page PDF turned ten times without a frame over 16 ms (median 7 ms); 800×1100 to 3440×1440 with no sideways scrolling; Day and Night. The file picker and the drop ran through tests and the Rust code only, not by hand in the app.
- **To check on Windows and macOS:** the file picker and drag-and-drop (macOS's sandboxed paths and file access after a restart); pdf.js's worker and wasm under `tauri://localhost` and `http://tauri.localhost`; the turn's frame rate in WebView2 and WKWebView.

*Finished 2026-12-17, with two additions outside Learn (local commits; released with v1.3 and v1.4 once friends end the v1.2.2 test):*
- **Full screen:** Settings → Open in full screen (off by default) fills the screen now and at every start (set by the Rust core before the window shows, after the check that it fits the screen). F11 on every page switches the window from its own state and leaves that choice alone. Checked on Linux (Hyprland); Windows (taskbar) and macOS (its own Space) to check.
- **Code review of v1.4 (fixed):** a section's own page lost its mark after one of its other pages was open; Profile, tenth in the nav, had no shortcut (Ctrl+0 now); a book left while it opened lost its page count; pages of another shape than page 1 were stretched (now letterboxed); a link with a time did nothing for the video already open; a stream live for over a week could not be saved; a PDF whose header follows a few stray bytes, or whose name is not UTF-8 (now refused with a reason), could not be opened; pdf.js's legacy build, for older macOS webviews.
- **Settings kept across restarts:** the Rust core stored only the settings it listed, and eleven had been added since without it (the nav rail, Page size, piece speed, the highlight, mark and arrow colours, arrow style, engine load, live accuracy, ∞ depth, the Library's own names, the reviewed games), so each came back to its default at every start, released versions included. All are listed now, and a test fails when a saved key is missing there.
- **Accepted on Linux;** Windows and macOS problems go to a point release.

---

# v1.5: AI coach, the mascot

*Moved ahead of kids mode on 2026-12-18 (it was v1.6). The plan is the Google Doc "AI Coach: Simple Mascot Plan (v1.5)" (2026-12-14). The full AI coach is for later versions (below). Design first: the mascot's Claude Design canvas is approved before any code.* **Design canvas:** claude.ai artifact "Royale Gambit v1.5: the coach's mascot" (https://claude.ai/artifact/Xz9PeXtBhcvx2K2n9Q1zZv, 2026-12-18): the six piece mascots, the registration step, Game Review in Day, Night and offline, naming on Review, Settings, and where each part runs; waiting on Amine's review.

## M17: the mascot on Game Review
A friendly mascot, a mentor and never an opponent, comments in short speech bubbles on the key moments of a reviewed game: it praises good moves, warns about mistakes and points to the better idea. **Every piece is a mascot** (King, Queen, Rook, Bishop, Knight, Pawn), each a cute cartoon animal wearing its piece so it still reads on a chess page (King a lion in a crown, Queen a cat in a tiara, Rook a bear in a battlement hat, Bishop an elephant in a mitre, Knight a pony, Pawn a mouse with a pawn's knob), drawn in the paper's ink with one fill colour; four moods, each a face and a pose (calm, pleased, worried, talking). The player picks one and names it.

**Facts first:** Stockfish gives every fact; the mascot only puts them in words. No language model, no API key, no cost.

**Server: a Python module inside `review` (FastAPI).** Not a separate `coach` service.
- It reads the grades `review` already makes for every move: the class (Brilliant to Blunder, Miss, Book, Forced), the eval and win% before and after, the best move, the phase and the key moments. Stockfish stays in the Go `analysis` service, which `review` calls.
- For each key moment it picks a template sentence for that class, with blanks for the move, the better move and the mascot's name. Each class has at least three variations, picked so the same sentence does not come twice in a row.
- All sentences live in one strings file in `review`, the starting point for other languages later.
- The sentences reach the app with the review, through the gateway, as reviews do today: a change to `contracts/openapi/review.yaml` first.

**App: the mascot only.**
- The mascot on the Review page, with an idle and a talk animation and a speech bubble on each key moment (blunders, mistakes, misses, great and brilliant moves). The bubble replaces or sits beside the page's one-line verdict, never repeating it.
- **Picking and naming:** a new step in Federation registration (step 2 of 3, after the card), which every first run passes through, signed in or not. A player who skips it, or whose card is older than v1.5, is asked in the mascot's bubble on Game Review the first time it would speak (Not now: the Rook's bear, called Coach). The Coach page changes them later.
- **Where they are kept:** on this computer, with the app's other settings; the name is sent with each review request, so the sentences can use it. They do not go to the account in v1.5; they follow it once settings sync (the rest of M7) lands.
- **The Coach page** (Settings › Coach, its own page so the main Settings page stays as it is): piece, name, colour (the board themes' square colours, the paper by default), an accessory (glasses, monocle, bow tie, scarf, headphones) and when it speaks (every key moment, only blunders and great moves, only the player's own moves), with a live preview. When it speaks is a filter in the app: `review` sends a sentence for every key moment either way.
- **On and off:** a switch on the main Settings page, beside the link to the Coach page, and a quick hide on the mascot itself, both kept across restarts (local settings, the Rust core's list of kept keys).
- **Offline review** (the local-engine fallback): the mascot stays hidden, with no error.

| Part | Runs |
| --- | --- |
| Grades, best move, key moments | server: `analysis` (Stockfish) and `review`, as today |
| Picking the sentences, the strings file | server: a module in `review` (Python) |
| Mascot, animation, speech bubbles | app |
| The six mascots, the registration step, picking and naming | app |
| The Coach page: piece, name, colour, accessory, when it speaks | app |
| Everything chosen for the coach | app (kept on this computer; only the name sent with the review) |
| On/off switch, quick hide | app (local settings) |
| Hidden on offline review | app |

**Not in v1.5:** no coach on Puzzles (too costly), no coach as an opponent.
**Open:** whether short reactions on the Analysis page fit v1.5 (Analysis runs on the local engine, so each move would call the server; likely the next version); what the mascot does in kids mode (v1.6 makes no network calls; it would need the sentences in the app).
**Accept:** the mascot appears on Game Review and comments on every key moment; it can be switched off and stays off after a restart; on an offline review it stays hidden with no error; every move class has at least three sentences; the comments do not slow the review.
**After v1.5 is built:** a `make reset-user-data` target that deletes this computer's app data (the SQLite file with settings, the card, local games and progress, the webview's storage, and the refresh token in the OS keychain), so a fresh sign-in can be tried. It deletes nothing on a server; the test server's account rows are removed only on request.

*Built 2026-12-18 (local commits on `feat/v1.5-coach`):* the coach module in `review` (`GET /v1/reviews/{id}/coach`, sentences in `coach.json`, at least three per class), the six mascots, the bubble on Game Review, the registration step (2 of 3), Settings › Coach, the switch and quick hide kept across restarts, hidden on an offline review, and `make reset-user-data`.

*v1.5 fixes (2026-12-18, the same branch; v1.5 stays the release for a long while):*
- **Mascots (app):** redrawn as soft, rounded 3D animals in their own colours, like the avatars of assistant apps, and smaller (64 px on Game Review). The colour choice dresses the hat and the jumper (Natural by default). Night prints the same colours a touch dimmer; the paper plate is gone (ADR-10 amended, `DESIGN.md`).
- **Delete account (server and app):** `DELETE /v1/account` in `auth-profile` deletes the user, identities with the Lichess token, sign-in codes, refresh tokens and profile, then publishes `user.deleted`; `review` (reviews), `games` (games, imports, databases, explorer index and views; a running import stops saving) and `puzzles` (rating, attempts, runs) delete theirs when it arrives. A token issued before the delete can no longer write. In the app, Settings › Accounts & sync has Delete account (signed in only) with a confirm step: the server first, then this computer's tables and the webview's storage, then the first run again. A new sign-in, Lichess included, makes a new empty account. `make reset-user-data` is unchanged (this computer only).
- **Puzzles (server, with the app showing it):** rated puzzles aim at the player's rating plus a climb kept for each player: a new player starts 300 below (about 1200), each first-try solve takes it 50 points up, to +1000 above the rating (a 2000 player reaches about 3000), and a miss, a hint or the solution takes it 100 points back, never under the start. A ladder level's puzzles rise 20 points with each solve in its band. Storm and Rush start 400 below the rating, never under 1000, and rise 35 points a puzzle. The Puzzles page shows the climb. Offline practice climbs the same way in the starter pack from about 1000: a first-try solve brings a puzzle at least 50 points harder, a miss, a hint or the solution one about 100 points easier. The service's puzzles come from Lichess's puzzle database, already checked there, so none is excluded. The starter pack was checked with the bundled Stockfish (`apps/desktop/scripts/puzzle-check.mjs`: the solution must be the best move and the only good one); one puzzle with two equal answers left it (179 now).

**Later versions (the full AI coach):** Explain more (a language model explains a position, grounded in Stockfish's lines, every claim citing a game and a move, a cost cap per user); voice; a live trainer in Play; memory of past games and recurring mistakes; a weekly training plan linking Puzzles, Learn and the champion bots; coaching styles (Friendly, Analytical, Strict, Motivational); Ask the coach on Analysis; a Coach page and a Coach's column on Home (`home-coach-column.png`); the sentences in more languages. Whether that coach lives in `review`, a `coach` service or partly in the app is decided then.

---

# v1.6: Kids mode (the last v1 release)

*Moved from v1.5 on 2026-12-18; nothing in its design changes.* **Design canvas:** claude.ai artifact "Royale Gambit v1.5: Kids mode directions" (https://claude.ai/artifact/GkZ6e8d54WjP3HVws8do6i, Claude Design, 2026-12-17; its title keeps the old version number, left as is): three directions (A Sunday funnies, B Colour comic, C Animated edition) over start, home, play, puzzles, lessons, the card game, boards and piece sets, and the switch between the two worlds. Kept exactly as it is for v1.6, waiting on Amine's pick; no kids code before that.

## M15: Kids mode
- A theme and animation layer over the same components (profile flag): larger controls, softer palette tokens, short playful animations, simple language, always-on hints. Kids puzzles with guided hints in `puzzles`. Stamps on the player card, no timers.
- `docs/PRIVACY.md` written first: no child data leaves the device until it covers the target countries; kids mode makes no network calls except fetching public puzzle content.
**Accept:** every v1.0 screen renders in kids mode without layout breakage; parent confirmation to switch modes; an automated test proves no personal data is sent in kids mode.

---

# v2.0: Production

*Planned for v2 (Amine, 2026-12-09), in no milestone yet:* **engines of the player's choice.** Settings → Engines lists the bundled Stockfish 19 (always there, the default and the fallback) and any UCI engine the player adds with the system's file picker. The Rust core runs it, needs `uciok` within about 5 s, and keeps its name and options in a local table (never synced; the web layer names an engine by id, never by path). Only the options an engine announces are set (no MultiPV: one line; no UCI_Chess960: 960 games go to Stockfish). The same work shows what the computer has (cores, the load's threads and hash), defaults Load to Light on two cores or fewer, and shows the engine's speed. **Grading always uses the bundled Stockfish** (Amine, 2026-12-09): live accuracy and offline review are fitted on its scores, so a chosen engine gives analysis lines only.

*To fix for v2 (found testing the v1.0.1 AppImage on Linux, 2026-12-11; the colour item moved to v1.2):*
1. *(Fixed in v1.2.1: the HTML part arrives, in the inbox.)* **The sign-in code arrives as a plain email,** not the newspaper page (`services/auth-profile/src/main/resources/mail/sign-in-code.html`). The mail is multipart (text and HTML); find out whether the HTML part reaches Gmail (raw message, "Show original") or the test server runs an older image. The mail host name fix (PR #39) needs `auth-profile` recreated on the test server.

## M16: Deploy and operate
- Pick the deployment target (EC2 or a simpler platform) in an ADR. Images to a registry; staging and production; secrets management; TLS; managed Postgres with backups and a tested restore; observability (traces, metrics, dashboards, alerts); auto-update channel for the desktop app; opt-in crash reporting; rollback documented.
**Accept:** a push to main deploys to staging; production deploy needs approval; a rollback and a database restore each tested once; alerts fire on a forced failure.

*Replanned 2026-12-15:* the rest of M11 (Chess.com sign-in) and of M12 (the champions' games) moves to v2.0. The champions' games are not urgent: the Library already searches players and imports their games.

## M11: Lichess and Chess.com sign-in
- `auth-profile` OAuth module: Lichess PKCE (system browser, loopback redirect on a random port, unregistered public client), Chess.com OAuth once the application is approved. Linking attaches to the existing account; one account can link several identities; unlink works. Spike Lichess first (prompt 14).
**Accept:** sign in, link, unlink, expired-token handling; tokens never in logs or the web layer; the app still works as guest.
*Pulled forward (2026-11-25, Amine's decision):* the server half of Lichess sign-in (start, complete, link, unlink) was built with `auth-profile` in P2. Left for M11: the desktop loopback flow, Chess.com, and revoking the Lichess token on unlink.

## M12: Opening explorer
- `games` explorer stats (Lichess database + user games, key = EPD, Redis cache). Explorer panel with three sections: engine best move, top 3 lines (local engine), most played moves (printed opening table with White/draw/Black bars); click a move to play it.
**Accept:** panel works at the start and a mid-game position; p95 under 300 ms on a load test; offline shows cached data with a clear label; never blocks the board or engine.


*Pulled forward (2026-11-28), with M8 and M9:* the explorer on lichess's opening explorer through `games` (ADR-19): masters for anyone, lichess's database with the player's own Lichess token from `auth-profile`'s internal route (the desktop Lichess sign-in, built earlier, offered from the panel). Explorer tab per `explorer-panel.png`, Redis cache by position, offline copy labelled. Added the same day: **My games**, the player's own games as a third database (the first 30 moves of each indexed by position when saved, older games backfilled), and **Popular this week** in the Library (the top games players opened most from the Explorer). Explorer rows on one line with each move's share and an All row; the move pointed at is drawn on the board (2026-11-30). Left: the champions' famous games, waiting on a source Amine chooses (Hugging Face has no CC0 named master games: `Lichess/tournament-chess-games` is CC BY-SA and recent only).

---

# v3.0: Mobile

*Not before some months (Amine, 2026-12-11): mobile waits until the desktop versions are done.*

## M18: Mobile
- Tauri 2 mobile targets (iOS, Android) from the same codebase; responsive board-first layouts, touch, safe areas. Local Stockfish only if it performs; otherwise the `analysis` service is the engine on mobile (this is why that service exists).
**Accept:** play, puzzles, review and library work on a real phone; board interaction at 60 fps.
