---
title: "How Royale Gambit grades a game"
subtitle: "The game review: winning chances, move classes, accuracy and game rating"
date: "December 2026 · method fit-v3"
---

# What this document covers

A game review takes a finished game and returns three things:

- a **class** for every move, from Brilliant to Blunder;
- an **accuracy** for each player, between 0 and 100;
- an **estimated game rating** for each player, and the **key moments** of the game.

This document explains how each number is computed, with the formulas the code uses. It is written for players who want to know what a score means and for contributors who want to improve the method. Every formula here lives in `services/review/src/service/grading.py`; the constants live in `services/review/src/service/data/calibration.json`.

The review is deterministic. Given the same engine lines, it gives the same classes and the same scores, to the last decimal. The golden cases in `contracts/fixtures/review/cases.json` hold it to that.

# 1. Searching the positions

A game of $n$ half-moves (plies) has $n + 1$ positions: the start, then the position after each move. The review asks the engine about each of them once.

| Setting | Value | Why |
|---|---|---|
| Engine | Stockfish, through the `analysis` service | the strongest open engine |
| Depth | 18 plies | deep enough to see most tactics a club game turns on, fast enough to grade a 40-move game in about 30 seconds |
| Lines per position | 2 (MultiPV 2) | the second line tells whether the best move was the only good one |
| Point of view | White's, for every score | one sign convention from the engine to the screen |

Positions are sent in batches of ten, in game order. As soon as the positions before and after a move are known, the move is graded and shown. This is why the review fills in from the first move while the engine is still working.

**Where the grading runs.** The same method runs in three places:

- **The review service**, for the Review page. Its reviews are saved; the Library's cards and the Profile read them.
- **Live accuracy on the Analysis page**, on the Stockfish inside the app, with a TypeScript copy of this math (`apps/desktop/src/chess/grading.ts`). It grades a game as its moves are played or pasted, and works offline.
- **The Review page on your computer**, when the review server cannot be reached: the app's own Stockfish and the same TypeScript copy. Such a review is shown but not saved.

All three use the settings in the table above, with one thread and 64 MB of hash, and both copies of the math pass the same golden cases. The numbers still differ a little between the server and the app, because at a fixed depth Stockfish's answer depends on what its memory of earlier searches holds, and the server spreads a game over several engine processes. On two games measured in December 2026 the accuracies differed by 0.1 to 1.3 points and about nine moves in ten kept their class (`docs/ENGINE.md`, "How the local and server reviews compare"). The saved review is the server's.

An engine score is either a centipawn value $cp$ (a hundredth of a pawn) or a forced mate in $m$ moves. Before any arithmetic:

- a mate for White counts as $cp = +1000$, a mate for Black as $cp = -1000$;
- every centipawn value is clamped to $[-1000, +1000]$;
- a position that is over by rule is scored by the rule, whatever the engine says: checkmate is $\pm 1000$, and stalemate, insufficient material, the fivefold repetition and the 75-move rule are $0$. A threefold repetition or a 50-move draw counts only at the last position of a game that was drawn, because a player may claim it but does not have to.

# 2. From a score to winning chances

A score of +1.20 does not say how likely a player is to win. The difference between +0.20 and +1.20 matters a great deal; the difference between +8.20 and +9.20 matters hardly at all. The review therefore turns every score into a **win percentage**, the chance that White scores the point, as a logistic curve of the score:

$$
W(cp) = \frac{100}{1 + e^{-k \cdot cp}}, \qquad k = 0.00368208
$$

$W$ is 50 at an equal position and moves towards 0 or 100 as the advantage grows. The constant $k$ sets how quickly; it was fitted on rated human games, so that $W$ tracks how often players of that strength actually go on to win from that score.

| White's score | $W$ (White's win %) |
|---|---|
| 0.00 | 50.0 |
| +0.50 | 54.6 |
| +1.00 | 59.1 |
| +3.00 | 75.1 |
| mate, or +10.00 | 97.5 |

The rest of the review works on the **mover's** win percentage: $W$ when White moves, $100 - W$ when Black moves.

For each move the review computes:

- $w_{\text{before}}$: the mover's win % in the position before the move, from the engine's first line;
- $w_{\text{after}}$: the mover's win % in the position after the move;
- $w_{\text{second}}$: the mover's win % had they played the engine's second-best move;
- the **loss**, $\ell = \max(0,\; w_{\text{before}} - w_{\text{after}})$, the share of their winning chances the move gave away.

The loss is the heart of the review. A move that keeps every chance the position offered has $\ell = 0$. A move that throws a won game away has a loss close to 50 or more.

# 3. The class of a move

The rules are checked in this order; the first that applies decides, except where a rule says it raises or lowers a class already found.

## 3.1 Forced and Book

1. **Forced:** the move was the only legal move.
2. **Book:** the position after the move is in the openings table (a public CC0 table of named openings, about 3,900 lines), every move before it was Book too, and the loss is under 10. The first move out of the table ends the book for the rest of the game.

## 3.2 Best and the loss bands

3. **Best:** the move is the engine's first choice, or its loss is 0.
4. Otherwise the loss decides:

| Loss $\ell$ (win % points) | Class |
|---|---|
| $\ell \le 2$ | Excellent |
| $2 < \ell \le 5$ | Good |
| $5 < \ell < 10$ | Inaccuracy |
| $10 \le \ell < 20$ | Mistake |
| $\ell \ge 20$ | Blunder |

The bands are wide where it matters to a player. Two win % points is about a fifth of a pawn in a level position: a move inside it is as good as the best for any practical purpose. Twenty points is the difference between a likely win and a likely draw, or between a draw and a likely loss.

## 3.3 Mates

A forced mate is not a centipawn value, so the bands alone would misjudge it. Two rules see to it, and the worse of the band and the rule is kept:

5. **A mate lost.** The mover had a forced mate before the move and has none after it (and did not just give mate). The class depends on what is left: still above +9.99, an Inaccuracy; above +7.00, a Mistake; anything less, a Blunder.
6. **A mate allowed.** The position before was a plain score and the opponent now has a forced mate. Unless the mover was already lost (below −9.99: Inaccuracy; below −7.00: Mistake), it is a Blunder.

## 3.4 Miss

7. **Miss:** the opponent's last move was a Mistake, a Blunder or a Miss, and this move loses 10 points or more. The player was given a chance and did not take it. One exception: a move that loses 20 points or more and leaves the mover below 50 % stays a Blunder, because it did more than miss a chance.

## 3.5 Great and Brilliant

These two raise a Best or an Excellent move.

8. **Great: the only good move.** The second-best move would have been much worse, and the one played keeps the game alive:

$$
w_{\text{before}} - w_{\text{second}} \ge 10, \qquad w_{\text{second}} \le 50, \qquad w_{\text{after}} \ge 30,
$$

and the move is not a recapture on the square the opponent has just captured on (taking back is the obvious move, not a find).

9. **Brilliant: a sound sacrifice.** The move gives up material on purpose and the position holds:

$$
w_{\text{after}} \ge 50, \qquad w_{\text{second}} < 90 .
$$

The second condition keeps out the sacrifices of a player who was winning anyway. A pawn move, a king move, castling and a promotion are never Brilliant. A sacrifice is one of two kinds:

- **Accepted.** The engine's reply takes the moved piece at once, and over the move and the next four moves of the engine's line the mover's material balance (pawn 1, knight 3, bishop 3, rook 5, queen 9; their own minus the opponent's) falls by at least 2 and is still that low at the end of the line. The opponent wins the material and the position still favours the mover.
- **Left to be taken.** The move is the engine's own first choice, the game is still open ($w_{\text{before}} < 80$, $w_{\text{after}} \ge 55$), and after the move a piece of the mover's (not a pawn) that was safe before can now be taken by a cheaper piece or for nothing, and it is worth at least 2 more than what the move itself captured. The engine's line declines the offer, because taking it loses; the sacrifice is in the offer.

The second kind matters most in practice: a good sacrifice is usually one the opponent should refuse, so the engine's line never shows the material changing hands. On 64 rapid and blitz games of a 1500 player the two rules find 5 Brilliant moves, about one in thirteen games, each of them a real offer of material (an exchange sacrifice on h5 followed by a bishop check on h7, a knight sacrificed on f7, a knight left to the king on h3).

## 3.6 Key moments

Every Brilliant, Great, Miss, Mistake and Blunder is a key moment. Each is shown with the engine's best move, its score, and the score before and after the move played.

# 4. Accuracy

## 4.1 The accuracy of one move

Accuracy turns the loss into a score out of 100 that drops quickly for the first points lost and slowly after:

$$
A(\ell) =
\begin{cases}
100 & \text{if } \ell = 0 \\
\operatorname{clamp}_{[0,\,100]}\!\left(a \cdot e^{-b \ell} + c\right) & \text{otherwise}
\end{cases}
$$

$b$ and $c$ depend on the mover's rating $R$ (method `fit-v3`, section 6.6):

$$
b(R) = b \cdot \max\!\left(0.2,\ 1 + s_b \tfrac{R - 1500}{1000}\right), \qquad
c(R) = c \cdot \max\!\left(0,\ 1 + s_c \tfrac{R - 1500}{1000}\right)
$$

Without a rating (a pasted position, an unrated game) the 1500 curve is used. With the constants this version uses (section 6):

| Loss $\ell$ | 0 | 2 | 5 | 10 | 20 | 40 |
|---|---|---|---|---|---|---|
| $A$ at 800 | 100 | 87.8 | 70.5 | 50.3 | 29.2 | 17.2 |
| $A$ at 1500, or no rating | 100 | 90.4 | 71.5 | 50.5 | 30.4 | 20.7 |
| $A$ at 2400 | 100 | 93.9 | 73.1 | 51.5 | 33.1 | 25.8 |

The exponential shape is deliberate. The step from a perfect move to a slightly worse one is the step that separates strong play from good play, so it should cost the most. Beyond a certain loss the position is changed anyway, and losing more says little more about the player.

## 4.2 The accuracy of a game

A game's accuracy is not the plain average of its moves. Two things are corrected.

**Quiet stretches count less, sharp ones more.** In a dead-level position nearly every move keeps the balance, so a long quiet stretch would inflate the average. Each move is weighted by how much the game was swinging around it. With $P$ the number of positions and the window size

$$
s = \operatorname{clamp}\!\left(\left\lfloor \tfrac{P - 1}{10} \right\rfloor,\; 2,\; 8\right),
$$

the review slides a window of $s$ positions along the White win % series ($W_0$ the start, $W_{i+1}$ the position after move $i$). The weight of move $i$ is the standard deviation of the window that ends at the position after it, kept between 0.5 and 12:

$$
v_i = \operatorname{clamp}_{[0.5,\;12]}\!\left(\sigma\big(W_{j},\dots,W_{j+s-1}\big)\right), \qquad j = \max(0,\; i - s + 2).
$$

The first moves, which have no full window behind them, take the first window's weight ($j = 0$). The volatility-weighted mean of a player's moves $i$ is then

$$
M_{\text{weighted}} = \frac{\sum_i v_i A_i}{\sum_i v_i}.
$$

**One bad move must show.** An arithmetic mean lets thirty good moves hide a blunder. A harmonic mean does not: a single low value pulls it down hard. Over the player's $m$ moves (each accuracy floored at 1 so that none divides by zero),

$$
M_{\text{harmonic}} = \frac{m}{\sum_i 1 / \max(1, A_i)}.
$$

The game accuracy blends the two:

$$
\text{Accuracy} = w \cdot M_{\text{weighted}} + (1 - w) \cdot M_{\text{harmonic}}.
$$

With the current constants $w = 0.21$ (section 6): about a fifth of the volatility-weighted mean and four fifths of the harmonic mean.

It is shown with one decimal. A player with no move in the game (a game that ends before their first turn) has no accuracy.

## 4.3 Phases and the opening

Each move is put in a phase by the position before it, counting the queens, rooks, bishops and knights of both sides:

- **endgame** once 6 or fewer of them are left;
- **opening** during the first 10 moves, while more than 10 are left;
- **middlegame** in between.

A player's accuracy in a phase is the plain mean of their move accuracies in it, with one decimal; a phase the game never reached has none. The plain mean is used here, not the blend of section 4.2, because a phase is often a handful of moves, too few for a window or a harmonic mean to say much.

The opening named on the review is the deepest named position of the openings table that the game reaches in its first 40 moves.

# 5. Game rating

The game rating says how strongly a player played this game, as a rating. A first idea is to read it from the accuracy alone, but accuracy barely follows strength: on the calibration games the correlation between a player's accuracy and their rating is 0.14. The reason is the opponent. A 1500 player facing 1500 players and a 2900 player facing 2900 players see positions of the same difficulty for them, and score alike.

So the game rating starts from what the game itself tells: the strength of the opponent, and how much better or worse the player played than that opponent. With $R_{\text{opp}}$ the opponent's rating at the time (from the game's `WhiteElo` and `BlackElo` tags), and the two accuracies of the game,

$$
R = r_0 + r_1 \cdot R_{\text{opp}} + r_2 \cdot (\text{Accuracy} - \text{Accuracy}_{\text{opp}}),
$$

rounded to the nearest 50 and kept between 100 and 3200. A player who matched their opponent move for move is rated close to the opponent; each accuracy point above them adds about $r_2 \approx 8.5$ rating points. When the game carries no rating for the opponent there is no game rating, and the page says why. It is shown as an estimate: one game is a small sample (section 6 gives how far off it is, at each level).

# 6. Calibration: how the constants were found

The constants $a$, $b$, $c$, $w$ and $r_0$, $r_1$, $r_2$ are fitted on real games, not chosen or taken from elsewhere. This section tells how, including the first attempt and what was wrong with it, because the mistakes taught as much as the fit.

## 6.1 The data

The script `services/review/scripts/calibrate.py` reads public archives of rated rapid, blitz and daily games and keeps the games that carry a reference accuracy for each side. Bullet is left out: at that speed the clock decides more than the moves. It then searches every position of every game exactly as a review does (same engine, depth 18, two lines), so the fit sees the numbers a review would see. The searched positions are kept in a cache file, so trying a new formula on the same games costs no engine time.

## 6.2 The first fit, and what was wrong with it

The first version (method `fit-v1`) fitted 127 games of four players, split at random into 80 % to fit and 20 % held out. It reported 3.12 accuracy points of error on the held-out games, and 622 rating points for a game rating read from accuracy alone, too far off to show.

Two other shapes were tried on those games and not kept: fitting the slope $k$ of the win % curve as well lowered the error by only 0.1 points, and leaving Book moves out of the accuracy made it 0.3 points worse.

Looking closer showed two problems:

- **The held-out games were not new players.** A random split by game puts games of the same player on both sides, so the test measures how well the fit knows that player, not how well it would grade a stranger. Splitting by player instead raised the accuracy error from 3.1 to about 4.3 points.
- **The players sat at two levels.** Almost every game came from one player near 1500 or from players between 2400 and 3000. A fit can then be right at both levels and wrong everywhere between, and the average error hides it.

## 6.3 What changed

Three changes answer these problems, and the game rating of section 5 came out of the same work.

1. **Players at every level.** The games now come from 18 players, chosen to cover the whole range: casual players under 1000, club players, national and international masters, and the strongest players in the world. Each gives about 30 recent games; one club player near 1500 gives 300.
2. **Each level weighs the same.** The players are put in seven rating bands (under 800, 800–1199, 1200–1599, 1600–1999, 2000–2399, 2400–2799, 2800 and up). Every game side is weighted by one over the number of sides in its band, so a band with many games does not decide the fit for the others.
3. **Each player is held out in turn.** The fit is run once per player, without any of that player's games, and measured on that player's games. The errors below are these: how far the review is for a player it has never seen. A game between two of the players is counted once, and left out of the fit whenever either of them is the one held out. The constants installed are then fitted on all the games.

Two forms of the rating line were compared on the same held-out fits: $r_1$ fitted freely, and $r_1$ fixed at 1 (the opponent's rating taken as it is). Both are 153 rating points off overall. The fixed form does a little better at the two ends of the range and worse in the middle, where most players are, so the free form is kept.

## 6.4 The constants and their errors

| Constant | Value |
|---|---|
The constants of `fit-v2` (2026-12-08); section 6.6 gives those of `fit-v3`, in use since 2026-12-11.

| Constant | Value |
|---|---|
| $a$ | 89.84 |
| $b$ | 0.0899 |
| $c$ | 16.60 |
| $w$ | 0.21 |
| $r_0,\ r_1,\ r_2$ | 71.8, 0.959, 8.54 |
| Games | 828 (1,656 sides, 18 players rated 173 to 3483 at the time) |
| Accuracy error, each player held out | 4.57 points per player per game (starting constants: 6.15) |
| Game rating error, each player held out | 153 rating points |

By rating band, with each player held out:

| Rating band | Sides | Accuracy error | Game rating error |
|---|---|---|---|
| under 800 | 91 | 7.27 | 149 |
| 800–1199 | 97 | 8.58 | 186 |
| 1200–1599 | 543 | 5.39 | 187 |
| 1600–1999 | 18 | 3.63 | 180 |
| 2000–2399 | 180 | 4.51 | 86 |
| 2400–2799 | 168 | 3.73 | 98 |
| 2800 and up | 559 | 2.95 | 153 |

What the numbers say:

- **The game rating works.** Reading it from the opponent's rating and the accuracy gap cut its error from 622 rating points (accuracy alone, first version) to 153, for players the fit never saw. $r_1$ came out at 0.96: the opponent's rating carries almost all of it, and the accuracy gap moves it by about 8.5 points per accuracy point.
- **The accuracy is honest, not flattering.** 4.57 points is larger than the first version's 3.12, because it is measured on players the fit never saw; with the starting constants it is 6.15.
- **Stronger players are graded more closely.** The accuracy error falls from about 8 points under 1200 to under 3 at 2800 and up. Weaker players' games swing more, and one swing moves the reference accuracy more than ours.
- **The weighted mean came back.** With players at every level, $w$ rose from 0 to 0.21. A floor on the move accuracy stays ($c = 16.6$), lower than before.
- **The cap at 3200 stays.** About one side in eight is rated above it, at the fastest speeds. Raising the cap to 3500 made the error worse (157), because the line then overshoots at the top.
- **The thin band.** 1600–1999 has only 18 sides. It is the first place more players would help.

The errors are per player and per game. They say how far one review may be from the reference; the average over many games is much closer than that.

## 6.5 Running it again

Run the calibration again when the engine, the depth or a formula changes, and report the errors before and after. With the stack up, from `services/review` in its toolchain container:

```
uv run python scripts/calibrate.py --analysis http://analysis:8084 \
    --cache cache.json --out calibration.json --per-user 30 name1 name2:300 ...
```

`name:count` takes more games from one player. To try a formula on the cached games alone (no archive, no engine), add `--cached`; `scripts/experiments.py` measures several shapes side by side the same way (section 6.6). The searches of the 828 games of section 6.4 are kept outside git in `data/raw/review-calibration-cache.json` (24 MB): pass it as `--cache` and only new games cost engine time. The result goes to `contracts/fixtures/review/calibration.json` and its copy in `src/service/data/`; a test keeps the two equal.

## 6.6 fit-v3: the curve follows the mover's rating

Six changes were tried on the same 828 games, each fitted and measured with each player held out, as above (`scripts/experiments.py`, cached searches, no engine time). The error of `fit-v2` refitted there is 4.57, as in section 6.4, so the numbers compare directly.

| Change | Accuracy error | Kept |
|---|---|---|
| None (`fit-v2`) | 4.57 | |
| Win % slope $k$ following the two players' mean rating | 4.53 | no |
| Win % slope $k$ following the mover's rating | 4.53 | no |
| Book moves scored 100 | 4.58 | no |
| The second of two blunders in a row weighed less | 4.57 | no (the fit put the weight back at 1) |
| $b$ following the mover's rating | 4.54 | no |
| **$b$ and $c$ following the mover's rating** | **4.20** | **yes** |

The win % curve that depends on rating (section 8, the first idea) barely moved the error and made 800–1199 worse (9.18), so the win % curve stays one for everyone. Moving the move-accuracy curve with the mover's rating did help, once its floor $c$ could move too. The fit gives a stronger player a little more for the same loss and a higher floor: the reference grades strong players' games more generously than one curve can. It is what the reference does, not a principle of chess, which is why it is fitted and not chosen.

| Constant | Value |
|---|---|
| $a$ | 87.39 |
| $b$, $s_b$ | 0.1031, 0.179 |
| $c$, $s_c$ | 19.33, 0.332 |
| $w$ | 0.19 |
| $r_0,\ r_1,\ r_2$ | 67.7, 0.961, 9.94 |
| Accuracy error, each player held out | 4.20 points per player per game (`fit-v2`: 4.57) |
| Game rating error, each player held out | 157 rating points (`fit-v2`: 153) |

| Rating band | Sides | Accuracy error | Before | Game rating error | Before |
|---|---|---|---|---|---|
| under 800 | 91 | 6.52 | 7.27 | 151 | 149 |
| 800–1199 | 97 | 9.11 | 8.58 | 181 | 186 |
| 1200–1599 | 543 | 5.38 | 5.39 | 202 | 187 |
| 1600–1999 | 18 | 3.37 | 3.63 | 194 | 180 |
| 2000–2399 | 180 | 3.90 | 4.51 | 89 | 86 |
| 2400–2799 | 168 | 3.21 | 3.73 | 96 | 98 |
| 2800 and up | 559 | 2.25 | 2.95 | 151 | 153 |

What it costs: 800–1199 is half a point worse, and the game rating is 4 points worse overall (it is read from the accuracy gap, which now moves with both ratings). Every other band is closer. The thin bands (800–1199 and 1600–1999) are still where more players would help most.

# 7. A worked example

White is at +0.50 and plays a move after which the engine says −1.20.

- Before: $W(+50) = 54.6$, White's win %.
- After: $W(-120) = 39.1$.
- Loss: $\ell = 54.6 - 39.1 = 15.5$ points, between 10 and 20: a **Mistake**.
- Move accuracy, for a player at 1500 or with no rating: $A(15.5) = a \cdot e^{-15.5\,b} + c = 37.0$.

Had the engine's second line been −3.00 for White ($W = 24.9$) while the best kept +0.50, the best move would have been the only good one: $54.6 - 24.9 = 29.7 \ge 10$. Playing it would have been **Great**.

# 8. Limits, and where to take it next

The method is honest about what it does not know.

- **One win % curve for every player.** The win % curve is the same at 800 and at 2400, though a +2 position is far easier to win at 2400. A curve that follows the ratings was tried and did not help (section 6.6); the move-accuracy curve follows the mover's rating instead. Stockfish's own win/draw/loss estimate, which knows nothing of the players either, needs a new search of the games (the cache has none) and is the next thing to try.
- **Depth 18.** Deep tactics, past about nine moves each, are out of sight. A sacrifice whose point lies deeper is graded as the engine sees it at depth 18.
- **Two lines.** Great looks only at the second-best move. A third line would tell an only move from one of two good ones more surely.
- **The sacrifice test is local.** "Left to be taken" judges the piece by who attacks and defends it, not by a full exchange calculation. A static exchange evaluation over every capture on the square would catch the rare offer it misses and drop the rare one it wrongly counts.
- **The reference set.** The fit is as good as the games it is fitted on. More players in the thinnest bands will tighten both errors; the error with each player held out is the number to watch.
- **What is not graded yet:** time use, and written comments on each moment.

Every change to the formulas should keep the golden cases passing (or change them on purpose, with the reason in the case's note), and should report the held-out error before and after.

# Appendix: where the code is

| What | Where |
|---|---|
| Win %, classes, accuracy, game rating | `services/review/src/service/grading.py` |
| Constants | `services/review/src/service/data/calibration.json` |
| Golden cases | `contracts/fixtures/review/cases.json` |
| The calibration | `services/review/scripts/calibrate.py` |
| The job that searches and grades | `services/review/src/service/worker.py` |
| The API | `contracts/openapi/review.yaml` |
| The Review page | `apps/desktop/src/features/review/` |
