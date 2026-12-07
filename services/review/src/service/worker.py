"""Reviews a game: each position searched through `analysis` in order, a few at a time, and every
move graded as soon as its two positions are known, so the review fills in from the first move
(docs/ENGINE.md, Review). The engine's lines are saved with each step: a job interrupted (a restart,
a crash) resumes where it stopped."""

import asyncio
import logging
import uuid
from dataclasses import asdict
from typing import Any

import httpx2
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

    return {"white": side(s.white), "black": side(s.black), "key_moments": s.key_moments}


def grade(row: dict[str, Any], positions: list[Any]) -> tuple[list[Any], dict[str, Any]]:
    cal = grading.calibration()
    known = [[grading.Line(ln["score"], ln["pv"]) for ln in p] for p in positions]
    plies = grading.grade(row["start_fen"], row["moves"], known, cal.accuracy)
    summary = grading.summarize(row["start_fen"], plies, known, cal.accuracy, cal.rating)
    return [ply_json(p) for p in plies], summary_json(summary)


async def analyse(client: httpx2.AsyncClient, fen: str, moves: list[list[str]]) -> list[Any]:
    """The lines of each position (the start plus each list of moves), in order."""
    cal = grading.calibration()
    body = {
        "depth": cal.depth,
        "multipv": cal.multipv,
        "positions": [{"fen": fen, "moves": m} for m in moves],
    }
    for attempt in range(BUSY_TRIES):
        r = await client.post("/v1/analysis/batch", json=body)
        if r.status_code == 503 and attempt < BUSY_TRIES - 1:  # the engines are busy
            await asyncio.sleep(float(r.headers.get("retry-after", "2")))
            continue
        if 400 <= r.status_code < 500:
            raise AnalysisError(f"analysis answered {r.status_code}: {r.text[:200]}")
        r.raise_for_status()
        results = sorted(r.json()["results"], key=lambda a: a["index"])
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
