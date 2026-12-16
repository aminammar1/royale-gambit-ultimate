"""Measures changes to the accuracy method on the cached calibration games, before any of them
goes into the review (docs/review/game-review-method.md §9.4).

Each variant is fitted and then measured with each player in turn left out of the fit, the same
held-out error as `calibrate.py` reports. No engine time: the searches come from the cache
`calibrate.py` keeps. Variants:

- `base`: the method before fit-v3 (fit-v2), refitted here, to compare against.
- `k-avg`, `k-mover`: the win% curve's slope depends on rating, k = k0 * (1 + k1 * (R - 1500) /
  1000), R the two players' mean rating, or the mover's own.
- `book100`: book moves score 100.
- `damp`: the second of two blunders in a row by one side weighs d (fitted) in both means.
- `b-mover`, `bc-mover`: the move-accuracy curve depends on the mover's rating, b (and c) times
  (1 + s * (R - 1500) / 1000), the slopes fitted. `bc-mover` became fit-v3.

Run it in the review toolchain, the cache mounted at /data:

    uv run python scripts/experiments.py --cache /data/review-calibration-cache.json base k-avg
"""

import argparse
import io
import json
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import chess
import chess.pgn
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from scipy.optimize import least_squares

from service import grading

K = 0.00368208
DEFAULT = [103.1668100711649, 0.04354415386753951, -2.166924740191411, 0.5]
EDGES = (800, 1200, 1600, 2000, 2400, 2800)


def band(rating: float) -> str:
    low = None
    for edge in EDGES:
        if rating < edge:
            return f"under {edge}" if low is None else f"{low}-{edge - 1}"
        low = edge
    return f"{EDGES[-1]}+"


@dataclass
class Game:
    cps: np.ndarray  # White-view centipawns of every position, the start included, kept to ±1000
    white_first: bool
    book: np.ndarray  # per move: graded Book by the review
    ratings: tuple[int, int]
    reference: tuple[float, float]
    account: str
    accounts: list[str]


def load(cache: Path, accounts: list[str]) -> list[Game]:
    raw: dict[str, Any] = json.loads(cache.read_text())
    table = grading.openings()
    listed = set(accounts)
    games = []
    for entry in raw.values():
        g, positions = entry["game"], entry["positions"]
        pgn = chess.pgn.read_game(io.StringIO(g["pgn"]))
        assert pgn is not None
        board = pgn.board()
        white_first = board.turn == chess.WHITE
        moves = list(pgn.mainline_moves())
        drawn_at = len(moves) if pgn.headers.get("Result") == "1/2-1/2" else None
        cps, book, in_book = [], [], True
        for i, move in enumerate([*moves, None]):
            lines = [grading.Line(ln["score"], ln["pv"]) for ln in positions[i]]
            cps.append(grading.score_cp(grading.position_score(lines, board, i == drawn_at)))
            if move is not None:
                board.push(move)
                # The review's Book: still in book, the position named, and no big loss.
                in_book = in_book and board.epd() in table
                book.append(in_book)
        players = [g[side]["username"].lower() for side in ("white", "black")]
        owners = [a for a in accounts if a in players]
        if not owners:
            continue
        games.append(
            Game(
                cps=np.array(cps, dtype=float),
                white_first=white_first,
                book=np.array(book, dtype=bool),
                ratings=(g["white"]["rating"], g["black"]["rating"]),
                reference=(g["accuracies"]["white"], g["accuracies"]["black"]),
                account=owners[0],
                accounts=sorted(set(players) & listed),
            )
        )
    return games


def win(cps: np.ndarray, k: float | np.ndarray) -> np.ndarray:
    return 100 / (1 + np.exp(-k * cps))


def side_accuracies(game: Game, variant: str, x: np.ndarray) -> tuple[float | None, float | None]:
    a, b, c, w = x[:4]
    extra = x[4:]
    if variant.startswith("k-"):
        k1 = extra[0]
        mean = sum(game.ratings) / 2
        k_avg = K * max(0.2, 1 + k1 * (mean - 1500) / 1000)
        k_side = [K * max(0.2, 1 + k1 * (r - 1500) / 1000) for r in game.ratings]
    else:
        k_avg = K
        k_side = [K, K]
    wps = win(game.cps, k_avg)
    n = len(wps)
    if n < 2:
        return None, None
    size = max(2, min(8, (n - 1) // 10))
    if n >= size:
        stds = sliding_window_view(wps, size).std(axis=1)
        stds = np.concatenate([np.repeat(np.std(wps[:size]), size - 2), stds])
    else:
        stds = np.array([np.std(wps)])
    weights = np.clip(stds, 0.5, 12.0)[: n - 1]
    index = np.arange(n - 1)
    white_moves = (index % 2 == 0) == game.white_first
    out: list[float | None] = []
    for side, white in enumerate((True, False)):
        mine = white_moves if white else ~white_moves
        if not mine.any():
            out.append(None)
            continue
        own = win(game.cps, k_side[side]) if variant == "k-mover" else wps
        before = own[:-1] if white else 100 - own[:-1]
        after = own[1:] if white else 100 - own[1:]
        loss = before - after
        r = game.ratings[side]
        bb, cc = b, c
        if variant in ("b-mover", "bc-mover"):
            bb = b * max(0.2, 1 + extra[0] * (r - 1500) / 1000)
        if variant == "bc-mover":
            cc = c * max(0.0, 1 + extra[1] * (r - 1500) / 1000)
        acc = np.where(loss <= 0, 100.0, np.clip(a * np.exp(-bb * loss) + cc, 0, 100))
        wt = weights.copy()
        if variant == "book100":
            acc = np.where(game.book, 100.0, acc)
        if variant == "damp":
            blunder = (loss >= 20) & mine
            again = np.zeros_like(blunder)
            again[2:] = blunder[2:] & blunder[:-2]
            wt = np.where(again, wt * extra[0], wt)
        acc, wt = acc[mine], wt[mine]
        damp = np.ones_like(acc) if variant != "damp" else wt / weights[mine]
        weighted = float(np.sum(acc * wt) / np.sum(wt))
        harmonic = float(np.sum(damp) / np.sum(damp / np.maximum(1.0, acc)))
        out.append(w * weighted + (1 - w) * harmonic)
    return out[0], out[1]


def start_of(variant: str) -> tuple[list[float], tuple[list[float], list[float]]]:
    lo, hi = [1.0, 1e-4, -50.0, 0.0], [300.0, 1.0, 50.0, 1.0]
    if variant.startswith("k-"):
        return [*DEFAULT, 0.0], ([*lo, -0.8], [*hi, 2.0])
    if variant == "damp":
        return [*DEFAULT, 0.5], ([*lo, 0.0], [*hi, 1.0])
    if variant == "b-mover":
        return [*DEFAULT, 0.0], ([*lo, -0.8], [*hi, 2.0])
    if variant == "bc-mover":
        return [*DEFAULT, 0.0, 0.0], ([*lo, -0.8, -1.0], [*hi, 2.0, 2.0])
    return DEFAULT, (lo, hi)


def residuals(x: np.ndarray, games: list[Game], variant: str, weights: np.ndarray) -> np.ndarray:
    out = []
    for g in games:
        for mine, theirs in zip(side_accuracies(g, variant, x), g.reference, strict=True):
            if mine is not None:
                out.append(mine - theirs)
    return np.array(out) * np.sqrt(weights)


def side_weights(games: list[Game]) -> np.ndarray:
    bands = [
        band(r)
        for g in games
        for r, acc in zip(g.ratings, side_accuracies(g, "base", np.array(DEFAULT)), strict=True)
        if acc is not None
    ]
    count: dict[str, int] = defaultdict(int)
    for b in bands:
        count[b] += 1
    return np.array([len(bands) / (len(count) * count[b]) for b in bands])


def fit(games: list[Game], variant: str) -> np.ndarray:
    start, bounds = start_of(variant)
    found = least_squares(
        residuals, start, args=(games, variant, side_weights(games)), bounds=bounds
    )
    return found.x


def fold(args: tuple[list[Game], list[Game], str]) -> list[tuple[str, float]]:
    train, test, variant = args
    x = fit(train, variant)
    errs = []
    for g in test:
        for got, want, own in zip(
            side_accuracies(g, variant, x), g.reference, g.ratings, strict=True
        ):
            if got is not None:
                errs.append((band(own), abs(got - want)))
    return errs


def measure(games: list[Game], variant: str) -> dict[str, Any]:
    players = sorted({g.account for g in games})
    folds = [
        ([g for g in games if p not in g.accounts], [g for g in games if g.account == p], variant)
        for p in players
    ]
    with ProcessPoolExecutor() as pool:
        errs = [e for part in pool.map(fold, folds) for e in part]
    by_band: dict[str, list[float]] = defaultdict(list)
    for b, e in errs:
        by_band[b].append(e)
    order = [band(e - 1) for e in EDGES] + [band(EDGES[-1])]
    x = fit(games, variant)
    return {
        "variant": variant,
        "constants": [round(float(v), 6) for v in x],
        "accuracy_mae": round(float(np.mean([e for _, e in errs])), 2),
        "bands": {b: round(float(np.mean(by_band[b])), 2) for b in order if by_band[b]},
    }


def self_check(games: list[Game]) -> None:
    """The numpy copy agrees with the review's own side_accuracies on today's method."""
    p = grading.Params(*DEFAULT)
    for g in games[:40]:
        wps = [grading.win_pct(int(cp)) for cp in g.cps]
        want = grading.side_accuracies(wps, g.white_first, p)
        got = side_accuracies(g, "base", np.array(DEFAULT))
        for x, y in zip(want, got, strict=True):
            assert (x is None) == (y is None), (x, y)
            assert x is None or y is None or abs(x - y) < 1e-6, (x, y)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument(
        "variants",
        nargs="+",
        choices=["base", "k-avg", "k-mover", "book100", "damp", "b-mover", "bc-mover"],
    )
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument(
        "--calibration", type=Path, default=Path("src/service/data/calibration.json")
    )
    args = parser.parse_args()
    accounts = json.loads(args.calibration.read_text())["fit"]["accounts"]
    games = load(args.cache, accounts)
    self_check(games)
    print(f"{len(games)} games", file=sys.stderr)
    for variant in args.variants:
        print(json.dumps(measure(games, variant)), flush=True)


if __name__ == "__main__":
    main()
