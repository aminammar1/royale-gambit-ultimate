# Engine: Stockfish, UCI and review math

Read this when working on the Rust engine manager, the `analysis` or `review` services, the champion bots (in the app, ADR-22), or the Analysis and Review pages.

## Process lifecycle
Same protocol in two places: the **Rust sidecar** in the desktop app (steps below, `apps/desktop/src-tauri/src/engine/`) and the **Go `analysis` service**, which runs a pool of these processes (one search per process at a time, a worker takes a job from the queue, restart a dead process, reap children on shutdown). Both launch `stockfish` as a plain child process.

### Rust sidecar steps
1. The binary is bundled through `bundle.externalBin` (`binaries/stockfish`, files named `stockfish-<target-triple>[.exe]`, fetched by `pnpm engine:fetch`). Tauri puts it next to the app's executable, in `tauri dev` as in an installed build; the Rust core starts it from there with `tokio::process` (`kill_on_drop`, no console window on Windows). No shell plugin: the web layer gets no process capability, only the `engine_analyse` and `engine_stop` commands, which refuse anything but a FEN, UCI moves and a depth from 1 to 99.
2. Send `uci` → wait for `uciok`. Send the load's options: **Full** (default) `Threads` = cores − 1 (min 1) and `Hash` 256; **Light** `Threads` 1 and `Hash` 64 (the player picks it beside the depth on the Analysis page). Then `setoption name MultiPV value <n>` (3 for the Analysis page, the review's 2 when grading), `setoption name UCI_ShowWDL value true`, `setoption name UCI_Chess960 value <true|false>`, and `isready` → wait for `readyok`. A later search with another load, line count or variant sets only what changed, then `isready` again.
3. Per request: `position fen <FEN> [moves <uci...>]` then `go depth N` or `go infinite` (the Analysis page's ∞). The desktop sends no `ucinewgame`: stepping through a game keeps the hash useful.
4. To change the position while searching: send `stop`, **wait for `bestmove`** (discard it), then send the new `position`/`go`. Never interleave two searches.
5. On app exit (`RunEvent::Exit`): `quit`, wait about 500 ms, then kill. If the process dies during a search, start it again once and repeat the search, then send the search an `error` event. When no engine runs (not installed, will not start), the Analysis page asks the `analysis` service instead for the rest of the session (ADR-05).
6. Up to four processes run side by side, each with its own queue (the commands take the `slot`): `analysis` for the Analysis page, `grading` for live accuracy, `review` for the Review page when the review server cannot be reached, and `bot` for the champion bots. A search on one never stops another: a new search on a slot stops that slot's running one, which would leave its caller with shallow lines. A process starts with its slot's first search.

### Live accuracy (Analysis page)
The Analysis page grades the game as moves are played or arrive (ADR-08, amended 2026-12-09). Each position, the start included, is searched once on the `grading` engine at the calibration's depth and lines (`calibration.json`: depth 18, MultiPV 2) with the Light load, or on `analysis` through the gateway when no local engine runs. Searched positions are kept for the session by start and moves, so a new move searches only its own position. `apps/desktop/src/chess/grading.ts` grades the moves whose positions are both known with the review's math below and the fitted constants: classes on the score sheet and the board, both accuracies, the game rating when the PGN gives the opponent's rating, and the eval graph. It is a copy of `services/review`'s `grading.py` held to the same golden cases; a change to the math changes both and the cases together. Standard chess only, as the review.

### Review on this computer (Review page, offline)
When the review server cannot be reached (no connection, a timeout, or the gateway answering 502 to 504), the Review page reviews the game on this computer (`apps/desktop/src/features/review/localReview.ts`, from `reviewStore.ts`). It searches each position on the `review` slot with the same settings as live accuracy, grades with `grading.ts` and the same constants, and builds the same `Review` shape the service sends (`contracts/openapi/review.yaml`), accuracies rounded to one decimal as the service rounds them, opening from the first 40 moves, draw by claim only at the end of a drawn game. Positions already searched for live accuracy are reused, in both directions. Such a review is not saved: no Library card or Profile statistic reads it, and "Try the server again" asks the server. A refusal from the server (4xx) is shown as it is; only an unreachable server falls back.

### How the local and server reviews compare
Both are the same method: Stockfish 19, depth 18, MultiPV 2, one thread, 64 MB of hash, and the same math held to the same golden cases (`contracts/fixtures/review/cases.json`; `localReview.test.ts` runs every case through the local runner). Neither is deeper. What differs is the search history. At a fixed depth Stockfish's answer depends a little on what its hash table already holds. The desktop searches a game's positions in order on one process. The service spreads them over a pool of processes, and its cache answers positions it has seen in other games. Measured on 2026-12-14 with the bundled engine against the server, on two games:

| Game | Server accuracy (W / B) | Local accuracy (W / B) | Same class | Game ratings |
|---|---|---|---|---|
| A blitz game, 72 half-moves | 72.4 / 82.4 | 72.7 / 82.1 | 65 of 72 | the same |
| The Opera game, 33 half-moves | 96.1 / 74.9 | 96.2 / 73.6 | 28 of 33 | none (no ratings) |

Accuracies land within about 1.5 points, and most class changes are between neighbours (Best and Excellent). A few moves whose evaluation sits on a band's edge can change more. The server's review is the record: it is saved, it is what the Library and Profile read, and the calibration was fitted on its searches. To make the two identical, both sides would clear the hash before each position (`ucinewgame`) and the calibration would be fitted again on those searches; not planned.

## Parsing `info` lines
Example: `info depth 22 seldepth 30 multipv 2 score cp -35 wdl 310 520 170 nodes 1234567 nps 1500000 pv e7e5 g1f3 b8c6`
- Tokens come in key/value pairs, except `pv`, which consumes the rest of the line. `score` is followed by `cp N` or `mate N`, optionally followed by `lowerbound`/`upperbound` (skip bound lines for display).
- Ignore `info string ...` and info lines without `pv`.
- **Perspective:** UCI scores are from the **side to move**. Normalize to White: if black to move, `cp = -cp`, `mate = -mate`, and reverse the `wdl` order.
- Mate: `mate 3` means the side to move mates in 3. Display as `#3` / `#−3` from White's view.
- Throttle: emit at most about 10 events/s per multipv line; always emit the final line at each new depth.

## Converting PV to SAN
PV moves are UCI (`e2e4`, `e7e8q`). Convert to SAN in the client by replaying them on a chess.js copy of the position, and in Python services with python-chess. Never in Rust or Go.

## Win probability (Lichess-style)
`win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`, with cp from the **mover's** perspective, clamped to ±1000. Mate counts as cp ±1000 (or win% 100/0).

## Review (the `review` service, M5)
Each position of the game is searched at **depth 18, MultiPV 2** through `analysis` (scores come back from White's view; the review turns them to the mover's). Amine's choices (2026-12-07): Chess.com's classes and bands, an accuracy fitted to Chess.com's own numbers, and a review that fills in move by move while the engine works.

For a move, on the **mover's** win% scale (0 to 100):
- `wp_before`: the top line of the position before the move. `wp_second`: its second line (none when there is one legal move).
- `wp_after`: the top line of the position after the move. A mate score counts as ±1000 cp (as lila); a checkmated position as −1000 cp for the side to move, a stalemate or other draw by rule as 0, whatever the engine says (it does not see a repetition at the root). Threefold repetition and the fifty-move rule end a game only when claimed, so they count at the last position of a game drawn (`1/2-1/2`), never earlier.
- `loss = max(0, wp_before − wp_after)`.

### Classes, decided in this order
1. **Forced**: the only legal move.
2. **Book**: the position after the move is in the openings table (lichess chess-openings, `contracts/fixtures/openings/`), every earlier move was Book too, and it loses less than 10 (a trap in the table still counts against the player who falls into it).
3. **Best**: the engine's first move, or `loss = 0`.
4. Otherwise by `loss` (Chess.com's Classification V2 bands; their expected points times 100): ≤ 2 **Excellent**, ≤ 5 **Good**, < 10 **Inaccuracy**, < 20 **Mistake**, ≥ 20 **Blunder**.
5. **Mates** (as lila's `MateAdvice`, taking the worse of this and the band): a mate for the mover lost (none after, or one against) is at least an Inaccuracy if the mover is still at +10.00 or more, a Mistake from +7.00, otherwise a Blunder; a mate against the mover created from a score is at least an Inaccuracy if the mover was at −10.00 or less, a Mistake from −7.00, otherwise a Blunder.
6. **Miss**: the opponent's previous move was a Mistake or Blunder (or a Miss) and this move loses ≥ 10 of it back. A Blunder stays a Blunder when it leaves the mover below 50.
7. **Great** (raises a Best or Excellent move): the only good move: `wp_before − wp_second ≥ 10` and `wp_second ≤ 50` (any other move leaves the mover worse), `wp_after ≥ 30`, and it is not a recapture on the square the opponent just took on.
8. **Brilliant** (raises a Best or Excellent move, before Great): a sacrifice, `wp_after ≥ 50` and `wp_second < 90` (the mover was not winning anyway). Never a king move, castling or a promotion; a pawn move only when it leaves a piece to be taken, never as an accepted sacrifice (decided 2026-12-15). A sacrifice is either of (amended 2026-12-08, Amine: a sacrifice the opponent should decline was never found):
   - **accepted:** the engine's reply takes the moved piece at once, and over the move and the first 4 moves of the engine's line the mover's material balance (own minus the opponent's, P 1, N 3, B 3, R 5, Q 9) falls at least 2 below where it stood and is still that low at the end;
   - **left to be taken:** the move is the engine's own (Best), `wp_before < 80` and `wp_after ≥ 55`, and after it a piece of the mover's (not a pawn) that did not hang before (the moved piece always counts) can be taken by a cheaper piece or for nothing, worth at least 2 more than what the move took.

   On 64 of a 1500 player's rapid and blitz games this gives 5 Brilliant moves (Rxh5 gxh5 Bxh7+, Nxf7 Rxf7, a knight left to the king on h3…); without the guards it gave 21, half of them king moves, promotions and dead-drawn endgames.

Lichess, for comparison, flags only ?! ? ?? at 5, 10 and 15 points (0.1, 0.2, 0.3 on its −1..1 scale, `Advice.scala`).

### Accuracy (`method` in every result)
- **Per move:** 100 when `wp_after ≥ wp_before`, otherwise `a · e^(−b · loss) + c`, kept to 0..100 (with the top line before the move, not the played move, as the reference).
- **Per side:** `w · weighted + (1 − w) · harmonic` over that side's moves, as lila's `gameAccuracy` (`AccuracyPercent.scala`, `Maths.scala` in scalalib): the win% of every position from White's view, the start included, in windows of `clamp((positions − 1) / 10, 2, 8)` (integer division); the first `window − 2` windows are the first window again, then the sliding windows, so there is one per move; a window's weight is the population standard deviation of its win% kept to 0.5..12; `weighted = Σ acc·weight / Σ weight`; `harmonic = n / Σ 1 / max(1, acc)`.
- Lichess's constants are `a = 103.1668100711649`, `b = 0.04354415386753951`, `c = −2.166924740191411` (its −3.1669 plus the +1 "uncertainty bonus"), `w = 0.5`: `method: "default-v1"`.
- Chess.com's CAPS2 is not published, but its public API gives the accuracy of archived games. `services/review/scripts/calibrate.py` reviews such games and fits `a`, `b`, `c`, `w` to them; the result, with the number of games and the held-out error, is `contracts/fixtures/review/calibration.json`, which the service reads (`method: "fit-v3"`, which also names the game rating and phases below). Shown with one decimal, as Chess.com does. *Fitted 2026-12-08* (`fit-v2`) on 828 rapid, blitz and daily games of 18 players rated 173 to 3483, from casual players to the world's best, each rating band weighing the same: `a = 89.84`, `b = 0.0899`, `c = 16.60`, `w = 0.21`. Measured on each player in turn left out of the fit, the error is 4.57 points per player per game (6.15 with Lichess's constants), from about 8 under 1200 to under 3 at 2800 and up. *Refitted 2026-12-11 as `fit-v3`:* $b$ and $c$ follow the mover's rating, $b \cdot \max(0.2, 1 + s_b (R-1500)/1000)$ and $c \cdot \max(0, 1 + s_c (R-1500)/1000)$, the 1500 curve when no rating is known: `a = 87.39`, `b = 0.1031`, `c = 19.33`, `w = 0.19`, `s_b = 0.179`, `s_c = 0.332`, error 4.20 with each player held out. How the constants were found, the first attempt and the error by band: `docs/review/game-review-method.md` section 8; how to test and measure a change: section 9.

### Game rating
How strongly a side played, as a rating. Accuracy alone says little of strength: on the calibration games it barely follows the players' ratings (correlation 0.14), because a stronger opponent makes the game harder, so a 1500 and a 2900 score alike against their own peers. The game rating therefore starts from the opponent's rating (from the PGN's `WhiteElo` and `BlackElo`) and moves it by the gap between the two accuracies: `rating = r0 + r1 · opponent's rating + r2 · (accuracy − opponent's accuracy)`, rounded to 50 and kept to 100..3200. `r0`, `r1`, `r2` are fitted on the calibration games (each side's rating at the time); `calibration.json` records them and the held-out error. With no rating for the opponent there is none, and the page says why. *Fitted 2026-12-08* (`fit-v2`) on the same games: `r0 = 71.8`, `r1 = 0.959`, `r2 = 8.54`, 153 rating points off for a player left out of the fit (86 to 187 by band); `r1` fixed at 1 did no better, and a cap of 3500 did worse. *Refitted 2026-12-11 with the accuracy (`fit-v3`, in use):* `r0 = 67.7`, `r1 = 0.961`, `r2 = 9.94`, 157 rating points off for a player left out of the fit (89 to 202 by band).

### Phases
Each move is in the opening, the middlegame or the endgame, by the board before it: the endgame once at most 6 queens, rooks, bishops and knights are left (both sides together, as Lichess's divider counts them); the opening for the first 10 moves while more than 10 are left; the middlegame between. A side's accuracy in a phase is the mean of its moves' accuracies there. The game's opening is the deepest position of the openings table it reaches in its first 40 moves.

### Method and older reviews
`method` names how a review's numbers were computed (`fit-v3`: the fitted accuracy with the curve following the mover's rating, the game rating above, the phases). The engine lines of every position are kept, so a finished review computed by an older method is computed again the first time it is read, and all of a player's reviews agree.

### A player's reviews summed up
`GET /v1/reviews/stats` (the Profile) takes the player's names and sums up their finished reviews: the mean accuracy and game rating, by colour, by speed (from the PGN's `TimeControl`, as Lichess reads it) and by phase, the moves of each class, the openings with their accuracy and score, and the newest games one by one.

### Key moments
Every Brilliant, Great, Miss, Mistake and Blunder, in game order, with the best move (SAN), its score and the eval before and after. No written commentary here: from v1.5 the coach module in `review` adds a template sentence per key moment for the mascot (M17, ROADMAP v1.5); longer explanations by a language model come later.

## Champion bots (the `bot` slot, v1.3)
The bots play on the app's own Stockfish, offline (ADR-05 amended). A request on any slot may carry a strength; the manager validates it like every other field and sends only the options that differ from what the process already has, so a slot goes back to full strength on its next plain search.
- **1320 and above:** `UCI_LimitStrength true`, `UCI_Elo <elo>` (1320 to 3190, Stockfish 19's range), `go movetime <ms>`.
- **Below 1320:** `UCI_LimitStrength false`, `Skill Level 0`, `go nodes <n>`: a node limit weakens it further, and a share of the moves is played at random in the app (kid Carlsen 400 nodes and 12%, kid Gukesh 3000 nodes and none), fitted by matches (`docs/bots/champions.md`).
- **One line**, light load; the move is the `bestmove`, promotion as its fifth letter.
- **Openings:** each champion's own lines (SAN, `features/bots/roster.ts`) for his first moves from the standard start, then the engine.
- **Pace:** a book move after 0.5 to 1.2 s; an engine move gets a fortieth of the clock left (0.4 to 3 s), or 1.2 to 2.5 s untimed.
- **Draw offers:** a full-strength search to depth 14 on the same slot; he accepts when his own score (from White's view, turned to his side) is 20 centipawns or worse.

## Tests to keep
Golden review files live in `contracts/fixtures/review/` and are the source of truth for `review`. Parsing fixtures for cp, mate, bounds, multipv, wdl and a missing pv; perspective flips for white and black to move; win%/accuracy fixtures; queue test (stop → bestmove → new search); integration test with the real binary from the start position.
