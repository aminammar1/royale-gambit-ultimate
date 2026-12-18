"""The reviews table and the outbox (SQL by hand, as the template does)."""

import json
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from service import grading
from service.telemetry import current_trace_id

LIVE = ("queued", "running")


def empty_summary() -> dict[str, Any]:
    def side() -> dict[str, Any]:
        return {
            "accuracy": None,
            "game_rating": None,
            "counts": dict.fromkeys(grading.CLASSES, 0),
            "phases": dict.fromkeys(grading.PHASES),
        }

    return {"white": side(), "black": side(), "key_moments": [], "opening": None}


async def add_event(conn: AsyncConnection, kind: str, data: dict[str, Any]) -> None:
    """Writes an event with the change it reports (the outbox pattern); the relay publishes it."""
    event_id = uuid.uuid7()
    envelope = {
        "id": str(event_id),
        "type": kind,
        "occurred_at": datetime.now(UTC).isoformat(),
        "trace_id": current_trace_id() or uuid.uuid4().hex,
        "data": data,
    }
    await conn.execute(
        text("INSERT INTO outbox (id, type, envelope) VALUES (:id, :type, CAST(:env AS jsonb))"),
        {"id": event_id, "type": kind, "env": json.dumps(envelope)},
    )


def _requested(review_id: uuid.UUID, owner: uuid.UUID) -> dict[str, Any]:
    return {
        "review_id": str(review_id),
        "user_id": str(owner),
        "requested_at": datetime.now(UTC).isoformat(),
    }


async def create(
    engine: AsyncEngine, owner: uuid.UUID, game: dict[str, Any], method: str, depth: int
) -> tuple[dict[str, Any], bool]:
    """The owner's review of this game: a new one (True), or the one there, queued again if it
    had failed or been cancelled (True) or left as it is (False)."""
    async with engine.begin() as conn:
        row = (
            await conn.execute(
                text(
                    "INSERT INTO reviews (id, user_id, key, start_fen, moves, white, black, result,"
                    " white_elo, black_elo, speed, played_at, game_id, status, method, depth,"
                    " summary) VALUES (:id, :user, :key, :fen, :moves, :white, :black, :result,"
                    " :white_elo, :black_elo, :speed, :played_at, :game_id, 'queued', :method,"
                    " :depth, CAST(:summary AS jsonb))"
                    " ON CONFLICT (user_id, key) DO NOTHING RETURNING *"
                ),
                {
                    "id": uuid.uuid7(),
                    "user": owner,
                    "summary": json.dumps(empty_summary()),
                    "method": method,
                    "depth": depth,
                    **game,
                },
            )
        ).first()
        if row is not None:
            await add_event(conn, "review.requested", _requested(row.id, owner))
            return dict(row._mapping), True
        row = (
            await conn.execute(
                text(
                    "UPDATE reviews SET status = 'queued', error = NULL, updated_at = now(),"
                    " game_id = COALESCE(game_id, CAST(:game_id AS uuid))"
                    " WHERE user_id = :user AND key = :key AND status IN ('failed', 'cancelled')"
                    " RETURNING *"
                ),
                {"user": owner, "key": game["key"], "game_id": game["game_id"]},
            )
        ).first()
        if row is not None:
            await add_event(conn, "review.requested", _requested(row.id, owner))
            return dict(row._mapping), True
        # Left as it is, but for what this PGN tells that the first did not: a rating the game
        # rating needs (the review is then computed again, `stale`), the speed, the date, the
        # Library game. A finished review asked for another Library game (the same moves filed
        # twice) says so in review.completed, naming that game; the review keeps its first.
        named = (
            await conn.execute(
                text("SELECT game_id FROM reviews WHERE user_id = :user AND key = :key"),
                {"user": owner, "key": game["key"]},
            )
        ).scalar()
        row = (
            await conn.execute(
                text(
                    "UPDATE reviews SET method = CASE"
                    " WHEN (white_elo IS NULL AND CAST(:white_elo AS int) IS NOT NULL)"
                    " OR (black_elo IS NULL AND CAST(:black_elo AS int) IS NOT NULL)"
                    " THEN 'stale' ELSE method END,"
                    " white_elo = COALESCE(white_elo, CAST(:white_elo AS int)),"
                    " black_elo = COALESCE(black_elo, CAST(:black_elo AS int)),"
                    " speed = COALESCE(speed, CAST(:speed AS text)),"
                    " played_at = COALESCE(played_at, CAST(:played_at AS timestamptz)),"
                    " game_id = COALESCE(game_id, CAST(:game_id AS uuid))"
                    " WHERE user_id = :user AND key = :key RETURNING *"
                ),
                {
                    "user": owner,
                    "key": game["key"],
                    **{
                        k: game[k]
                        for k in ("white_elo", "black_elo", "speed", "played_at", "game_id")
                    },
                },
            )
        ).one()
        if row.status == "done" and game["game_id"] not in (None, named):
            await add_event(
                conn,
                "review.completed",
                completed(dict(row._mapping), row.summary, game["game_id"]),
            )
        return dict(row._mapping), False


async def get(engine: AsyncEngine, review_id: uuid.UUID) -> dict[str, Any] | None:
    async with engine.connect() as conn:
        row = (
            await conn.execute(text("SELECT * FROM reviews WHERE id = :id"), {"id": review_id})
        ).first()
    return None if row is None else dict(row._mapping)


async def owned(
    engine: AsyncEngine, owner: uuid.UUID, review_id: uuid.UUID
) -> dict[str, Any] | None:
    row = await get(engine, review_id)
    return row if row is not None and row["user_id"] == owner else None


async def finished(
    engine: AsyncEngine, owner: uuid.UUID, keys: Sequence[str]
) -> list[dict[str, Any]]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT id, key, status, method, summary FROM reviews"
                " WHERE user_id = :user AND key = ANY(:keys) AND status = 'done'"
            ),
            {"user": owner, "keys": list(keys)},
        )
        return [dict(r._mapping) for r in rows]


async def of_player(
    engine: AsyncEngine, owner: uuid.UUID, names: Sequence[str]
) -> list[dict[str, Any]]:
    """The owner's finished reviews of games where one of `names` sat at a side (case ignored),
    without the engine lines."""
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT id, key, status, white, black, result, white_elo, black_elo, speed,"
                " played_at, created_at, method, summary FROM reviews"
                " WHERE user_id = :user AND status = 'done'"
                " AND (lower(white) = ANY(:names) OR lower(black) = ANY(:names))"
            ),
            {"user": owner, "names": [n.lower() for n in names]},
        )
        return [dict(r._mapping) for r in rows]


async def regraded(
    engine: AsyncEngine, review_id: uuid.UUID, method: str, plies: list[Any], summary: Any
) -> dict[str, Any] | None:
    """Saves a review that is not running (done, failed, cancelled) computed again by the
    current method."""
    async with engine.begin() as conn:
        row = (
            await conn.execute(
                text(
                    "UPDATE reviews SET method = :method, plies = CAST(:plies AS jsonb),"
                    " summary = CAST(:summary AS jsonb), updated_at = now()"
                    " WHERE id = :id AND status IN ('done', 'failed', 'cancelled') RETURNING *"
                ),
                {
                    "id": review_id,
                    "method": method,
                    "plies": json.dumps(plies),
                    "summary": json.dumps(summary),
                },
            )
        ).first()
    return None if row is None else dict(row._mapping)


async def cancel(engine: AsyncEngine, review_id: uuid.UUID) -> None:
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "UPDATE reviews SET status = 'cancelled', updated_at = now()"
                " WHERE id = :id AND status IN ('queued', 'running')"
            ),
            {"id": review_id},
        )


async def start(engine: AsyncEngine, review_id: uuid.UUID) -> dict[str, Any] | None:
    """Marks a queued (or interrupted) review running; None when there is nothing to do."""
    async with engine.begin() as conn:
        row = (
            await conn.execute(
                text(
                    "UPDATE reviews SET status = 'running', updated_at = now()"
                    " WHERE id = :id AND status IN ('queued', 'running') RETURNING *"
                ),
                {"id": review_id},
            )
        ).first()
    return None if row is None else dict(row._mapping)


async def progress(
    engine: AsyncEngine,
    review_id: uuid.UUID,
    positions: list[Any],
    plies: list[Any],
    summary: dict[str, Any],
) -> bool:
    """Saves a step; False when the review was cancelled meanwhile."""
    async with engine.begin() as conn:
        result = await conn.execute(
            text(
                "UPDATE reviews SET positions = CAST(:positions AS jsonb),"
                " plies = CAST(:plies AS jsonb), summary = CAST(:summary AS jsonb),"
                # `stale` stays: ratings came while it ran, so it is computed again once done.
                " method = CASE WHEN method = 'stale' THEN method ELSE :method END,"
                " updated_at = now() WHERE id = :id AND status = 'running'"
            ),
            {
                "id": review_id,
                "method": grading.calibration().method,
                "positions": json.dumps(positions),
                "plies": json.dumps(plies),
                "summary": json.dumps(summary),
            },
        )
        return result.rowcount == 1


async def finish(engine: AsyncEngine, row: dict[str, Any], summary: dict[str, Any]) -> None:
    async with engine.begin() as conn:
        # The row as it is now: a Library game named while the review ran is in the event.
        done = (
            await conn.execute(
                text(
                    "UPDATE reviews SET status = 'done', updated_at = now()"
                    " WHERE id = :id AND status = 'running' RETURNING *"
                ),
                {"id": row["id"]},
            )
        ).first()
        if done is not None:
            await add_event(conn, "review.completed", completed(dict(done._mapping), summary))


def _event_side(side: dict[str, Any]) -> dict[str, Any]:
    return {k: side[k] for k in ("accuracy", "game_rating", "counts")}


def completed(
    row: dict[str, Any], summary: dict[str, Any], game_id: uuid.UUID | None = None
) -> dict[str, Any]:
    """review.completed's data (contracts/events/review.completed.schema.json); `game_id`: the
    Library game to name, the review's own when left out."""
    data = {
        "review_id": str(row["id"]),
        "user_id": str(row["user_id"]),
        "key": row["key"],
        "method": row["method"],
        # The sides keep the event's first shape.
        "white": _event_side(summary["white"]),
        "black": _event_side(summary["black"]),
        "completed_at": datetime.now(UTC).isoformat(),
    }
    if (named := game_id or row.get("game_id")) is not None:
        data["game_id"] = str(named)
    return data


async def fail(engine: AsyncEngine, review_id: uuid.UUID, error: str) -> None:
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "UPDATE reviews SET status = 'failed', error = :error, updated_at = now()"
                " WHERE id = :id AND status IN ('queued', 'running')"
            ),
            {"id": review_id, "error": error[:500]},
        )


async def delete_user(engine: AsyncEngine, user_id: uuid.UUID) -> int:
    """Every review the user asked for (user.deleted), and the events already sent that name
    them; a job still running finds its row gone and stops. A tombstone turns the user's old
    tokens away from then on (`deleted`). Deleting again deletes nothing."""
    async with engine.begin() as conn:
        user = {"user": user_id}
        await conn.execute(
            text("INSERT INTO deleted_users (user_id) VALUES (:user) ON CONFLICT DO NOTHING"),
            user,
        )
        await conn.execute(
            text(
                "DELETE FROM outbox WHERE published_at IS NOT NULL"
                " AND envelope->'data'->>'user_id' = CAST(:user AS text)"
            ),
            user,
        )
        result = await conn.execute(text("DELETE FROM reviews WHERE user_id = :user"), user)
        return result.rowcount


async def deleted(engine: AsyncEngine, user_id: uuid.UUID) -> bool:
    """Whether the user's account was deleted (user.deleted)."""
    async with engine.connect() as conn:
        found = await conn.execute(
            text("SELECT EXISTS (SELECT 1 FROM deleted_users WHERE user_id = :user)"),
            {"user": user_id},
        )
        return bool(found.scalar())


async def unpublished(engine: AsyncEngine, limit: int) -> list[tuple[uuid.UUID, str, Any]]:
    async with engine.connect() as conn:
        rows = await conn.execute(
            text(
                "SELECT id, type, envelope FROM outbox WHERE published_at IS NULL"
                " ORDER BY created_at, id LIMIT :limit"
            ),
            {"limit": limit},
        )
        return [(r.id, r.type, r.envelope) for r in rows]


async def mark_published(engine: AsyncEngine, ids: list[uuid.UUID]) -> None:
    async with engine.begin() as conn:
        await conn.execute(
            text("UPDATE outbox SET published_at = now() WHERE id = ANY(:ids)"), {"ids": ids}
        )
