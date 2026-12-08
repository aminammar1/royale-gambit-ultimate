---
title: "How Royale Gambit grades a game"
subtitle: "The game review: winning chances, move classes, accuracy and game rating"
date: "December 2026 · method caps-fit-v1"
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

With the constants this version uses (section 6):

| Loss $\ell$ | 0 | 2 | 5 | 10 | 20 | 40 |
|---|---|---|---|---|---|---|
| Accuracy $A$ | 100 | 98.0 | 73.2 | 48.9 | 30.4 | 24.5 |

The exponential shape is deliberate. The step from a perfect move to a slightly worse one is the step that separates strong play from good play, so it should cost the most. Beyond a certain loss the position is changed anyway, and losing more says little more about the player.

## 4.2 The accuracy of a game

A game's accuracy is not the plain average of its moves. Two things are corrected.

**Quiet stretches count less, sharp ones more.** In a dead-level position nearly every move keeps the balance, so a long quiet stretch would inflate the average. Each move is weighted by how much the game was swinging around it. With $P$ the number of positions and the window size

$$
s = \operatorname{clamp}\!\left(\left\lfloor \tfrac{P - 1}{10} \right\rfloor,\; 2,\; 8\right),
$$

the review slides a window of $s$ positions along the White win % series. The weight of a move is the standard deviation of the win % in its window, kept between 0.5 and 12:

$$
v_i = \operatorname{clamp}_{[0.5,\;12]}\!\left(\sigma\big(W_{i},\dots,W_{i+s-1}\big)\right).
$$

The first moves, which have no full window behind them, take the first window's weight. The volatility-weighted mean of a player's moves $i$ is then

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

With the current constants $w = 0$ (section 6): only the harmonic mean counts. The weighted mean stays in the formula because a fit on a wider set of games may bring it back.

It is shown with one decimal. A player with no move in the game (a game that ends before their first turn) has no accuracy.

# 5. Game rating

The game rating estimates the rating of a player who would play this game at this accuracy. It is a straight line fitted on rated games (section 6), on the accuracy and the number of the player's moves $m$:

$$
R = r_0 + r_1 \cdot \text{Accuracy} + r_2 \cdot \ln m,
$$

rounded to the nearest 50 and kept between 100 and 3200. **Not shown yet:** the current fit is too far off to print (section 6). The logarithm lets a long game carry a little more weight than a short one without letting length decide. It is shown as an estimate: one game is a small sample, and the same player's game ratings scatter by a few hundred points.

# 6. Calibration

The constants $a$, $b$, $c$, $w$ and $r_0$, $r_1$, $r_2$ are fitted, not chosen. The script `services/review/scripts/calibrate.py` does it in five steps:

1. It reads public archives of rated rapid, blitz and daily games, from players across a wide rating range, keeping the games that carry a reference accuracy for each side. Bullet is left out: at that speed the clock decides more than the moves.
2. It searches every position of every game exactly as a review does (same engine, depth 18, two lines).
3. It splits the games at random, 80 % to fit and 20 % held out.
4. On the 80 %, it finds the $a, b, c, w$ that minimise the squared difference between the review's accuracy and the reference accuracy (non-linear least squares, from the starting point $a = 103.17$, $b = 0.0435$, $c = -2.17$, $w = 0.5$), then fits the rating line by ordinary least squares.
5. On the held-out 20 %, it measures the mean absolute error of both.

The current constants:

| Constant | Value |
|---|---|
| $a$ | 97.114 |
| $b$ | 0.1365 |
| $c$ | 24.099 |
| $w$ | 0 (the harmonic mean alone) |
| $r_0,\ r_1,\ r_2$ | not used yet (see below) |
| Games | 127 (26 held out) |
| Accuracy error, held out | 3.12 points per player per game (starting constants: 6.20) |
| Game rating error, held out | 622 (too far: the game rating is not shown yet) rating points |

The games come from four players rated between 842 and 3071 at the time. Three findings shaped the constants:

- **$w$ came out at 0.** The best fit uses the harmonic mean alone: how a game is judged depends mostly on its worst moves.
- **$c$ is positive, about 24.** A move's accuracy never falls below about 24, however much it loses; the harmonic mean already punishes a bad move hard, and a floor at 0 would punish it twice.
- **Two other shapes were tried and not kept.** Fitting the slope $k$ of the win % curve as well lowered the error by only 0.1 points; leaving Book moves out of the accuracy made it 0.3 points worse.

The game-rating line did not fit: on the held-out games it was 622 rating points off on average, because accuracy alone tells a 1500 player's good day from a 2500 player's ordinary one poorly. The game rating stays hidden until a fit on more players, spread evenly over ratings, does better.

The errors are per player and per game. They say how far one review may be from the reference; the average over many games is much closer than that.

# 7. A worked example

White is at +0.50 and plays a move after which the engine says −1.20.

- Before: $W(+50) = 54.6$, White's win %.
- After: $W(-120) = 39.1$.
- Loss: $\ell = 54.6 - 39.1 = 15.5$ points, between 10 and 20: a **Mistake**.
- Move accuracy: $A(15.5) = a \cdot e^{-15.5\,b} + c = $ 35.9.

Had the engine's second line been −3.00 for White ($W = 24.9$) while the best kept +0.50, the best move would have been the only good one: $54.6 - 24.9 = 29.7 \ge 10$. Playing it would have been **Great**.

# 8. Limits, and where to take it next

The method is honest about what it does not know.

- **One curve for every player.** The win % curve is the same at 800 and at 2400, but a +2 position is far easier to win at 2400. A curve that depends on the players' ratings would grade a beginner's slip more kindly and a master's more strictly.
- **Depth 18.** Deep tactics, past about nine moves each, are out of sight. A sacrifice whose point lies deeper is graded as the engine sees it at depth 18.
- **Two lines.** Great looks only at the second-best move. A third line would tell an only move from one of two good ones more surely.
- **The sacrifice test is local.** "Left to be taken" judges the piece by who attacks and defends it, not by a full exchange calculation. A static exchange evaluation over every capture on the square would catch the rare offer it misses and drop the rare one it wrongly counts.
- **The reference set.** The fit is as good as the games it is fitted on. More games, spread more evenly over ratings, will tighten both errors; the held-out error is the number to watch.
- **What is not graded yet:** phases of the game (opening, middlegame, endgame accuracy), time use, and written comments on each moment.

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
