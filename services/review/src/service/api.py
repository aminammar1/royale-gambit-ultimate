"""The review routes (contracts/openapi/review.yaml)."""

import asyncio
import io
import json
import logging
import re
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated, Any

import chess
import chess.pgn
from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncEngine

from service import coach, grading, stats, store, worker
from service.auth import Owner
from service.problems import Problem, problem

log = logging.getLogger("service")

MAX_PLIES = 600
RESULTS = {"1-0", "0-1", "1/2-1/2"}
KEEPALIVE_S = 5.0

router = APIRouter()


class NewReview(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    pgn: Annotated[str, Field(min_length=1, max_length=100_000)]
    game_id: Annotated[uuid.UUID | None, Field(strict=False)] = None


def _engine(request: Request) -> AsyncEngine:
    engine: AsyncEngine = request.app.state.engine
    return engine


def _name(value: str | None) -> str:
    # Postgres text cannot hold NUL; names are short.
    return (value or "?").replace("\x00", "")[:100] or "?"


def _elo(value: str | None) -> int | None:
    return int(value) if value and value.isdigit() and 0 < int(value) < 4000 else None


def speed_of(time_control: str | None) -> str | None:
    """The speed for a PGN TimeControl ("600+5"; "1/86400" is days a move)."""
    if not time_control:
        return None
    if re.fullmatch(r"1/\d+", time_control):
        return "correspondence"
    found = re.fullmatch(r"(\d+)(?:\+(\d+))?", time_control)
    if found is None:
        return None
    length = int(found[1]) + 40 * int(found[2] or 0)
    if length < 180:
        return "bullet"
    if length < 480:
        return "blitz"
    return "rapid" if length < 1500 else "classical"


def played_at(headers: chess.pgn.Headers) -> datetime | None:
    """UTCDate and UTCTime, else Date at noon; None when the date is not whole."""
    day = headers.get("UTCDate") or headers.get("Date") or ""
    time = headers.get("UTCTime", "12:00:00") if headers.get("UTCDate") else "12:00:00"
    try:
        return datetime.strptime(f"{day} {time}", "%Y.%m.%d %H:%M:%S").replace(tzinfo=UTC)
    except ValueError:
        return None


def parse(pgn: str) -> dict[str, Any]:
    """One legal game of standard chess, checked by python-chess (never by hand, ADR-03)."""
    invalid = "the PGN is not one legal game of standard chess with 1 to 600 half-moves"
    try:
        game = chess.pgn.read_game(io.StringIO(pgn.replace("\x00", "")))
    except ValueError as exc:
        raise Problem(400, "invalid-game", invalid) from exc
    if game is None or game.errors:
        raise Problem(400, "invalid-game", invalid)
    if game.headers.get("Variant", "Standard").lower() not in (
        "standard",
        "chess",
        "from position",
    ):
        raise Problem(400, "invalid-game", "only standard chess is reviewed")
    board = game.board()
    if board.chess960 or not board.is_valid():
        raise Problem(400, "invalid-game", invalid)
    moves = [m.uci() for m in game.mainline_moves()]
    if not 1 <= len(moves) <= MAX_PLIES:
        raise Problem(400, "invalid-game", invalid)
    fen = board.fen()
    result = game.headers.get("Result", "*")
    return {
        "key": grading.game_key(fen, moves),
        "fen": fen,
        "moves": moves,
        "white": _name(game.headers.get("White")),
        "black": _name(game.headers.get("Black")),
        "result": result if result in RESULTS else "*",
        "white_elo": _elo(game.headers.get("WhiteElo")),
        "black_elo": _elo(game.headers.get("BlackElo")),
        "speed": speed_of(game.headers.get("TimeControl")),
        "played_at": played_at(game.headers),
    }


def review_json(row: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": str(row["id"]),
        "key": row["key"],
        "status": row["status"],
        "start_fen": row["start_fen"],
        "game_id": None if row["game_id"] is None else str(row["game_id"]),
        "white": row["white"],
        "black": row["black"],
        "white_elo": row["white_elo"],
        "black_elo": row["black_elo"],
        "speed": row["speed"],
        "played_at": None if row["played_at"] is None else row["played_at"].isoformat(),
        "result": row["result"],
        "depth": row["depth"],
        "method": row["method"],
        "done_plies": len(row["plies"]),
        "total_plies": len(row["moves"]),
        "plies": row["plies"],
        "summary": row["summary"],
        "created_at": row["created_at"].isoformat(),
    }
    if row["error"]:
        out["error"] = row["error"]
    return out


@router.post("/v1/reviews", response_model=None)
async def create_review(body: NewReview, owner: Owner, request: Request) -> JSONResponse:
    game = {**parse(body.pgn), "game_id": body.game_id}
    cal = grading.calibration()
    row, queued = await store.create(_engine(request), owner, game, cal.method, cal.depth)
    row = await worker.current(_engine(request), row)
    status = 202 if queued else 200
    headers = {"Location": f"/v1/reviews/{row['id']}"} if queued else None
    return JSONResponse(review_json(row), status_code=status, headers=headers)


@router.get("/v1/reviews")
async def list_reviews(
    owner: Owner,
    request: Request,
    keys: Annotated[str, Query(pattern=r"^[0-9a-f]{64}(,[0-9a-f]{64}){0,99}$")],
) -> dict[str, Any]:
    engine = _engine(request)
    rows = [
        await worker.current(engine, r)
        for r in await store.finished(engine, owner, keys.split(","))
    ]
    return {
        "reviews": [
            {
                "id": str(r["id"]),
                "key": r["key"],
                "method": r["method"],
                "white": r["summary"]["white"],
                "black": r["summary"]["black"],
            }
            for r in rows
        ]
    }


@router.get("/v1/reviews/stats")
async def review_stats(
    owner: Owner,
    request: Request,
    names: Annotated[str, Query(min_length=1, max_length=2000)],
    recent: Annotated[int, Query(ge=0, le=200)] = 50,
) -> dict[str, Any]:
    wanted = [n.strip() for n in names.split(",") if n.strip()]
    if not 1 <= len(wanted) <= 20:
        raise Problem(400, "invalid-request", "names: 1 to 20 names, comma-separated")
    if "\x00" in names:  # Postgres text cannot hold NUL, so no stored name has one
        raise Problem(400, "invalid-request", "names: a name cannot hold a NUL character")
    engine = _engine(request)
    rows = [await worker.current(engine, r) for r in await store.of_player(engine, owner, wanted)]
    return stats.summarize(rows, wanted, recent)


async def _own(request: Request, owner: uuid.UUID, review_id: uuid.UUID) -> dict[str, Any]:
    row = await store.owned(_engine(request), owner, review_id)
    if row is None:
        raise HTTPException(404, "no review with this id")
    return await worker.current(_engine(request), row)


def _event(name: str, data: Any) -> bytes:
    return f"event: {name}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n".encode()


async def _follow(request: Request, row: dict[str, Any]) -> AsyncIterator[bytes]:
    """The review's events; a failure of the stream itself ends it with `event: error`."""
    try:
        async for chunk in _poll(request, row):
            yield chunk
    except Exception:
        log.exception("review stream failed", extra={"fields": {"review_id": str(row["id"])}})
        yield _event(
            "error", json.loads(bytes(problem(request, 500, "the review stream failed").body))
        )


async def _poll(request: Request, row: dict[str, Any]) -> AsyncIterator[bytes]:
    """Every ply known, then each new one and the progress, then `done` (polled, as games does)."""
    engine, poll = _engine(request), request.app.state.settings.poll_ms / 1000
    sent, idle = 0, 0.0
    while True:
        plies = row["plies"]
        for ply in plies[sent:]:
            yield _event("ply", ply)
        if len(plies) > sent or sent == 0:
            yield _event(
                "progress",
                {
                    "status": row["status"],
                    "done_plies": len(plies),
                    "total_plies": len(row["moves"]),
                    "summary": row["summary"],
                },
            )
            idle = 0.0
        sent = len(plies)
        if row["status"] not in store.LIVE:
            row = await worker.current(engine, row)
            yield _event("done", review_json(row))
            return
        await asyncio.sleep(poll)
        idle += poll
        if idle >= KEEPALIVE_S:
            yield b": waiting\n\n"
            idle = 0.0
        if await request.is_disconnected():
            return
        fresh = await store.get(engine, row["id"])
        if fresh is None:
            return
        row = fresh


@router.get("/v1/reviews/{review_id}", response_model=None)
async def get_review(
    review_id: uuid.UUID, owner: Owner, request: Request
) -> JSONResponse | StreamingResponse:
    row = await _own(request, owner, review_id)
    if "text/event-stream" in request.headers.get("accept", ""):
        return StreamingResponse(
            _follow(request, row),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )
    return JSONResponse(review_json(row))


@router.get("/v1/reviews/{review_id}/coach")
async def review_coach(
    review_id: uuid.UUID,
    owner: Owner,
    request: Request,
    name: Annotated[str, Query(min_length=1, max_length=coach.MAX_NAME)],
    piece: Annotated[str, Query()],
    side: Annotated[str | None, Query(pattern="^[wb]$")] = None,
) -> dict[str, Any]:
    if (why := coach.name_problem(name)) is not None:
        raise Problem(400, "invalid-request", why)
    if piece not in coach.PIECES:
        raise Problem(400, "invalid-request", f"piece: one of {', '.join(coach.PIECES)}")
    return coach.lines(await _own(request, owner, review_id), name, piece, side)


@router.delete("/v1/reviews/{review_id}/job", status_code=204)
async def cancel_review(review_id: uuid.UUID, owner: Owner, request: Request) -> Response:
    await _own(request, owner, review_id)
    await store.cancel(_engine(request), review_id)
    return Response(status_code=204)
