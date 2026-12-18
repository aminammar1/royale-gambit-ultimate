"""Reviews a game: each position searched through `analysis` in order, a few at a time, and every
move graded as soon as its two positions are known, so the review fills in from the first move
(docs/ENGINE.md, Review). The engine's lines are saved with each step: a job interrupted (a restart,
a crash) resumes where it stopped."""

import asyncio
import logging
import random
import uuid
from dataclasses import asdict
from typing import Any

import httpx2
from opentelemetry.propagate import inject
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from service import broker, grading, store

QUEUE = "review.jobs"
BUSY_TRIES = 10
log = logging.getLogger("service")


class AnalysisError(Exception):
    """`analysis` refused the positions: trying again cannot help."""


def ply_json(p: grading.Ply) -> dict[str, Any]:
    return {
        "ply": p.ply,
        "color": p.color,
        "san": p.san,
        "uci": p.uci,
        "class": p.cls,
        "phase": p.phase,
        "eval_before": p.eval_before,
        "eval_after": p.eval_after,
        "wp_before": p.wp_before,
        "wp_after": p.wp_after,
        "accuracy": p.accuracy,
        "best": {"uci": p.best_uci, "san": p.best_san, "score": p.best_score},
    }


def summary_json(s: grading.Summary) -> dict[str, Any]:
    def side(x: grading.Side) -> dict[str, Any]:
        d = asdict(x)
        d["accuracy"] = None if x.accuracy is None else round(x.accuracy, 1)
        return d

    return {
        "white": side(s.white),
        "black": side(s.black),
        "key_moments": s.key_moments,
        "opening": s.opening,
    }


def grade(row: dict[str, Any], positions: list[Any]) -> tuple[list[Any], dict[str, Any]]:
    cal = grading.calibration()
    known = [[grading.Line(ln["score"], ln["pv"]) for ln in p] for p in positions]
    drawn = row["result"] == "1/2-1/2"
    elos = (row.get("white_elo"), row.get("black_elo"))
    plies = grading.grade(row["start_fen"], row["moves"], known, cal.accuracy, drawn, elos)
    summary = grading.summarize(
        row["start_fen"],
        plies,
        known,
        cal.accuracy,
        cal.rating,
        len(row["moves"]) if drawn else None,
        elos,
        row["moves"],
    )
    return [ply_json(p) for p in plies], summary_json(summary)


async def current(engine: AsyncEngine, row: dict[str, Any]) -> dict[str, Any]:
    """A review that is not running as the current method computes it: computed again from the
    engine lines it kept, and saved, when an older method computed it (a failed or cancelled one
    too, so every review read has the current shape; contracts/openapi/review.yaml)."""
    method = grading.calibration().method
    if row["status"] in store.LIVE or row["method"] == method:
        return row
    if "positions" not in row:
        full = await store.get(engine, row["id"])
        if full is None:
            return row
        row = full
    plies, summary = grade(row, row["positions"])
    return await store.regraded(engine, row["id"], method, plies, summary) or row


async def analyse(client: httpx2.AsyncClient, fen: str, moves: list[list[str]]) -> list[Any]:
    """The lines of each position (the start plus each list of moves), in order."""
    cal = grading.calibration()
    body = {
        "depth": cal.depth,
        "multipv": cal.multipv,
        "positions": [{"fen": fen, "moves": m} for m in moves],
    }
    headers: dict[str, str] = {}
    inject(headers)  # traceparent: analysis joins the review's trace
    for attempt in range(BUSY_TRIES):
        r = await client.post("/v1/analysis/batch", json=body, headers=headers)
        if r.status_code == 503 and attempt < BUSY_TRIES - 1:  # the engines are busy
            wait = float(r.headers.get("retry-after", "2"))
            # Jitter, so workers do not retry in step; not a secret, so a plain PRNG.
            await asyncio.sleep(wait * random.uniform(1, 1.5))  # noqa: S311
            continue
        if 400 <= r.status_code < 500:
            raise AnalysisError(f"analysis answered {r.status_code}: {r.text[:200]}")
        r.raise_for_status()
        results = r.json()["results"]  # a JSON answer is in request order (analysis.yaml)
        if len(results) != len(moves):
            raise AnalysisError(f"analysis answered {len(results)} of {len(moves)} positions")
        return [
            [
                {"score": ln["score"], "pv": ln["pv"]}
                for ln in sorted(a["lines"], key=lambda x: x["multipv"])
            ]
            for a in results
        ]
    raise RuntimeError("analysis stayed busy")


async def review(
    engine: AsyncEngine, client: httpx2.AsyncClient, review_id: uuid.UUID, chunk: int
) -> None:
    """Runs a review, unless another worker is running it: a duplicate event that comes while
    the job runs does nothing. The lock is the connection's, so a worker that dies frees it and
    the redelivered event resumes the job."""
    while True:
        async with engine.connect() as conn:
            key = {"id": str(review_id)}
            held = (
                await conn.execute(
                    text("SELECT pg_try_advisory_lock(hashtextextended(:id, 0))"), key
                )
            ).scalar()
            await conn.commit()  # a session lock outlives the transaction; never idle in one
            if not held:
                return
            try:
                await _run(engine, client, review_id, chunk)
            finally:
                await conn.execute(text("SELECT pg_advisory_unlock(hashtextextended(:id, 0))"), key)
                await conn.commit()
        # Cancelled, then asked again while this job still held it: that event found the lock
        # taken and did nothing, so this job takes the review up. Read after the unlock, so a
        # request either sees the lock free or is seen here.
        row = await store.get(engine, review_id)
        if row is None or row["status"] != "queued":
            return


async def _run(
    engine: AsyncEngine, client: httpx2.AsyncClient, review_id: uuid.UUID, chunk: int
) -> None:
    row = await store.start(engine, review_id)
    if row is None:  # done, cancelled or failed already: a duplicate event does nothing
        return
    positions: list[Any] = list(row["positions"])
    total = len(row["moves"]) + 1
    summary = row["summary"]
    while len(positions) < total:
        n = len(positions)
        upto = min(total, n + chunk)
        positions += await analyse(
            client, row["start_fen"], [row["moves"][:i] for i in range(n, upto)]
        )
        plies, summary = grade(row, positions)
        if not await store.progress(engine, review_id, positions, plies, summary):
            return  # cancelled meanwhile: stop here, the moves graded so far stay
    await store.finish(engine, row, summary)


def handler(engine: AsyncEngine, client: httpx2.AsyncClient, chunk: int) -> broker.Handler:
    async def handle(data: dict[str, Any], tries: int) -> None:
        review_id = uuid.UUID(data["review_id"])
        try:
            await review(engine, client, review_id, chunk)
        except AnalysisError as exc:
            await store.fail(engine, review_id, str(exc))
        except Exception as exc:
            if tries >= broker.MAX_RETRIES:  # the last try: say so rather than spin forever
                await store.fail(engine, review_id, "the engine could not be reached")
                log.warning("review failed", extra={"fields": {"review_id": str(review_id)}})
                return
            raise exc

    return handle


USERS_QUEUE = "review.users"


def user_deleted(engine: AsyncEngine, wait_s: float = 1.0) -> broker.Handler:
    """user.deleted (contracts/events/user.deleted.schema.json): the user's reviews go. An erase
    must not be dropped, so a database that is down is waited for, however long, rather than the
    message going to the dead letters after the broker's few retries."""

    async def handle(data: dict[str, Any], tries: int) -> None:
        user_id = uuid.UUID(str(data["user_id"]))
        wait = wait_s
        while True:
            try:
                deleted = await store.delete_user(engine, user_id)
                break
            except Exception:
                log.warning(
                    "deleting a user failed, trying again",
                    exc_info=True,
                    extra={"fields": {"user_id": str(user_id)}},
                )
                await asyncio.sleep(wait)
                wait = min(2 * wait, 60.0)
        log.info("user deleted", extra={"fields": {"user_id": str(user_id), "reviews": deleted}})

    return handle
