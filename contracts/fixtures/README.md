# Golden fixtures

Shared test data for every chess implementation (chess.js, python-chess, the Go library). Verified with python-chess when added.

- `perft.json`: legal-move tree sizes per depth for six standard positions.
- `pgn/opera-game.pgn`: Morphy's Opera Game. Ends in checkmate; final FEN `1n1Rkb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2K5 b k - 1 17`.
- `pgn/rules-tour.pgn`: en passant (`exd6`), `O-O`, underpromotion (`cxd8=N`), `O-O-O`. Final FEN `r1br2k1/5pp1/p1nb1n1p/4p3/2p5/2NPBN2/PPPQ1PPP/2KR3R b - - 1 12`.
- `uci/info-lines.json`: UCI `info` and `bestmove` parsing, with scores turned to White's view. Used by the `analysis` service (M4) and the desktop engine manager (M3).
- `review/`: `cases.json`, one golden case per review rule (classes, per-move and per-side accuracy); `lichess-accuracy.json`, six real Lichess games and the accuracy lila gave them, which `lichess-v1` must match; `keys.json`, game keys; `calibration.json`, the accuracy and game-rating constants the service uses (lila's until fitted to Chess.com games by `services/review/scripts/calibrate.py`).
- `puzzles/sample.csv`: five hand-made puzzles in the Lichess CSV format (back-rank mates, one with a second mate and one with a mating underpromotion, a fork, a mate in two), checked with python-chess. `puzzles/rating.json`: Glicko-1 updates computed in Python, with Glickman's published example.
