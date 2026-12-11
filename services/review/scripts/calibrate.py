"""Fits the review's accuracy and game-rating constants to reference accuracies (docs/ENGINE.md).

The reference method is not published, but a public archive API gives the accuracy of archived
games. This script reads the archives of the usernames given, keeps rated standard games that
have accuracies, has `analysis` search every position as a review does (same depth and lines),
then fits a, b, c and w of the accuracy formula and the game-rating line, each rating band
weighing the same, and measures them on each player in turn left out of the fit (overall and by
band). It writes the result over contracts/fixtures/review/calibration.json; copy that file to
src/service/data/ (a test keeps the two equal) and commit both.

Run it in the toolchain with the stack up (`make up`), from services/review:

    uv run python scripts/calibrate.py --analysis http://host.docker.internal:8084 \\
        --out /src/calibration.json name1 name2 ...

The searched positions are kept in --cache, so a second fit costs no engine time; with
--cached it reads only the cache (no archive, no engine), for the usernames given.
"""

import argparse
import asyncio
import io
import json
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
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

type Sample = dict[str, Any]  # one game: wps, white_first, reference accuracies, ratings, moves


def accuracies(sample: Sample, p: grading.Params) -> tuple[float | None, float | None]:
    ratings = (sample["white_rating"], sample["black_rating"])
    return grading.side_accuracies(sample["wps"], sample["white_first"], p, ratings)


# Rating bands: each weighs the same in the fit, and the error is given for each.
EDGES = (800, 1200, 1600, 2000, 2400, 2800)


def band(rating: float) -> str:
    low = None
    for edge in EDGES:
        if rating < edge:
            return f"under {edge}" if low is None else f"{low}-{edge - 1}"
        low = edge
    return f"{EDGES[-1]}+"


def weights_of(bands: list[str]) -> np.ndarray:
    """1 / the sides in its band, for each side (scaled to a mean of 1): a band of many games
    (one player's own) pulls the fit no harder than a band of few."""
    count = Counter(bands)
    return np.array([len(bands) / (len(count) * count[b]) for b in bands])


def side_bands(samples: list[Sample]) -> list[str]:
    """The band of every side that moved, in the order `residuals` gives them."""
    return [
        band(s[f"{side}_rating"])
        for s in samples
        for side, moves in zip(("white", "black"), s["moves"], strict=True)
        if moves
    ]


def residuals(
    x: np.ndarray, samples: list[Sample], weights: np.ndarray | None = None
) -> np.ndarray:
    p = grading.Params(*(float(v) for v in x))
    out = []
    for s in samples:
        # A side that never moved has no accuracy, so nothing to fit.
        got = zip(accuracies(s, p), (s["white_acc"], s["black_acc"]), strict=True)
        out += [mine - theirs for mine, theirs in got if mine is not None]
    found = np.array(out)
    return found if weights is None else found * np.sqrt(weights)


def fit_accuracy(samples: list[Sample], weighted: bool = True) -> grading.Params:
    """Least squares from the default constants, each rating band weighing the same; a > 0, b > 0,
    w in [0, 1], and b and c moving with the mover's rating (fit-v3)."""
    start = [103.1668100711649, 0.04354415386753951, -2.166924740191411, 0.5, 0.0, 0.0]
    weights = weights_of(side_bands(samples)) if weighted else None
    found = least_squares(
        residuals,
        start,
        args=(samples, weights),
        bounds=([1, 1e-4, -50, 0, -0.8, -1], [300, 1, 50, 1, 2, 2]),
    )
    return grading.Params(*(float(v) for v in found.x))


def rating_rows(
    samples: list[Sample], p: grading.Params
) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """Per side: 1, the opponent's rating, the accuracy gap; the side's own rating; its band."""
    rows, ratings, bands = [], [], []
    for s in samples:
        white, black = accuracies(s, p)
        for acc, other, own, opponent in (
            (white, black, s["white_rating"], s["black_rating"]),
            (black, white, s["black_rating"], s["white_rating"]),
        ):
            if acc is not None and other is not None:
                rows.append([1.0, float(opponent), acc - other])
                ratings.append(float(own))
                bands.append(band(own))
    return np.array(rows), np.array(ratings), bands


def fit_rating(samples: list[Sample], p: grading.Params) -> dict[str, float]:
    """Weighted least squares, each rating band weighing the same."""
    x, y, bands = rating_rows(samples, p)
    root = np.sqrt(weights_of(bands))
    (r0, r1, r2), *_ = np.linalg.lstsq(x * root[:, None], y * root, rcond=None)
    return {"r0": float(r0), "r1": float(r1), "r2": float(r2)}


def errors(
    samples: list[Sample], p: grading.Params, rating: dict[str, float]
) -> tuple[float, float]:
    """Mean absolute error of the accuracies and of the game ratings."""
    x = np.array([p.a, p.b, p.c, p.w, p.b_slope, p.c_slope])
    acc = float(np.mean(np.abs(residuals(x, samples))))
    x, y, _ = rating_rows(samples, p)
    guess = [grading.game_rating(row[2], 0.0, round(row[1]), rating) or 0 for row in x]
    return acc, float(np.mean(np.abs(np.array(guess) - y)))


def held_out(samples: list[Sample], player: str) -> tuple[list[Sample], list[Sample]]:
    """The games to fit without `player` (none they played, on either side, under any of the
    accounts given) and the games to measure them on (those filed under their account)."""
    train = [s for s in samples if player not in s.get("accounts", [s["account"]])]
    return train, [s for s in samples if s["account"] == player]


def cross_validate(samples: list[Sample]) -> dict[str, Any]:
    """Each player's games left out in turn, the constants fitted on the others' and measured
    on theirs: how far the review is for a player the fit never saw, overall and by band."""
    acc_err: dict[str, list[float]] = defaultdict(list)
    rating_err: dict[str, list[float]] = defaultdict(list)
    players = sorted({s["account"] for s in samples})
    folds = [held_out(samples, player) for player in players]
    # One fit is hundreds of passes over every game: the players' fits run side by side.
    with ProcessPoolExecutor() as pool:
        fitted = list(pool.map(fit_accuracy, [train for train, _ in folds]))
    for (train, test), p in zip(folds, fitted, strict=True):
        rating = fit_rating(train, p)
        for s in test:
            for got, want, own in zip(
                accuracies(s, p),
                (s["white_acc"], s["black_acc"]),
                (s["white_rating"], s["black_rating"]),
                strict=True,
            ):
                if got is not None:
                    acc_err[band(own)].append(abs(got - want))
        x, y, bands = rating_rows(test, p)
        for row, own, b in zip(x, y, bands, strict=True):
            guess = grading.game_rating(row[2], 0.0, round(row[1]), rating) or 0
            rating_err[b].append(abs(guess - own))

    def mean(values: list[float]) -> float:
        return round(float(np.mean(values)), 2) if values else 0.0

    order = [band(e - 1) for e in EDGES] + [band(EDGES[-1])]
    return {
        "players": len({s["account"] for s in samples}),
        "accuracy_mae": mean([e for v in acc_err.values() for e in v]),
        "game_rating_mae": round(mean([e for v in rating_err.values() for e in v])),
        "bands": {
            b: {
                "sides": len(acc_err[b]),
                "accuracy_mae": mean(acc_err[b]),
                "game_rating_mae": round(mean(rating_err[b])),
            }
            for b in order
            if acc_err[b]
        },
    }


def sample_of(game: dict[str, Any], positions: list[Any]) -> Sample:
    pgn = chess.pgn.read_game(io.StringIO(game["pgn"]))
    assert pgn is not None
    board = pgn.board()
    white_first = board.turn == chess.WHITE
    moves = list(pgn.mainline_moves())
    # As the review does: a drawn game's last position counts a claimable draw as 0.
    drawn_at = len(moves) if pgn.headers.get("Result") == "1/2-1/2" else None
    wps = []
    for i, move in enumerate([*moves, None]):
        lines = [grading.Line(ln["score"], ln["pv"]) for ln in positions[i]]
        score = grading.position_score(lines, board, i == drawn_at)
        wps.append(grading.win_pct(grading.score_cp(score)))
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
    """The newest rated standard games of `user` that the archive gave accuracies; no bullet,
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
    samples, seen = [], set()
    listed = {given.partition(":")[0].lower() for given in args.usernames}
    headers = {"User-Agent": USER_AGENT}
    async with (
        httpx2.AsyncClient(headers=headers, timeout=30) as site,
        httpx2.AsyncClient(base_url=args.analysis, timeout=600) as engine,
    ):
        for given in args.usernames:
            user, _, count = given.partition(":")  # name:count overrides --per-user
            games = await archive_games(site, user, int(count) if count else args.per_user)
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
                # A game between two accounts given is counted once, under the first one, and
                # left out of the fit whenever either of them is held out (`held_out`).
                if g["url"] in seen:
                    continue
                seen.add(g["url"])
                players = {g[side]["username"].lower() for side in ("white", "black")}
                sample = sample_of(cache[g["url"]]["game"], cache[g["url"]]["positions"])
                samples.append(
                    {**sample, "account": user.lower(), "accounts": sorted(players & listed)}
                )
    return samples


def cached(args: argparse.Namespace) -> list[Sample]:
    """The cache's games of the usernames given, each under the first of them that played it, as
    `collect` files them; no archive and no engine is asked."""
    cache: dict[str, Any] = json.loads(args.cache.read_text())
    listed = [given.partition(":")[0].lower() for given in args.usernames]
    samples = []
    for entry in cache.values():
        game = entry["game"]
        players = {game[side]["username"].lower() for side in ("white", "black")}
        owners = [user for user in listed if user in players]
        if owners:
            sample = sample_of(game, entry["positions"])
            samples.append(
                {**sample, "account": owners[0], "accounts": sorted(players & set(listed))}
            )
    return samples


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("usernames", nargs="+", help="name, or name:games for its own count")
    parser.add_argument("--analysis", default="http://localhost:8084")
    parser.add_argument("--per-user", type=int, default=100)
    parser.add_argument("--cache", type=Path, default=Path("calibration-cache.json"))
    parser.add_argument("--out", type=Path, default=Path("calibration.json"))
    parser.add_argument("--cached", action="store_true", help="fit the cached games only")
    args = parser.parse_args()

    samples = cached(args) if args.cached else asyncio.run(collect(args))
    out = report(samples)
    args.out.write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out["fit"]), datetime.now(UTC).isoformat(), file=sys.stderr)


def report(samples: list[Sample]) -> dict[str, Any]:
    """The calibration file: the constants fitted on every game, and how close they come."""
    params = fit_accuracy(samples)
    rating = fit_rating(samples, params)
    checked = cross_validate(samples)
    cal = grading.calibration()
    default = grading.Params(103.1668100711649, 0.04354415386753951, -2.166924740191411, 0.5)
    default_mae, _ = errors(samples, default, rating)
    ratings = sorted(r for s in samples for r in (s["white_rating"], s["black_rating"]))
    out = {
        "description": (
            "The accuracy and game-rating constants the review service uses (docs/ENGINE.md, "
            "docs/review/game-review-method.md), fitted by services/review/scripts/calibrate.py "
            "to reference accuracies of archived games, each rating band "
            "weighing the same. `fit` says how close they come for a player the fit never saw "
            "(each player left out in turn), overall and by band."
        ),
        "method": "fit-v3",
        "depth": cal.depth,
        "multipv": cal.multipv,
        "accuracy": {
            "a": params.a,
            "b": params.b,
            "c": params.c,
            "w": params.w,
            "b_slope": params.b_slope,
            "c_slope": params.c_slope,
        },
        "rating": rating,
        "fit": {
            "date": date.today().isoformat(),
            "games": len(samples),
            "ratings": [ratings[0], ratings[-1]],
            "accounts": sorted({s["account"] for s in samples}),
            **checked,
            "accuracy_mae_with_default_constants": round(default_mae, 2),
        },
    }
    return out


if __name__ == "__main__":
    main()
