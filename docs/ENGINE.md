# Engine: Stockfish, UCI and review math

Read this when working on the Rust engine manager, the `analysis`, `review` or `bots` services, or the Analysis and Review pages.

## Process lifecycle
Same protocol in two places: the **Rust sidecar** in the desktop app (steps below) and the **Go `analysis` service**, which runs a pool of these processes (one search per process at a time, a worker takes a job from the queue, restart a dead process, reap children on shutdown). Services launch `stockfish` as a plain child process; only the desktop uses the Tauri sidecar API.

### Rust sidecar steps
1. Spawn the sidecar via `tauri_plugin_shell::ShellExt::sidecar("stockfish")` (configured in `bundle.externalBin` as `binaries/stockfish`; files named `stockfish-<target-triple>[.exe]`).
2. Send `uci` → wait for `uciok`. Send `setoption name Threads value <cores-1, min 1>`, `setoption name Hash value 256`, `setoption name MultiPV value 3`, and `setoption name UCI_ShowWDL value true` (optional). Then `isready` → wait for `readyok`.
3. Per game: `ucinewgame` then `isready`/`readyok`.
4. Per request: `position fen <FEN> [moves <uci...>]` then `go depth N` | `go movetime MS` | `go infinite`.
5. To change the position while searching: send `stop`, **wait for `bestmove`** (discard it), then send the new `position`/`go`. Never interleave two searches.
6. On app exit: `quit`, wait about 500 ms, then kill. If the process dies unexpectedly, emit `engine://error`, restart once, then surface the error.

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
8. **Brilliant** (raises a Best or Excellent move, before Great): a sacrifice, `wp_after ≥ 50` and `wp_second < 90` (the mover was not winning anyway). Never a pawn or king move, castling or a promotion. A sacrifice is either of (amended 2026-12-08, Amine: a sacrifice the opponent should decline was never found):
   - **accepted:** the engine's reply takes the moved piece at once, and over the move and the first 4 moves of the engine's line the mover's material balance (own minus the opponent's, P 1, N 3, B 3, R 5, Q 9) falls at least 2 below where it stood and is still that low at the end;
   - **left to be taken:** the move is the engine's own (Best), `wp_before < 80` and `wp_after ≥ 55`, and after it a piece of the mover's (not a pawn) that did not hang before (the moved piece always counts) can be taken by a cheaper piece or for nothing, worth at least 2 more than what the move took.

   On 64 of a 1500 player's rapid and blitz games this gives 5 Brilliant moves (Rxh5 gxh5 Bxh7+, Nxf7 Rxf7, a knight left to the king on h3…); without the guards it gave 21, half of them king moves, promotions and dead-drawn endgames.

Lichess, for comparison, flags only ?! ? ?? at 5, 10 and 15 points (0.1, 0.2, 0.3 on its −1..1 scale, `Advice.scala`).

### Accuracy (`method` in every result)
- **Per move:** 100 when `wp_after ≥ wp_before`, otherwise `a · e^(−b · loss) + c`, kept to 0..100 (with the top line before the move, not the played move, as the reference).
- **Per side:** `w · weighted + (1 − w) · harmonic` over that side's moves, as lila's `gameAccuracy` (`AccuracyPercent.scala`, `Maths.scala` in scalalib): the win% of every position from White's view, the start included, in windows of `clamp((positions − 1) / 10, 2, 8)` (integer division); the first `window − 2` windows are the first window again, then the sliding windows, so there is one per move; a window's weight is the population standard deviation of its win% kept to 0.5..12; `weighted = Σ acc·weight / Σ weight`; `harmonic = n / Σ 1 / max(1, acc)`.
- Lichess's constants are `a = 103.1668100711649`, `b = 0.04354415386753951`, `c = −2.166924740191411` (its −3.1669 plus the +1 "uncertainty bonus"), `w = 0.5`: `method: "lichess-v1"`.
- Chess.com's CAPS2 is not published, but its public API gives the accuracy of archived games. `services/review/scripts/calibrate.py` reviews such games and fits `a`, `b`, `c`, `w` to them; the result, with the number of games and the held-out error, is `contracts/fixtures/review/calibration.json`, which the service reads: `method: "caps-fit-v1"`. Shown with one decimal, as Chess.com does. *Fitted 2026-12-08* on 127 rapid, blitz and daily games of four players (ratings 842–3071), 26 held out: `a = 97.11`, `b = 0.1365`, `c = 24.10`, `w = 0` (the harmonic mean alone). The held-out error is 3.12 points per player per game, against 6.2 with Lichess's constants. Fitting the win% curve's slope as well gained 0.1; leaving Book moves out lost 0.3.

### Game rating (an estimate)
Chess.com says a game's rating "averages out close to your actual rating". The calibration fits `rating ≈ r0 + r1 · accuracy + r2 · ln(moves)` on the same games (the player's rating at the time, their own moves), rounded to 50 and kept to 100..3200. One game is noisy: the page calls it an estimate, and `calibration.json` records the fit's error. *Not shown yet (2026-12-08):* on those games the line was 622 points off, so `rating` is null and the page hides the game rating until a fit on more players, spread over ratings, does better.

### Key moments
Every Brilliant, Great, Miss, Mistake and Blunder, in game order, with the best move (SAN), its score and the eval before and after. No written commentary: that is the coach (M17).

## Bots (`bots` service)
`setoption name UCI_LimitStrength value true` + `setoption name UCI_Elo value <1320..3190>` (check the range on the actual binary via `uci` option output), or `Skill Level 0..20`. Use `go movetime` with small times and some randomness for low levels. The `bots` service sends these options to `analysis`; it does not run Stockfish itself.

## Tests to keep
Golden review files live in `contracts/fixtures/review/` and are the source of truth for `review`. Parsing fixtures for cp, mate, bounds, multipv, wdl and a missing pv; perspective flips for white and black to move; win%/accuracy fixtures; queue test (stop → bestmove → new search); integration test with the real binary from the start position.
