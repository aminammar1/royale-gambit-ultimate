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
        return {"accuracy": None, "game_rating": None, "counts": dict.fromkeys(grading.CLASSES, 0)}

    return {"white": side(), "black": side(), "key_moments": []}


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
                    " status, method, depth, summary) VALUES (:id, :user, :key, :fen, :moves,"
                    " :white, :black, :result, 'queued', :method, :depth, CAST(:summary AS jsonb))"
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
                    "UPDATE reviews SET status = 'queued', error = NULL, updated_at = now()"
                    " WHERE user_id = :user AND key = :key AND status IN ('failed', 'cancelled')"
                    " RETURNING *"
                ),
                {"user": owner, "key": game["key"]},
            )
        ).first()
        if row is not None:
            await add_event(conn, "review.requested", _requested(row.id, owner))
            return dict(row._mapping), True
        row = (
            await conn.execute(
                text("SELECT * FROM reviews WHERE user_id = :user AND key = :key"),
                {"user": owner, "key": game["key"]},
            )
        ).one()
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
                "SELECT id, key, method, summary FROM reviews"
                " WHERE user_id = :user AND key = ANY(:keys) AND status = 'done'"
            ),
            {"user": owner, "keys": list(keys)},
        )
        return [dict(r._mapping) for r in rows]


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
                " updated_at = now() WHERE id = :id AND status = 'running'"
            ),
            {
                "id": review_id,
                "positions": json.dumps(positions),
                "plies": json.dumps(plies),
                "summary": json.dumps(summary),
            },
        )
        return result.rowcount == 1


async def finish(engine: AsyncEngine, row: dict[str, Any], summary: dict[str, Any]) -> None:
    async with engine.begin() as conn:
        result = await conn.execute(
            text(
                "UPDATE reviews SET status = 'done', updated_at = now()"
                " WHERE id = :id AND status = 'running'"
            ),
            {"id": row["id"]},
        )
        if result.rowcount == 1:
            await add_event(
                conn,
                "review.completed",
                {
                    "review_id": str(row["id"]),
                    "user_id": str(row["user_id"]),
                    "key": row["key"],
                    "method": row["method"],
                    "white": summary["white"],
                    "black": summary["black"],
                    "completed_at": datetime.now(UTC).isoformat(),
                },
            )


async def fail(engine: AsyncEngine, review_id: uuid.UUID, error: str) -> None:
    async with engine.begin() as conn:
        await conn.execute(
            text(
                "UPDATE reviews SET status = 'failed', error = :error, updated_at = now()"
                " WHERE id = :id AND status IN ('queued', 'running')"
            ),
            {"id": review_id, "error": error[:500]},
        )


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
