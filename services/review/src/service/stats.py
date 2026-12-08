"""A player's reviewed games summed up (GET /v1/reviews/stats). Pure."""

import statistics
from collections import Counter, defaultdict
from collections.abc import Sequence
from datetime import datetime
from typing import Any

from service import grading

POINTS = {"1-0": (1.0, 0.0), "0-1": (0.0, 1.0), "1/2-1/2": (0.5, 0.5)}


def _mean(values: Sequence[float | None], digits: int = 1) -> float | None:
    known = [v for v in values if v is not None]
    return round(statistics.fmean(known), digits) if known else None


def _when(row: dict[str, Any]) -> datetime:
    when: datetime = row["played_at"] or row["created_at"]
    return when


def summarize(rows: Sequence[dict[str, Any]], names: Sequence[str], recent: int) -> dict[str, Any]:
    """`rows`: finished reviews (store.of_player), the current method's. The player's side is the
    one under one of `names` (White's when both are)."""
    mine = {n.lower() for n in names}
    games: list[dict[str, Any]] = []
    for r in rows:
        color = "w" if r["white"].lower() in mine else "b"
        own, other = ("white", "black") if color == "w" else ("black", "white")
        points = POINTS.get(r["result"])
        games.append(
            {
                "row": r,
                "color": color,
                "side": r["summary"][own],
                "other": r["summary"][other],
                "opponent": r[other],
                "points": None if points is None else points[0 if color == "w" else 1],
            }
        )

    def mean_of(group: Sequence[dict[str, Any]]) -> dict[str, Any]:
        return {"games": len(group), "accuracy": _mean([g["side"]["accuracy"] for g in group])}

    speeds: dict[str, list[dict[str, Any]]] = defaultdict(list)
    openings: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    counts: Counter[str] = Counter()
    for g in games:
        if g["row"]["speed"]:
            speeds[g["row"]["speed"]].append(g)
        if opening := g["row"]["summary"].get("opening"):
            openings[(opening["eco"], opening["name"])].append(g)
        counts.update(g["side"]["counts"])

    ratings = [g["side"]["game_rating"] for g in games]
    rated = _mean(ratings, 0)
    by_opening = sorted(openings.items(), key=lambda kv: (-len(kv[1]), kv[0][1]))[:20]
    newest = sorted(games, key=lambda g: _when(g["row"]), reverse=True)[:recent]
    return {
        "games": len(games),
        "accuracy": _mean([g["side"]["accuracy"] for g in games]),
        "game_rating": None if rated is None else int(rated),
        "white": mean_of([g for g in games if g["color"] == "w"]),
        "black": mean_of([g for g in games if g["color"] == "b"]),
        "speeds": {speed: mean_of(group) for speed, group in sorted(speeds.items())},
        "phases": {
            phase: _mean([g["side"]["phases"][phase] for g in games]) for phase in grading.PHASES
        },
        "counts": {c: counts[c] for c in grading.CLASSES},
        "openings": [
            {
                "eco": eco,
                "name": name,
                "games": len(group),
                "accuracy": mean_of(group)["accuracy"],
                "score": round(
                    statistics.fmean(
                        [g["points"] for g in group if g["points"] is not None] or [0]
                    ),
                    3,
                ),
            }
            for (eco, name), group in by_opening
        ],
        "recent": [
            {
                "id": str(g["row"]["id"]),
                "key": g["row"]["key"],
                "color": g["color"],
                "opponent": g["opponent"],
                "result": g["row"]["result"],
                "accuracy": g["side"]["accuracy"],
                "opponent_accuracy": g["other"]["accuracy"],
                "game_rating": g["side"]["game_rating"],
                "speed": g["row"]["speed"],
                "played_at": None
                if g["row"]["played_at"] is None
                else g["row"]["played_at"].isoformat(),
                "counts": g["side"]["counts"],
            }
            for g in newest
        ],
    }
