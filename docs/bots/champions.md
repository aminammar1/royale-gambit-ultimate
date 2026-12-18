# The champion bots: ratings and how they play

Research for v1.3 (M10), done 2026-12-15. Each of the ten champions has two bots: **as a kid** and **at his peak**. The ratings below set the strength of the app's Stockfish for each bot (see *Strength* below).

## How the ratings were chosen
- **Peak:** the highest rating on an official FIDE list.
- **Kid:** the youngest age with a published rating: a FIDE list where there is one, otherwise the player's national rating. Tal and Karpov have no rating from before they were adults (Elo lists start in 1970), so their kid bots use a Soviet sports category. The Elo for that category is an **estimate** and is marked as one.
- **Sources:** FIDE's rating history (`ratings.fide.com`, lists from 2003 on), OlimpBase's copies of the FIDE lists from 1971 to 2001, the USCF list of May 1956, and the Norwegian rating as ChessBase and Wikipedia report it.

| No. | Champion | Title | Kid: age, when | Kid rating | Kid source | Peak rating | Peak list |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Mikhail Tal | 1960 | 13, 1950 | ~1800 (estimate) | Soviet first category, won after the 1950 Riga championship quarter-final (12½/13) | 2705 | Jan 1980 |
| 2 | Bobby Fischer | 1972 | 13, May 1956 | 1726 | USCF national list, 20 May 1956 | 2785 | Jul 1972 |
| 3 | Anatoly Karpov | 1975 | 11, 1962 | ~2100 (estimate) | Soviet candidate master at 11 | 2780 | Jul 1994 |
| 4 | Garry Kasparov | 1985 | 16, Jul 1979 | 2545 | first FIDE list after Banja Luka 1979 | 2851 | Jul 1999 |
| 5 | Vladimir Kramnik | 2000 | 14, Jul 1989 | 2490 | first FIDE list | 2817 | Oct 2016 |
| 6 | Viswanathan Anand | 2007 | 14, Jan 1984 | 2285 | first FIDE list | 2817 | Mar 2011 |
| 7 | Magnus Carlsen | 2013 | 9, Jun 2000 | 904 | Norwegian rating (FIDE: 2064 at 10, Apr 2001) | 2882 | May 2014 |
| 8 | Ding Liren | 2023 | 11, Jan 2004 | 2230 | first FIDE list | 2816 | Nov 2018 |
| 9 | Gukesh D | 2024 | 7, Aug 2013 | 1291 | first FIDE list | 2794 | Oct 2024 |
| 10 | Javokhir Sindarov | 2026 | 7, Sep 2013 | 1896 | first FIDE list | 2782 | Oct 2026 |

**Choices to confirm:**
- **Kasparov's kid is 16.** That is his first rating. The younger alternative is 13, when he won the Soviet junior championship (1976), but that would need an estimated rating (about 2300).
- **Carlsen's kid uses the Norwegian 904, not FIDE.** It gives the roster its weakest bot. His first FIDE rating, 2064 at 10, is the alternative.
- **The two Soviet estimates:** first category is taken as 1800 and candidate master as 2100, the low ends of the usual Elo ranges. These conversions are rough, not exact.

## Strength
- **1320 and up** (every peak bot and eight kid bots): `UCI_LimitStrength true` and `UCI_Elo` set to the rating. Stockfish 19 accepts 1320 to 3190. Its Elo scale is fitted to engine games at 120 s + 1 s, not to FIDE, so a bot's rating is approximate.
- **Below 1320** (Carlsen 904 and Gukesh 1291): `Skill Level 0` with a node limit, plus a share of moves played at random (a child's oversights), set so each bot scores against `UCI_Elo 1320` as the rating gap predicts. A node limit alone does not weaken it: at Skill Level 0 Stockfish picks its move once depth 1 is done, so 400 and 3,000 nodes play almost the same moves (both about 1300 when measured). Fitted below: Carlsen plays 12% of his moves at random, Gukesh none.
- **Speed:** one thread, and the move waits a human-like time that depends on the clock and the position. The bots never use the player's time.
- **Openings:** each bot opens as its champion did, from a short repertoire of the openings the champion is known for (a few lines each, checked by chess.js). After that, the engine plays.

## Measured strength (2026-12-16)
Each bot played engine matches with the app's own code (`apps/desktop/scripts/bot-strength.mjs`): his book, his request to the `bot` slot, one thread and 64 MB, as the Rust core sets them. Every move was legal.

**What the reference is.** Stockfish's `UCI_Elo` is defined by its developers' fit of Skill levels against versions of the Stash engine rated by CCRL Blitz, at 120 s + 1 s ([commit a08b8d4](https://github.com/vondele/Stockfish/commit/a08b8d4e9711c2), PR 4341). Their own check: Elo 2721 against Stash 21 (rated 2561 in the fit) gave +150 ± 70, as the 160-point gap predicts. They give the scale as right within about ±100 of CCRL. At a Skill level, Stockfish picks its move once depth 1 + level is done (depth 12 for 2882) and keeps that move however long it then searches. So a reference that reaches that depth plays as it did in the fit.

**Bots rated 1320 and up:** each played Stockfish at 100 below and 100 above his rating, 30 games against each, at 500 ms a move for both sides. That's near the app's shortest wait (400 ms to 3 s), so it's the bots' hardest case. Every game reached the pick depth: the top bots' median depth per game was 12 to 15. The interval is 95%.

| Bot | Target | Games (W-D-L) | Measured | Gap |
| --- | --- | --- | --- | --- |
| Carlsen, peak | 2882 | 24-16-20 | 2907 ± 92 | +25 |
| Kasparov, peak | 2851 | 15-19-26 | 2781 ± 93 | −70 |
| Anand, peak | 2817 | 23-19-18 | 2848 ± 92 | +31 |
| Kramnik, peak | 2817 | 19-17-24 | 2786 ± 92 | −31 |
| Ding, peak | 2816 | 21-19-20 | 2822 ± 92 | +6 |
| Gukesh, peak | 2794 | 20-19-21 | 2788 ± 92 | −6 |
| Fischer, peak | 2785 | 22-18-20 | 2798 ± 92 | +13 |
| Sindarov, peak | 2782 | 18-17-25 | 2738 ± 92 | −44 |
| Karpov, peak | 2780 | 22-16-22 | 2780 ± 92 | 0 |
| Tal, peak | 2705 | 18-22-20 | 2692 ± 92 | −13 |
| Kasparov, 16 | 2545 | 22-19-19 | 2564 ± 92 | +19 |
| Kramnik, 14 | 2490 | 20-14-26 | 2452 ± 92 | −38 |
| Anand, 14 | 2285 | 27-6-27 | 2285 ± 92 | 0 |
| Ding, 11 | 2230 | 26-9-25 | 2236 ± 92 | +6 |
| Karpov, 11 | ~2100 | 24-6-30 | 2062 ± 92 | −38 |
| Sindarov, 7 | 1896 | 20-12-28 | 1845 ± 92 | −51 |
| Tal, 13 | ~1800 | 23-8-29 | 1762 ± 92 | −38 |
| Fischer, 13 | 1726 | 26-3-31 | 1695 ± 92 | −31 |

All 18 are inside their interval. The mean gap is −14 and the spread of the gaps is 28, about what 60 games' noise gives.

**Bots below 1320,** against Stockfish's floor (`UCI_Elo` 1320, a fixed 100 ms a move; it picks at depth 1):

| Bot | Setting | Games | Score | Measured | Target |
| --- | --- | --- | --- | --- | --- |
| Carlsen, 9 (before) | Skill 0, 400 nodes | 40 | 46% | ~1294 | 904 |
| Gukesh, 7 (before) | Skill 0, 3,000 nodes | 40 | 49% | ~1311 | 1291 |
| Carlsen, 9 | Skill 0, 400 nodes, 12% random | 400 | 8.9% | 915 (866 to 968) | 904 |
| Gukesh, 7 | Skill 0, 3,000 nodes | 400 | 43.1% | 1272 (1238 to 1305) | 1291 |

The share of random moves was fitted on 1,500 games: 6% gives −225, 9% gives −308, 12% gives −363, 15% gives −478. The two kids played each other too. Carlsen scored 11.5% in 200 games (−354, from −446 to −290), where the ratings predict −387.

**Order:** kid Carlsen (915) < kid Gukesh (1272) < 1320 < kid Fischer (1695) < kid Tal < kid Sindarov < kid Karpov < kid Ding < kid Anand < kid Kramnik < kid Kasparov < the peaks. Among the peaks (2705 to 2882, often under 30 apart) the order cannot be told apart in fewer than thousands of games. Their measured ratings agree with the targets but do not rank them.

**What this does not prove.** These are engine Elo on the CCRL Blitz scale, not FIDE. No engine match measures a human rating. An engine at a Skill level also errs differently from a person: mostly near-perfect moves, with now and then a move chosen among the four best that loses up to about a pawn. A person rated 2882 rarely makes those slips but plays many small inaccuracies. The fit dates from January 2023, and Stockfish 19 searches better at a given depth. The table above checks Stockfish 19 against its own levels, not against Stash. Repeating the gauntlet against the rated Stash versions would check the scale itself. Only games against people show whether a bot feels its rating.

## Sources
- FIDE rating history: `https://ratings.fide.com/a_chart_data.phtml?event=<FIDE id>&period=0` (Carlsen 1503014, Ding 8603677, Gukesh 46616543, Sindarov 14205483, Anand 5000017, Kramnik 4101588).
- OlimpBase FIDE histories, 1971 to 2001: `https://www.olimpbase.org/Elo/player/<Name>.html` (Kasparov, Karpov, Kramnik, Anand, Carlsen).
- Peaks: Wikipedia, "List of chess players by peak FIDE rating".
- Fischer's 1726: Chess.com, "The First USCF National Rating Lists".
- Carlsen's 904: ChessBase, "26 years ago: Carlsen's first steps in tournament chess".
- Tal's first category: Tal's memoir and Hilary Thomas's biography, as chessgames.com collects them. Karpov's candidate master at 11: ChessBase, "Happy Birthday! Anatoly Karpov turns sixty".
