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
- **Below 1320** (Carlsen 904 and Gukesh 1291): `Skill Level 0` plus a node limit per move, set so each bot scores against `UCI_Elo 1320` as the rating gap predicts. The limits are fitted by bot-against-bot matches, and the result is written here.
- **Speed:** one thread, and the move waits a human-like time that depends on the clock and the position. The bots never use the player's time.
- **Openings:** each bot opens as its champion did, from a short repertoire of the openings the champion is known for (a few lines each, checked by chess.js). After that, the engine plays.

## Sources
- FIDE rating history: `https://ratings.fide.com/a_chart_data.phtml?event=<FIDE id>&period=0` (Carlsen 1503014, Ding 8603677, Gukesh 46616543, Sindarov 14205483, Anand 5000017, Kramnik 4101588).
- OlimpBase FIDE histories, 1971 to 2001: `https://www.olimpbase.org/Elo/player/<Name>.html` (Kasparov, Karpov, Kramnik, Anand, Carlsen).
- Peaks: Wikipedia, "List of chess players by peak FIDE rating".
- Fischer's 1726: Chess.com, "The First USCF National Rating Lists".
- Carlsen's 904: ChessBase, "26 years ago: Carlsen's first steps in tournament chess".
- Tal's first category: Tal's memoir and Hilary Thomas's biography, as chessgames.com collects them. Karpov's candidate master at 11: ChessBase, "Happy Birthday! Anatoly Karpov turns sixty".
