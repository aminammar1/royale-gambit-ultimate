"""A player's reviews summed up (stats.summarize): pure, on hand-made rows."""

import uuid
from datetime import UTC, datetime
from typing import Any

from service import stats


def side(accuracy: float | None, phase: float | None = None) -> dict[str, Any]:
    return {
        "accuracy": accuracy,
        "game_rating": None,
        "counts": {"blunder": 1},
        "phases": {"opening": phase, "middlegame": None, "endgame": None},
    }


def row(white: str, black: str, result: str, w: float, b: float, day: int) -> dict[str, Any]:
    return {
        "id": uuid.uuid4(),
        "key": f"k{day}",
        "white": white,
        "black": black,
        "result": result,
        "speed": "blitz",
        "played_at": datetime(2026, 12, day, tzinfo=UTC),
        "created_at": datetime(2026, 12, 8, tzinfo=UTC),
        "summary": {
            "white": side(w, w),
            "black": side(b, b),
            "opening": {"eco": "B20", "name": "Sicilian Defense"},
        },
    }


def test_the_players_side_and_points() -> None:
    rows = [row("Me", "A", "1-0", 90, 70, 1), row("B", "me", "1-0", 60, 80, 2)]
    out = stats.summarize(rows, ["ME"], 10)
    assert out["games"] == 2 and out["accuracy"] == 85.0
    assert out["white"] == {"games": 1, "accuracy": 90.0}
    assert out["black"] == {"games": 1, "accuracy": 80.0}
    assert out["openings"][0]["score"] == 0.5  # won as White, lost as Black
    assert [g["color"] for g in out["recent"]] == ["b", "w"]  # newest first
    assert out["counts"]["blunder"] == 2 and out["phases"]["opening"] == 85.0


def test_an_opening_with_no_result_has_no_score() -> None:
    out = stats.summarize([row("Me", "A", "*", 90, 70, 1)], ["me"], 10)
    assert out["openings"][0]["score"] is None


def test_no_games() -> None:
    out = stats.summarize([], ["me"], 10)
    assert out["games"] == 0 and out["accuracy"] is None and out["game_rating"] is None
