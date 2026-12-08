"""Fits the review's accuracy and game-rating constants to Chess.com's own numbers (docs/ENGINE.md).

Chess.com does not publish CAPS2, but its public API gives the accuracy of archived games. This
script reads the archives of the usernames given, keeps rated standard games that have accuracies,
has `analysis` search every position as a review does (same depth and lines), then fits a, b, c
and w of the accuracy formula and the game-rating line on 80% of the games and measures them on
the other 20%. It writes the result over contracts/fixtures/review/calibration.json; copy that
file to src/service/data/ (a test keeps the two equal) and commit both.

Run it in the toolchain with the stack up (`make up`), from services/review:

    uv run python scripts/calibrate.py --analysis http://host.docker.internal:8084 \\
        --out /src/calibration.json name1 name2 ...

The searched positions are kept in --cache, so a second fit costs no engine time.
"""

import argparse
import asyncio
import io
import json
import random
import sys
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import chess
import chess.pgn
import httpx2
import numpy as np
from scipy.optimize import least_squares

from service import grading, worker

# Chess.com asks API clients to say who they are; the project's page, never a person's email.
USER_AGENT = (
    "royale-gambit-ultimate review calibration (github.com/aminammar1/royale-gambit-ultimate)"
)

type Sample = dict[str, Any]  # one game: wps, white_first, chess.com accuracies, ratings, moves


def accuracies(sample: Sample, p: grading.Params) -> tuple[float | None, float | None]:
    return grading.side_accuracies(sample["wps"], sample["white_first"], p)


def residuals(x: np.ndarray, samples: list[Sample]) -> np.ndarray:
    p = grading.Params(a=x[0], b=x[1], c=x[2], w=x[3])
    out = []
    for s in samples:
        white, black = accuracies(s, p)
        out += [(white or 0) - s["white_acc"], (black or 0) - s["black_acc"]]
    return np.array(out)


def fit_accuracy(samples: list[Sample]) -> grading.Params:
    """Least squares from lila's constants; a > 0, b > 0, w in [0, 1]."""
    start = [103.1668100711649, 0.04354415386753951, -2.166924740191411, 0.5]
    found = least_squares(
        residuals, start, args=(samples,), bounds=([1, 1e-4, -50, 0], [300, 1, 50, 1])
    )
    a, b, c, w = (float(v) for v in found.x)
    return grading.Params(a=a, b=b, c=c, w=w)


def rating_rows(samples: list[Sample], p: grading.Params) -> tuple[np.ndarray, np.ndarray]:
    """Per side: 1, the opponent's rating, the accuracy gap; and the side's own rating."""
    rows, ratings = [], []
    for s in samples:
        white, black = accuracies(s, p)
        for acc, other, own, opponent in (
            (white, black, s["white_rating"], s["black_rating"]),
            (black, white, s["black_rating"], s["white_rating"]),
        ):
            if acc is not None and other is not None:
                rows.append([1.0, float(opponent), acc - other])
                ratings.append(float(own))
    return np.array(rows), np.array(ratings)


def fit_rating(samples: list[Sample], p: grading.Params) -> dict[str, float]:
    x, y = rating_rows(samples, p)
    (r0, r1, r2), *_ = np.linalg.lstsq(x, y, rcond=None)
    return {"r0": float(r0), "r1": float(r1), "r2": float(r2)}


def errors(
    samples: list[Sample], p: grading.Params, rating: dict[str, float]
) -> tuple[float, float]:
    """Mean absolute error of the accuracies and of the game ratings."""
    acc = float(np.mean(np.abs(residuals(np.array([p.a, p.b, p.c, p.w]), samples))))
    x, y = rating_rows(samples, p)
    guess = [grading.game_rating(row[2], 0.0, round(row[1]), rating) or 0 for row in x]
    return acc, float(np.mean(np.abs(np.array(guess) - y)))


def sample_of(game: dict[str, Any], positions: list[Any]) -> Sample:
    pgn = chess.pgn.read_game(io.StringIO(game["pgn"]))
    assert pgn is not None
    board = pgn.board()
    white_first = board.turn == chess.WHITE
    wps = []
    for i, move in enumerate([*pgn.mainline_moves(), None]):
        lines = [grading.Line(ln["score"], ln["pv"]) for ln in positions[i]]
        wps.append(grading.win_pct(grading.score_cp(grading.position_score(lines, board))))
        if move is not None:
            board.push(move)
    plies = len(wps) - 1
    first = (plies + 1) // 2 if white_first else plies // 2
    return {
        "wps": wps,
        "white_first": white_first,
        "white_acc": game["accuracies"]["white"],
        "black_acc": game["accuracies"]["black"],
        "white_rating": game["white"]["rating"],
        "black_rating": game["black"]["rating"],
        "moves": [first, plies - first],
    }


async def archive_games(http: httpx2.AsyncClient, user: str, wanted: int) -> list[Any]:
    """The newest rated standard games of `user` that Chess.com gave accuracies; no bullet,
    where the clock, not the moves, decides."""
    # Lower case: the API answers a name with capitals with a redirect.
    months = (
        await http.get(f"https://api.chess.com/pub/player/{user.lower()}/games/archives")
    ).json()
    games: list[Any] = []
    for url in reversed(months.get("archives", [])):
        for g in reversed((await http.get(url)).json().get("games", [])):
            if (
                g.get("rules") == "chess"
                and g.get("rated")
                and g.get("time_class") != "bullet"
                and "accuracies" in g
                and g.get("pgn")
            ):
                games.append(g)
                if len(games) >= wanted:
                    return games
    return games


async def collect(args: argparse.Namespace) -> list[Sample]:
    cache: dict[str, Any] = json.loads(args.cache.read_text()) if args.cache.exists() else {}
    samples = []
    headers = {"User-Agent": USER_AGENT}
    async with (
        httpx2.AsyncClient(headers=headers, timeout=30) as site,
        httpx2.AsyncClient(base_url=args.analysis, timeout=600) as engine,
    ):
        for user in args.usernames:
            games = await archive_games(site, user, args.per_user)
            print(f"{user}: {len(games)} games", file=sys.stderr)
            for g in games:
                if g["url"] not in cache:
                    pgn = chess.pgn.read_game(io.StringIO(g["pgn"]))
                    assert pgn is not None
                    fen = pgn.board().fen()
                    ucis = [m.uci() for m in pgn.mainline_moves()]
                    if not ucis or len(ucis) > 600:
                        continue
                    lines = []
                    for at in range(0, len(ucis) + 1, 100):
                        upto = min(len(ucis) + 1, at + 100)
                        lines += await worker.analyse(
                            engine, fen, [ucis[:i] for i in range(at, upto)]
                        )
                    cache[g["url"]] = {"game": g, "positions": lines}
                    args.cache.write_text(json.dumps(cache))
                samples.append(sample_of(cache[g["url"]]["game"], cache[g["url"]]["positions"]))
    return samples


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("usernames", nargs="+")
    parser.add_argument("--analysis", default="http://localhost:8084")
    parser.add_argument("--per-user", type=int, default=100)
    parser.add_argument("--cache", type=Path, default=Path("calibration-cache.json"))
    parser.add_argument("--out", type=Path, default=Path("calibration.json"))
    args = parser.parse_args()

    samples = asyncio.run(collect(args))
    random.Random(7).shuffle(samples)  # noqa: S311  # a fixed split, not a secret
    cut = max(1, len(samples) * 4 // 5)
    train, test = samples[:cut], samples[cut:] or samples[:cut]
    params = fit_accuracy(train)
    rating = fit_rating(train, params)
    acc_mae, rating_mae = errors(test, params, rating)
    cal = grading.calibration()
    lila = grading.Params(103.1668100711649, 0.04354415386753951, -2.166924740191411, 0.5)
    lila_mae, _ = errors(test, lila, rating)
    out = {
        "description": (
            "The accuracy and game-rating constants the review service uses (docs/ENGINE.md), "
            "fitted by services/review/scripts/calibrate.py to the accuracies Chess.com's public "
            "API gives archived games. `fit` says on how many and how close they came."
        ),
        "method": "caps-fit-v2",
        "depth": cal.depth,
        "multipv": cal.multipv,
        "accuracy": {"a": params.a, "b": params.b, "c": params.c, "w": params.w},
        "rating": rating,
        "fit": {
            "date": date.today().isoformat(),
            "games": len(samples),
            "held_out": len(test),
            "accuracy_mae": round(acc_mae, 2),
            "accuracy_mae_with_lila_constants": round(lila_mae, 2),
            "game_rating_mae": round(rating_mae),
        },
    }
    args.out.write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out["fit"]), datetime.now(UTC).isoformat(), file=sys.stderr)


if __name__ == "__main__":
    main()
