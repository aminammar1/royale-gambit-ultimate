---
title: "Game Review Method"
subtitle: "Move classes, accuracy and game rating"
project: "Royale Gambit Ultimate"
kind: "Technical document"
docid: "RGU-TD-REVIEW"
version: "3.0"
method: "fit-v3"
date: "15 December 2026"
status: "Current: matches the code on main"
audience: "Players who want to know what a score means; contributors who improve the method"
lang: en
---

# Document history

| Version | Date | Method | Change |
|-------|---------|-------|------------------------------|
| 1.0 | 2026-12-08 | `fit-v1` | First write-up: accuracy fitted on 127 games of four players. |
| 2.0 | 2026-12-08 | `fit-v2` | 828 games of 18 players, each player held out in turn; the game rating; phases and the opening. |
| 2.1 | 2026-12-11 | `fit-v3` | The move-accuracy curve follows the mover's rating (Markdown only; the PDF stayed at 2.0). |
| 3.0 | 2026-12-15 | `fit-v3` | PDF rebuilt from the Markdown by a script; reorganized as a handbook; contributor guide, open problems and references added; leftover `fit-v2` numbers corrected; a pawn move can be Brilliant, as the code has it; French version. |

The Markdown file `docs/review/game-review-method.md` is the source of this document. The PDF is built from it (section 9.7), so the two cannot drift apart. A French translation lives beside it (`game-review-method.fr.md`).

# About this document

A game review takes a finished game and returns, for each player:

- a **class** for every move, from Brilliant to Blunder;
- an **accuracy** between 0 and 100, for the whole game and for each phase;
- an estimated **game rating**;
- the **key moments** of the game, with the move the engine preferred.

This document explains how each of these numbers is computed, with the formulas the code uses, and how the constants in those formulas were found. Sections 1 to 7 describe the method. Section 8 tells how it was calibrated, including the attempts that failed. Section 9 is a guide for a contributor who wants to change it: where the code is, how to test and measure a change, and how to ship it. Section 10 lists what is still inaccurate or open.

The review is **deterministic**. Given the same engine lines, it returns the same classes and the same scores, to the last decimal. The golden cases in `contracts/fixtures/review/cases.json` hold both copies of the code to that.

**Conventions.**

| Symbol | Meaning |
|----------|---------------------|
| $cp$ | An engine score in centipawns (hundredths of a pawn), from **White's** point of view. |
| $W(cp)$ | White's win percentage for a score, 0 to 100 (section 3). |
| $w_{\text{before}}, w_{\text{after}}, w_{\text{second}}$ | The **mover's** win percentage before the move, after it, and after the engine's second-best move. |
| $\ell$ | The loss of a move: the mover's win-percentage points it gave away. |
| $A(\ell)$ | The accuracy of one move, 0 to 100 (section 5.1). |
| $R$, $R_{\text{opp}}$ | The mover's rating and the opponent's rating, from the game's `WhiteElo` and `BlackElo` tags. |
| ply | One move by one side (a half-move). A game of $n$ plies has $n + 1$ positions. |

All win percentages are on a 0–100 scale, and "points" always means points on that scale, never pawns.

# 1. The method at a glance

A review goes through seven steps. Each has one implementation in the review service (Python) and a copy in the desktop app (TypeScript); the two are kept identical (section 9.1).

| Step | What it gives | Service (`services/review/src/service/`) | App (`apps/desktop/src/`) |
|--------|--------|------------|------------|
| 1. Search every position | Two engine lines per position | `worker.py` | `features/review/localReview.ts`, `features/analysis/useLiveReview.ts` |
| 2. Score each position | A clamped White score; draws and mates by rule | `grading.py`: `position_score`, `score_cp` | `chess/grading.ts`: `positionScore`, `scoreCp` |
| 3. Scores to win % | $W$ for each position | `grading.py`: `win_pct` | `chess/grading.ts`: `winPct` |
| 4. Classify each move | Forced … Blunder | `grading.py`: `grade` | `chess/grading.ts`: `grade` |
| 5. Accuracy | Per move, per game, per phase | `grading.py`: `move_accuracy`, `side_accuracies` | `chess/grading.ts`: `moveAccuracy`, `sideAccuracies` |
| 6. Game rating | An estimated rating per side | `grading.py`: `game_rating` | `chess/grading.ts`: `gameRating` |
| 7. Summary | Opening, phases, key moments | `grading.py`: `summarize`, `opening_of`, `phase` | `chess/grading.ts`: `summarize`, `phase` |

The constants of steps 5 and 6 come from `calibration.json` (section 8). The win-percentage slope $k$ and every threshold of step 4 are written in the code (appendix).

# 2. Searching the positions

A game of $n$ plies has $n + 1$ positions: the start, then the position after each move. The review asks the engine about each of them once.

| Setting | Value | Why |
|-----|------|------------|
| Engine | Stockfish 19 [1], through the `analysis` service | The strongest open engine. |
| Depth | 18 plies | Deep enough to see most tactics a club game turns on, fast enough to grade a 40-move game in about 30 seconds. |
| Lines per position | 2 (MultiPV 2) | The second line tells whether the best move was the only good one. |
| Point of view | White's, for every score | One sign convention from the engine to the screen. |

Positions are sent in batches of ten, in game order. As soon as the positions before and after a move are known, the move is graded and shown, which is why the review fills in from the first move while the engine is still working.

## 2.1 Where the grading runs

The same method runs in three places:

- **The review service**, for the Review page. Its reviews are saved; the Library's cards and the Profile read them. This is the record.
- **Live accuracy on the Analysis page**, on the Stockfish bundled with the app, with the TypeScript copy of the math (`apps/desktop/src/chess/grading.ts`). It grades a game as its moves are played or pasted, and works offline.
- **The Review page on this computer**, when the review server cannot be reached: the app's own Stockfish and the same TypeScript copy. Such a review is shown but not saved.

All three use the settings above, with one thread and 64 MB of hash, and both copies of the math pass the same golden cases. The numbers still differ a little between the server and the app: at a fixed depth Stockfish's answer depends on what its memory of earlier searches holds, and the server spreads a game over several engine processes. On two games measured in December 2026 the accuracies differed by 0.1 to 1.3 points and about nine moves in ten kept their class (`docs/ENGINE.md`, "How the local and server reviews compare").

## 2.2 Scoring a position

An engine score is either a centipawn value $cp$ or a forced mate in $m$ moves. Before any arithmetic:

- a mate for White counts as $cp = +1000$, a mate for Black as $cp = -1000$;
- every centipawn value is clamped to $[-1000, +1000]$;
- a position that is over by rule is scored by the rule, whatever the engine says: checkmate is $\pm 1000$; stalemate, insufficient material, the fivefold repetition and the 75-move rule are $0$ [6]. A threefold repetition or a 50-move draw counts only at the last position of a game that was drawn, because a player may claim it but does not have to.

# 3. From a score to winning chances

A score of +1.20 does not say how likely a player is to win. The difference between +0.20 and +1.20 matters a great deal; the difference between +8.20 and +9.20 hardly at all. The review therefore turns every score into a **win percentage**, the chance that White scores the point, with a logistic curve:

$$
W(cp) = \frac{100}{1 + e^{-k \cdot cp}}, \qquad k = 0.00368208
$$

$W$ is 50 in a level position and moves towards 0 or 100 as the advantage grows; $k$ sets how quickly. The logistic shape is the one the Elo system uses to turn a rating difference into an expected score [5]. This value of $k$ was fitted on rated human games, so that $W$ tracks how often players actually go on to win from a score.

| White's score | $W$ (White's win %) |
|---|---|
| 0.00 | 50.0 |
| +0.50 | 54.6 |
| +1.00 | 59.1 |
| +3.00 | 75.1 |
| mate, or +10.00 | 97.5 |

The rest of the review works on the **mover's** win percentage: $W$ when White moves, $100 - W$ when Black moves. For each move it computes:

- $w_{\text{before}}$: the mover's win % in the position before the move, from the engine's first line;
- $w_{\text{after}}$: the mover's win % in the position after the move;
- $w_{\text{second}}$: the mover's win % had they played the engine's second-best move (none when the move was the only legal one);
- the **loss**, $\ell = \max(0,\; w_{\text{before}} - w_{\text{after}})$: the share of their winning chances the move gave away.

The loss is the heart of the review. A move that keeps every chance the position offered has $\ell = 0$; a move that throws a won game away has a loss of 50 or more.

# 4. The class of a move

The rules are checked in this order; the first that applies decides, except where a rule says it raises or lowers a class already found. Code: `grade` in `grading.py` and in `grading.ts`.

## 4.1 Forced and Book

1. **Forced:** the move was the only legal move.
2. **Book:** the position after the move is one of the positions of the openings table, a public-domain (CC0) table of about 3,900 named opening lines [7]. A position a named line passes through counts, as well as the one it ends on. Every move before it must have been Book too, and the loss must be under 10. The first move out of the table ends the book for the rest of the game, and a trap in the table still counts against the player who falls into it.

## 4.2 Best and the loss bands

3. **Best:** the move is the engine's first choice, or its loss is 0.
4. Otherwise the loss decides:

| Loss $\ell$ (win % points) | Class |
|---|---|
| $\ell \le 2$ | Excellent |
| $2 < \ell \le 5$ | Good |
| $5 < \ell < 10$ | Inaccuracy |
| $10 \le \ell < 20$ | Mistake |
| $\ell \ge 20$ | Blunder |

The bands are wide where it matters to a player. Two points is about a fifth of a pawn in a level position: a move inside it is as good as the best for any practical purpose. Twenty points is the difference between a likely win and a likely draw, or between a draw and a likely loss.

## 4.3 Mates

A forced mate is not a centipawn value, so the bands alone would misjudge it. Two rules see to it, and the worse of the band and the rule is kept:

5. **A mate lost.** The mover had a forced mate before the move and has none after it (and did not just give mate). The class depends on what is left: still at +10.00 or more, at least an Inaccuracy; from +7.00, at least a Mistake; anything less, a Blunder.
6. **A mate allowed.** The position before was a plain score and the opponent now has a forced mate. Unless the mover was already lost (at −10.00 or worse: Inaccuracy; from −7.00: Mistake), it is a Blunder.

## 4.4 Miss

7. **Miss:** the opponent's last move was a Mistake, a Blunder or a Miss, and this move loses 10 points or more. The player was given a chance and did not take it. One exception: a Blunder that leaves the mover below 50 % stays a Blunder, because it did more than miss a chance.

## 4.5 Great and Brilliant

These two raise a Best or an Excellent move; Brilliant is checked first.

8. **Great: the only good move.** The second-best move would have been much worse, and the one played keeps the game alive:

$$
w_{\text{before}} - w_{\text{second}} \ge 10, \qquad w_{\text{second}} \le 50, \qquad w_{\text{after}} \ge 30,
$$

and the move is not a recapture on the square the opponent has just captured on (taking back is the obvious move, not a find).

9. **Brilliant: a sound sacrifice.** The move gives up material on purpose and the position holds:

$$
w_{\text{after}} \ge 50, \qquad w_{\text{second}} < 90 .
$$

The second condition keeps out the sacrifices of a player who was winning anyway. A king move, castling and a promotion are never Brilliant. A pawn move can be, but only as the second kind below, when it leaves a piece to be taken. A sacrifice is one of two kinds:

- **Accepted** (`_sacrifice`, `sacrifice`). The move is not a pawn move. The engine's reply takes the moved piece at once, and over the move and the next four moves of the engine's line the mover's material balance (pawn 1, knight 3, bishop 3, rook 5, queen 9; their own minus the opponent's) falls by at least 2 and is still that low at the end of the line. The opponent wins the material and the position still favours the mover.
- **Left to be taken** (`_left_to_take`, `leftToTake`). The move is the engine's own first choice, the game is still open ($w_{\text{before}} < 80$, $w_{\text{after}} \ge 55$), and after the move a piece of the mover's (not a pawn) that was safe before can now be taken by a cheaper piece or for nothing, and it is worth at least 2 more than what the move itself captured. The engine's line declines the offer, because taking it loses; the sacrifice is in the offer.

The second kind matters most in practice: a good sacrifice is usually one the opponent should refuse, so the engine's line never shows the material changing hands. On 64 rapid and blitz games of a 1500 player the two rules find 5 Brilliant moves, about one in thirteen games, each a real offer of material (an exchange sacrifice on h5 followed by a bishop check on h7, a knight sacrificed on f7, a knight left to the king on h3). Without the guards above the same games gave 21, half of them king moves, promotions and dead-drawn endgames.

## 4.6 Key moments

Every Brilliant, Great, Miss, Mistake and Blunder is a key moment. Each is shown with the engine's best move, its score, and the score before and after the move played. There is no written commentary.

# 5. Accuracy

## 5.1 The accuracy of one move

Accuracy turns the loss into a score out of 100 that drops quickly for the first points lost and slowly after (`move_accuracy`, `moveAccuracy`):

$$
A(\ell) =
\begin{cases}
100 & \text{if } \ell = 0 \\
\operatorname{clamp}_{[0,\,100]}\!\left(a \cdot e^{-b(R)\,\ell} + c(R)\right) & \text{otherwise}
\end{cases}
$$

Since `fit-v3`, $b$ and $c$ depend on the mover's rating $R$:

$$
b(R) = b \cdot \max\!\left(0.2,\ 1 + s_b \tfrac{R - 1500}{1000}\right), \qquad
c(R) = c \cdot \max\!\left(0,\ 1 + s_c \tfrac{R - 1500}{1000}\right)
$$

Without a rating (a pasted position, an unrated game) the 1500 curve is used. With the constants in use (section 8.6):

| Loss $\ell$ | 0 | 2 | 5 | 10 | 20 | 40 |
|---|---|---|---|---|---|---|
| $A$ at 800 | 100 | 87.8 | 70.5 | 50.3 | 29.2 | 17.2 |
| $A$ at 1500, or no rating | 100 | 90.4 | 71.5 | 50.5 | 30.4 | 20.7 |
| $A$ at 2400 | 100 | 93.9 | 73.1 | 51.5 | 33.1 | 25.8 |

The exponential shape is deliberate. The step from a perfect move to a slightly worse one is the step that separates strong play from good play, so it should cost the most. Beyond a certain loss the position is changed anyway, and losing more says little more about the player.

## 5.2 The accuracy of a game

A game's accuracy is not the plain average of its moves. Two things are corrected (`side_accuracies`, `sideAccuracies`).

**Quiet stretches count less, sharp ones more.** In a dead-level position nearly every move keeps the balance, so a long quiet stretch would inflate the average. Each move is weighted by how much the game was swinging around it. With $P$ the number of positions and the window size

$$
s = \operatorname{clamp}\!\left(\left\lfloor \tfrac{P - 1}{10} \right\rfloor,\; 2,\; 8\right),
$$

the review slides a window of $s$ positions along the White win % series ($W_0$ the start, $W_{i+1}$ the position after move $i$). The weight of move $i$ is the population standard deviation of the window that ends at the position after it, kept between 0.5 and 12:

$$
v_i = \operatorname{clamp}_{[0.5,\;12]}\!\left(\sigma\big(W_{j},\dots,W_{j+s-1}\big)\right), \qquad j = \max(0,\; i - s + 2).
$$

The first moves, which have no full window behind them, take the first window's weight ($j = 0$). The volatility-weighted mean of a player's moves is then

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

With the constants in use, $w = 0.19$: about a fifth of the volatility-weighted mean and four fifths of the harmonic mean. It is shown with one decimal. A player with no move in the game (a game that ends before their first turn) has no accuracy.

## 5.3 Phases and the opening

Each move is put in a phase by the position before it, counting the queens, rooks, bishops and knights of both sides (`phase`):

- **endgame** once 6 or fewer of them are left;
- **opening** during the first 10 moves, while more than 10 are left;
- **middlegame** in between.

A player's accuracy in a phase is the plain mean of their move accuracies in it, with one decimal; a phase the game never reached has none. The plain mean is used here, not the blend of section 5.2, because a phase is often a handful of moves, too few for a window or a harmonic mean to say much.

The opening named on the review is the deepest named position of the openings table that the game reaches in its first 40 moves (`opening_of`).

# 6. Game rating

The game rating says how strongly a player played this game, as a rating. A first idea is to read it from the accuracy alone, but accuracy barely follows strength: on the calibration games the correlation between a player's accuracy and their rating is 0.14. The reason is the opponent. A 1500 player facing 1500 players and a 2900 player facing 2900 players see positions of the same difficulty for them, and score alike.

So the game rating starts from what the game itself tells: the strength of the opponent, and how much better or worse the player played than that opponent. With $R_{\text{opp}}$ the opponent's rating at the time and the two accuracies of the game (`game_rating`, `gameRating`):

$$
R_{\text{game}} = r_0 + r_1 \cdot R_{\text{opp}} + r_2 \cdot (\text{Accuracy} - \text{Accuracy}_{\text{opp}}),
$$

rounded to the nearest 50 and kept between 100 and 3200. A player who matched their opponent move for move is rated close to the opponent; each accuracy point above them adds about $r_2 \approx 9.9$ rating points. When the game carries no rating for the opponent there is no game rating, and the page says why. It is shown as an estimate: one game is a small sample, and section 8 gives how far off it is at each level.

# 7. A worked example

A player rated 1500 has White at +0.50 and plays a move after which the engine says −1.20.

- Before: $W(+50) = 54.6$, White's win %.
- After: $W(-120) = 39.1$.
- Loss: $\ell = 54.6 - 39.1 = 15.5$ points (15.46 before rounding), between 10 and 20: a **Mistake**.
- Move accuracy at 1500, or with no rating: $A(15.46) = 87.39 \cdot e^{-0.1031 \times 15.46} + 19.33 = 37.1$.

Had the engine's second line been −3.00 for White ($W = 24.9$) while the best kept +0.50, the best move would have been the only good one: $54.6 - 24.9 = 29.7 \ge 10$, $w_{\text{second}} = 24.9 \le 50$ and $w_{\text{after}} = 54.6 \ge 30$. Playing it would have been **Great**.

# 8. Calibration: how the constants were found

The constants $a$, $b$, $c$, $w$, $s_b$, $s_c$ and $r_0$, $r_1$, $r_2$ are fitted on real games, not chosen or taken from elsewhere. This section tells how, including the first attempt and what was wrong with it, because the mistakes taught as much as the fit.

## 8.1 The data and the target

The script `services/review/scripts/calibrate.py` reads public archives of rated rapid, blitz and daily games and keeps the games that carry a **reference accuracy** for each side, computed by a third party whose method is not published. That reference is the target: the fit makes our accuracy agree with it as closely as it can. Bullet is left out, because at that speed the clock decides more than the moves.

The script then searches every position of every game exactly as a review does (same engine, depth 18, two lines), so the fit sees the numbers a review would see. The searched positions are kept in a cache file, so trying a new formula on the same games costs no engine time.

The accuracy constants are found by weighted least squares (`scipy.optimize.least_squares`) on the difference between our accuracy and the reference, over every side of every game. The game-rating line is a weighted linear regression of each side's rating at the time on the opponent's rating and the accuracy gap.

## 8.2 The first fit (`fit-v1`), and what was wrong with it

The first version fitted 127 games of four players, split at random into 80 % to fit and 20 % held out. It reported 3.12 accuracy points of error on the held-out games, and 622 rating points for a game rating read from accuracy alone, too far off to show.

Two other shapes were tried on those games and not kept: fitting the slope $k$ of the win % curve as well lowered the error by only 0.1 points, and leaving Book moves out of the accuracy made it 0.3 points worse.

Looking closer showed two problems:

- **The held-out games were not new players.** A random split by game puts games of the same player on both sides, so the test measures how well the fit knows that player, not how well it would grade a stranger. Splitting by player instead raised the accuracy error from 3.1 to about 4.3 points.
- **The players sat at two levels.** Almost every game came from one player near 1500 or from players between 2400 and 3000. A fit can then be right at both levels and wrong everywhere between, and the average error hides it.

## 8.3 What changed for `fit-v2`

Three changes answer these problems, and the game rating of section 6 came out of the same work.

1. **Players at every level.** The games come from 18 players, chosen to cover the whole range: casual players under 1000, club players, national and international masters, and the strongest players in the world. Each gives about 30 recent games; one club player near 1500 gives 300.
2. **Each level weighs the same.** The players are put in seven rating bands (under 800, 800–1199, 1200–1599, 1600–1999, 2000–2399, 2400–2799, 2800 and up). Every game side is weighted by one over the number of sides in its band, so a band with many games does not decide the fit for the others.
3. **Each player is held out in turn.** The fit is run once per player, without any of that player's games, and measured on that player's games. The errors reported are these: how far the review is for a player it has never seen. A game between two of the players is counted once, and left out of the fit whenever either of them is the one held out. The constants installed are then fitted on all the games.

Two forms of the rating line were compared on the same held-out fits: $r_1$ fitted freely, and $r_1$ fixed at 1 (the opponent's rating taken as it is). Both were 153 rating points off overall. The fixed form did a little better at the two ends of the range and worse in the middle, where most players are, so the free form was kept.

## 8.4 The `fit-v2` constants and their errors (2026-12-08)

These are the constants `fit-v3` replaced. They stay here because section 8.5 is measured against them.

| Constant | `fit-v2` value |
|---|---|
| $a$, $b$, $c$ | 89.84, 0.0899, 16.60 (no rating slopes) |
| $w$ | 0.21 |
| $r_0,\ r_1,\ r_2$ | 71.8, 0.959, 8.54 |
| Games | 828 (1,656 sides, 18 players rated 173 to 3483 at the time) |
| Accuracy error, each player held out | 4.57 points per player per game (the starting constants: 6.15) |
| Game rating error, each player held out | 153 rating points |

What `fit-v2` showed:

- **The game rating works.** Reading it from the opponent's rating and the accuracy gap cut its error from 622 rating points (accuracy alone, `fit-v1`) to 153, for players the fit never saw. $r_1$ came out at 0.96: the opponent's rating carries almost all of it.
- **The accuracy is honest, not flattering.** 4.57 points is larger than `fit-v1`'s 3.12 because it is measured on players the fit never saw; with the starting constants it is 6.15.
- **Stronger players are graded more closely.** The accuracy error falls from about 8 points under 1200 to under 3 at 2800 and up. Weaker players' games swing more, and one swing moves the reference accuracy more than ours.
- **The weighted mean came back.** With players at every level, $w$ rose from 0 (in `fit-v1`) to 0.21.
- **The cap at 3200 stays.** About one side in eight is rated above it, at the fastest speeds. Raising the cap to 3500 made the error worse (157), because the line then overshoots at the top.

## 8.5 `fit-v3`: the curve follows the mover's rating (2026-12-11)

Six changes were tried on the same 828 games, each fitted and measured with each player held out, as above (`scripts/experiments.py`, cached searches, no engine time). `fit-v2` refitted there gives 4.57, as in section 8.4, so the numbers compare directly.

| Change | Accuracy error | Kept |
|---|---|---|
| None (`fit-v2`) | 4.57 | |
| Win % slope $k$ following the two players' mean rating | 4.53 | no |
| Win % slope $k$ following the mover's rating | 4.53 | no |
| Book moves scored 100 | 4.58 | no |
| The second of two blunders in a row weighed less | 4.57 | no (the fit put the weight back at 1) |
| $b$ following the mover's rating | 4.54 | no |
| **$b$ and $c$ following the mover's rating** | **4.20** | **yes** |

A win % curve that depends on rating barely moved the error and made 800–1199 worse (9.18), so the win % curve stays one for everyone. Moving the move-accuracy curve with the mover's rating did help, once its floor $c$ could move too. The fit gives a stronger player a little more for the same loss and a higher floor: the reference grades strong players' games more generously than one curve can. That is what the reference does, not a principle of chess, which is why it is fitted and not chosen.

## 8.6 The constants in use (`fit-v3`)

| Constant | Value |
|---|---|
| $k$ (win % slope, in the code) | 0.00368208 |
| $a$ | 87.39 |
| $b$, $s_b$ | 0.1031, 0.179 |
| $c$, $s_c$ | 19.33, 0.332 |
| $w$ | 0.19 |
| $r_0,\ r_1,\ r_2$ | 67.7, 0.961, 9.94 |
| Games | 828 (1,656 sides, 18 players rated 173 to 3483) |
| Accuracy error, each player held out | 4.20 points per player per game (`fit-v2`: 4.57) |
| Game rating error, each player held out | 157 rating points (`fit-v2`: 153) |

The full-precision values are in `calibration.json` (section 9.2). By rating band, with each player held out ("before" is `fit-v2`):

| Rating band | Sides | Accuracy error | Before | Game rating error | Before |
|---|---|---|---|---|---|
| under 800 | 91 | 6.52 | 7.27 | 151 | 149 |
| 800–1199 | 97 | 9.11 | 8.58 | 181 | 186 |
| 1200–1599 | 543 | 5.38 | 5.39 | 202 | 187 |
| 1600–1999 | 18 | 3.37 | 3.63 | 194 | 180 |
| 2000–2399 | 180 | 3.90 | 4.51 | 89 | 86 |
| 2400–2799 | 168 | 3.21 | 3.73 | 96 | 98 |
| 2800 and up | 559 | 2.25 | 2.95 | 151 | 153 |

What it costs: 800–1199 is half a point worse, and the game rating is 4 points worse overall (it is read from the accuracy gap, which now moves with both ratings). Every other band is closer.

The errors are per player and per game. They say how far one review may be from the reference; the average over many games is much closer than that.

# 9. Working on the method

This section is for a contributor who wants to improve the formulas. It assumes nothing but a clone of the repository, Docker, git and make; Node and pnpm are needed only for the app's checks.

## 9.1 Ground rules

- **Measure before you keep.** A change is kept only if the held-out error (section 8.3, point 3) drops, overall and without a large loss in any band. Report the error before and after, overall and by band.
- **Two copies, one behaviour.** The math lives in `services/review/src/service/grading.py` and in `apps/desktop/src/chess/grading.ts`. A change to one is made to the other in the same pull request; the golden cases (section 9.4) fail when they disagree.
- **A new method has a new name.** Every review records the `method` that computed it. A change to the formulas or the constants gets a new name (`fit-v4`, …) in `calibration.json`. Saved reviews keep their engine lines, so an older review is graded again by the current method the first time it is read: no migration is needed.
- **Scores leave the engine in White's view, once.** Turn them to the mover's view only inside the grading code, as it does today.
- **Chess rules are never written by hand.** Use python-chess [3] in the service and chess.js [4] in the app.

## 9.2 Map of the code

| What | Where |
|--------|------------|
| Win %, classes, accuracy, game rating, phases, opening (service) | `services/review/src/service/grading.py` |
| The same math (app) | `apps/desktop/src/chess/grading.ts` |
| The job that searches and grades a game | `services/review/src/service/worker.py` |
| A player's reviews summed up (Profile) | `services/review/src/service/stats.py` |
| Live accuracy on the Analysis page | `apps/desktop/src/features/analysis/useLiveReview.ts` |
| Review on this computer (server unreachable) | `apps/desktop/src/features/review/localReview.ts` |
| Constants: three copies, kept equal by tests | `contracts/fixtures/review/calibration.json`, `services/review/src/service/data/calibration.json`, `apps/desktop/src/chess/review-calibration.json` |
| Golden cases | `contracts/fixtures/review/cases.json` |
| Accuracy parity with the starting constants (six games) | `contracts/fixtures/review/accuracy-parity.json` |
| The openings table | `contracts/fixtures/openings/` (its `README.md` gives the source and licence) |
| The calibration | `services/review/scripts/calibrate.py` |
| Experiments on the cached games | `services/review/scripts/experiments.py` |
| Service tests | `services/review/tests/test_grading.py`, `test_calibrate.py` |
| App tests | `apps/desktop/src/chess/grading.test.ts` |
| The API | `contracts/openapi/review.yaml` |
| Engine settings; local and server reviews compared | `docs/ENGINE.md` |

## 9.3 Setting up

1. Clone the repository. Services run only in Docker: no Python is needed on the host.
2. Get the **calibration cache**: the engine searches of the 828 games, a 24 MB JSON file kept outside git. Ask the maintainer for it, or rebuild it with `calibrate.py` (section 9.5), which costs about four hours of engine time (about 3.5 games a minute). Put it at `data/raw/review-calibration-cache.json`.
3. Build the review toolchain image once, from the repository root:

```
docker build --target toolchain -t rg-toolchain/review services/review
```

## 9.4 Testing a change

**Step 1: the checks.** These run the formulas on the golden cases, the parity games and the unit tests, and keep the copies of the constants equal.

```
make check-svc S=review                                      # the service
cd apps/desktop && pnpm vitest run src/chess/grading.test.ts  # the app's copy
```

The golden cases (`cases.json`) give the engine lines of every position of eight short games, and the class and accuracy each move must get. They use the **starting constants** (method `default-v1`), not the fitted ones, so a refit never breaks them; a change to the shape of a formula or to a class rule does. Each case has a `note`. When a change alters a case on purpose, update its expected values and say why in its note. When you add a rule, add a case that shows it. The classes in the cases are decided by hand from the rules, never copied from the code's output.

**Step 2: measure the idea on the cached games.** `scripts/experiments.py` fits a variant of the formulas and measures it with each player held out, overall and by band, with no engine. To try an idea:

1. Add a variant name to the `choices` list in `main`, and describe it in the docstring.
2. Implement it in the script's `side_accuracies` (a game's accuracy under that variant), and give its extra parameters a starting point in `start_of`.
3. Run it beside `bc-mover`, which is `fit-v3` itself (`base` is `fit-v2`):

```
docker run --rm -u $(id -u):$(id -g) -v $PWD/services/review:/src -w /src \
  -v $PWD/data/raw:/data:ro -e HOME=/tmp -e UV_CACHE_DIR=/tmp/uv \
  -e UV_PROJECT_ENVIRONMENT=/tmp/venv rg-toolchain/review \
  uv run python scripts/experiments.py \
  --cache /data/review-calibration-cache.json bc-mover my-variant
```

Each variant prints one JSON line with its overall held-out error, its error by band and its fitted parameters. On the cache of December 2026, `base` gives 4.57 and `bc-mover` 4.20, the numbers of section 8.5. If you get other numbers, your cache or your checkout differs.

**Step 3: refit.** Once a variant wins, move it into `grading.py` and `grading.ts`, then refit every constant with `calibrate.py` on the cached games only (`--cached`: no archive, no engine):

```
docker run --rm -u $(id -u):$(id -g) -v $PWD/services/review:/src -w /src \
  -v $PWD/data/raw:/data -e HOME=/tmp -e UV_CACHE_DIR=/tmp/uv \
  -e UV_PROJECT_ENVIRONMENT=/tmp/venv rg-toolchain/review \
  uv run python scripts/calibrate.py --cached \
  --cache /data/review-calibration-cache.json --out /src/calibration.json \
  <the usernames listed in calibration.json under fit.accounts>
```

**Step 4: ship.** Before opening the pull request:

- [ ] Give the method a new name in the new `calibration.json`, and copy the file to the three places of section 9.2 (the tests check that they are equal).
- [ ] `make check-svc S=review` and `pnpm check` in `apps/desktop` pass.
- [ ] The pull request shows the held-out error before and after, overall and by band, and the game rating error.
- [ ] This document gets a new subsection in section 8 (what was tried, what was kept, the numbers), new constants in section 8.6 and in every number that depends on them (sections 5.1, 5.2, 6 and 7, the appendix). `docs/ENGINE.md` gets the new constants. Rebuild the PDFs (section 9.7).
- [ ] The French version gets the same changes.

## 9.5 Adding games to the calibration

More players in the thin bands (section 10.1) is the surest gain. Start the stack (`make up`), then, from the repository root:

```
docker run --rm -u $(id -u):$(id -g) -v $PWD/services/review:/src -w /src \
  -v $PWD/data/raw:/data -e HOME=/tmp -e UV_CACHE_DIR=/tmp/uv \
  -e UV_PROJECT_ENVIRONMENT=/tmp/venv --add-host host.docker.internal:host-gateway \
  rg-toolchain/review uv run python scripts/calibrate.py \
  --analysis http://host.docker.internal:8084 \
  --cache /data/review-calibration-cache.json --out /src/calibration.json \
  --per-user 30 <the usernames of fit.accounts> new-player-1 new-player-2:100
```

`name:count` takes that many games from one player. Only games missing from the cache cost engine time. Pick players whose rating puts them in the thinnest bands; the script keeps only games that carry a reference accuracy for both sides.

## 9.6 How to judge a result

- The **overall held-out error** must drop. A drop under about 0.05 points is within the noise of 828 games.
- **No band should get much worse.** The bands weigh the same in the fit, but a gain at 2800 and up paid for by 800–1199 is not a gain for most players.
- The **game rating error** should not rise by more than a few points.
- **Look at the classes too.** The fit measures accuracy only. When a change touches the classes, review a few games by hand and count each class before and after.

## 9.7 Building the PDFs

The PDFs are built from the Markdown with pandoc and Typst, in Docker, with the template `docs/review/pdf/template.typ`. From the repository root:

```
docs/review/pdf/build.sh
```

It writes `game-review-method.pdf` and `game-review-method.fr.pdf` beside their Markdown. Commit them with the Markdown they come from.

# 10. Known limits and open problems

## 10.1 What is still inaccurate

| Limit | What it does | Where to start |
|------|----------|----------|
| **Thin rating bands** | 1600–1999 has 18 sides and 800–1199 has 97; 800–1199 is the least accurate band (9.11 points). | Add players there (section 9.5) and refit. The surest gain. |
| **The game rating** | 157 rating points off for a player the fit never saw, 202 at 1200–1599. It needs the opponent's rating and is capped at 3200. | Try other inputs in the regression (the number of moves, the speed), measured with each player held out. |
| **One win % curve for every player** | A +2 position is far easier to convert at 2400 than at 800; a slope that follows the ratings did not help (section 8.5). | Stockfish's own win/draw/loss estimate. It needs a new search of the games: the cache has none. |
| **Depth 18** | Tactics deeper than about nine moves each are out of sight; a sacrifice whose point lies deeper is graded as the engine sees it at depth 18. | Measure the error at depth 20–22 on part of the games; keep the cheapest depth that helps. |
| **Two lines** | Great looks only at the second-best move; a third line would tell an only move from one of two good ones more surely. | Search three lines on part of the games and compare the Great moves found. |
| **The sacrifice test is local** | "Left to be taken" judges a piece by who attacks and defends it, not by a full exchange calculation, so it misses a rare offer and counts a rare false one. | A static exchange evaluation over every capture on the square. |
| **The classes are not calibrated** | The fit targets accuracy only. The class thresholds (2, 5, 10, 20 points; the Great and Brilliant conditions) are set by hand. | Collect reference classes for the calibration games and measure agreement class by class. |
| **The server and the app differ a little** | 0.1 to 1.3 accuracy points on two measured games; about one move in ten changes class. | A fresh hash for each game on the server, or one engine process per game. |
| **Chess960** | Chess960 games are not reviewed. | The engine already searches them; the grading needs the Chess960 castling rules (chessops in the app, python-chess in the service). |
| **Time use** | Not graded: the clock comments of imported games are not read. | Read `%clk` and show time per move and time trouble beside the classes. |
| **The target** | The reference accuracy is a third party's unpublished method; the fit can only come close to it, and inherits its choices. | Keep the target, and measure agreement on the classes as well (above). |

## 10.2 Decisions taken

- **A pawn move can be Brilliant** (2026-12-15). Earlier versions of this document said a pawn move never is, while both copies of the code let a pawn move be Brilliant when it leaves a piece to be taken. The code's rule was kept, and section 4.5 now says so: a pawn move is never an accepted sacrifice, but it can be the offer of a piece left to be taken.

# References

[1] The Stockfish developers. *Stockfish 19*, an open-source UCI chess engine, GPL-3.0. <https://stockfishchess.org>; source at <https://github.com/official-stockfish/Stockfish>.

[2] S. Meyer-Kahlen and R. Huber. *The Universal Chess Interface (UCI) protocol*, 2000 and later revisions. The protocol the app and the `analysis` service speak to Stockfish.

[3] N. Fiekas. *python-chess: a chess library for Python*. <https://python-chess.readthedocs.io>.

[4] J. Hlywa. *chess.js: a TypeScript chess library*. <https://github.com/jhlywa/chess.js>.

[5] A. E. Elo. *The Rating of Chessplayers, Past and Present*. Arco, New York, 1978.

[6] FIDE. *Laws of Chess*, FIDE Handbook E.01, articles 5 and 9: the end of the game, the threefold and fivefold repetitions, the 50- and 75-move rules. <https://handbook.fide.com>.

[7] The openings table used for Book moves and opening names, CC0. Its source and pinned commit: `contracts/fixtures/openings/README.md` and `SOURCE_COMMIT` in this repository.

[8] Royale Gambit Ultimate. `docs/ENGINE.md` (engine settings, the formulas in short, local and server reviews compared) and `docs/DECISIONS.md` (ADR-08: where the review runs and how its two copies are kept equal).

# Appendix: every constant and where it lives

| Constant | Value | Where |
|-------|-----------|-------|
| Depth, lines | 18, 2 | `calibration.json` (`depth`, `multipv`) |
| Score clamp, mate value | ±1000 cp | `CEILING` in `grading.py`; `scoreCp` in `grading.ts` |
| $k$ | 0.00368208 | `win_pct`, `winPct` |
| Class bands | 2, 5, 10, 20 | `_band`, `band` |
| Mate thresholds | ±10.00, ±7.00 | `_mate_class`, `mateClass` |
| Book: largest loss | 10 | `grade` |
| Miss: smallest loss | 10 | `grade` |
| Great | $w_{\text{before}} - w_{\text{second}} \ge 10$, $w_{\text{second}} \le 50$, $w_{\text{after}} \ge 30$ | `grade` |
| Brilliant | $w_{\text{after}} \ge 50$, $w_{\text{second}} < 90$; left to be taken: $w_{\text{before}} < 80$, $w_{\text{after}} \ge 55$, at least 2 left | `grade`, `_sacrifice`, `_left_to_take` |
| Piece values | 1, 3, 3, 5, 9 | `VALUES` |
| $a$, $b$, $c$, $w$, $s_b$, $s_c$ | 87.39, 0.1031, 19.33, 0.19, 0.179, 0.332 | `calibration.json` (`accuracy`) |
| Window size, weight bounds | 2 to 8 positions; 0.5 to 12 | `side_accuracies`, `sideAccuracies` |
| $r_0$, $r_1$, $r_2$ | 67.7, 0.961, 9.94 | `calibration.json` (`rating`) |
| Game rating rounding and bounds | to 50; 100 to 3200 | `game_rating`, `gameRating` |
| Phases | 6 pieces or fewer; the first 10 moves with more than 10 pieces | `phase` |
| Opening search | the first 40 moves | `opening_of` |
