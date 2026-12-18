"""The service end to end: API, broker, worker, outbox, on real Postgres and RabbitMQ."""

import asyncio
import json
import time
import uuid
from collections.abc import Iterator
from typing import Any

import aio_pika
import httpx2
import pytest
from conftest import Analysis, case, pgn, token
from fastapi.testclient import TestClient
from sqlalchemy import text

from service import api, grading, worker
from service.config import Settings
from service.db import make_engine
from service.main import create_app
from service.telemetry import setup_tracing


@pytest.fixture(scope="module")
def stack(
    postgres_url: str, rabbitmq_url: str, jwks_url: str, analysis: tuple[Analysis, str]
) -> Iterator[tuple[TestClient, Analysis, Settings]]:
    setup_tracing("test")
    stub, url = analysis
    settings = Settings(
        database_url=postgres_url,
        migrate_on_start=True,
        rabbitmq_url=rabbitmq_url,
        jwks_url=jwks_url + "/jwks.json",
        analysis_url=url,
        chunk=3,
        poll_ms=50,
    )
    with TestClient(create_app(settings)) as client:
        yield client, stub, settings


def auth(owner: uuid.UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {token(owner)}"}


def follow(client: TestClient, review_id: str, owner: uuid.UUID) -> list[tuple[str, Any]]:
    events: list[tuple[str, Any]] = []
    headers = {**auth(owner), "Accept": "text/event-stream"}
    with client.stream("GET", f"/v1/reviews/{review_id}", headers=headers) as r:
        assert r.status_code == 200
        name = ""
        for line in r.iter_lines():
            if line.startswith("event: "):
                name = line[7:]
            elif line.startswith("data: "):
                events.append((name, json.loads(line[6:])))
                if name == "done":
                    break
    return events


def wait_status(client: TestClient, review_id: str, owner: uuid.UUID, want: str) -> Any:
    for _ in range(200):
        body = client.get(f"/v1/reviews/{review_id}", headers=auth(owner)).json()
        if body["status"] == want:
            return body
        time.sleep(0.05)
    raise AssertionError(f"review never {want}: {body['status']}")


def test_health(stack: tuple[TestClient, Analysis, Settings]) -> None:
    client = stack[0]
    assert client.get("/health/live").json() == {"status": "ok"}
    assert client.get("/health/ready").status_code == 200
    # A method the path does not take: every method it does take, not the first route's only.
    r = client.request("PUT", "/v1/reviews")
    assert r.status_code == 405
    assert r.headers["allow"] == "GET, POST"
    assert "http_requests_total" in client.get("/metrics").text


@pytest.mark.parametrize(
    ("body", "status", "kind"),
    [
        ({"pgn": "1. e4 e5 2. Ke3 *"}, 400, "invalid-game"),
        ({"pgn": '[Event "x"]\n\n*'}, 400, "invalid-game"),
        ({"pgn": '[Variant "Chess960"]\n\n1. e4 *'}, 400, "invalid-game"),
        ({"pgn": ""}, 400, "invalid-request"),
        ({"png": "1. e4"}, 400, "invalid-request"),
    ],
)
def test_bad_games(
    stack: tuple[TestClient, Analysis, Settings], body: Any, status: int, kind: str
) -> None:
    r = stack[0].post("/v1/reviews", json=body, headers=auth(uuid.uuid4()))
    assert r.status_code == status
    assert r.headers["content-type"].startswith("application/problem+json")
    assert r.json()["type"].endswith("/" + kind)


def test_needs_a_token(stack: tuple[TestClient, Analysis, Settings]) -> None:
    client = stack[0]
    assert client.post("/v1/reviews", json={"pgn": "1. e4 *"}).status_code == 401
    bad = {"Authorization": "Bearer not.a.token"}
    assert client.get(f"/v1/reviews/{uuid.uuid4()}", headers=bad).status_code == 401


def test_review_fills_in_live_then_reopens(stack: tuple[TestClient, Analysis, Settings]) -> None:
    client, _, _ = stack
    c, owner = case("scholars-mate"), uuid.uuid4()
    r = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner))
    assert r.status_code == 202, r.text
    review = r.json()
    assert r.headers["location"] == f"/v1/reviews/{review['id']}"
    assert review["total_plies"] == 7 and review["method"] == grading.calibration().method

    events = follow(client, review["id"], owner)
    plies = [data for name, data in events if name == "ply"]
    assert [p["class"] for p in plies] == c["expect"]["classes"]
    progress = [data["done_plies"] for name, data in events if name == "progress"]
    assert progress == sorted(progress) and progress[-1] == 7
    done = events[-1][1]
    assert done["status"] == "done"
    # The golden accuracies use the starting constants; the service, the fitted ones.
    lines = [[grading.Line(ln["score"], ln["pv"]) for ln in p["lines"]] for p in c["positions"]]
    cal = grading.calibration()
    graded = grading.grade(c["start_fen"], c["moves"], lines, cal.accuracy)
    want = grading.summarize(c["start_fen"], graded, lines, cal.accuracy, cal.rating)
    assert want.white.accuracy is not None
    assert done["summary"]["white"]["accuracy"] == round(want.white.accuracy, 1)
    assert done["summary"]["black"]["counts"]["blunder"] == 1
    assert done["summary"]["key_moments"] == c["expect"]["key_moments"]
    assert plies[5]["best"] == {"uci": "g7g6", "san": "g6", "score": {"cp": -10}}

    # The coach speaks on each key moment, the same way each time; only the owner may ask.
    url = f"/v1/reviews/{review['id']}/coach?name=Monty&piece=rook&side=w"
    told = client.get(url, headers=auth(owner))
    assert told.status_code == 200, told.text
    coach = told.json()
    assert [x["ply"] for x in coach["lines"]] == c["expect"]["key_moments"]
    assert coach["intro"].startswith("Monty") and all(x["text"] for x in coach["lines"])
    assert client.get(url, headers=auth(owner)).json() == coach
    assert client.get(url, headers=auth(uuid.uuid4())).status_code == 404
    for bad in (
        "name=&piece=rook",
        "name=Monty&piece=dragon",
        "name=%7Bmove%7D&piece=rook",
        "name=Monty&piece=rook&side=x",
    ):
        r = client.get(f"/v1/reviews/{review['id']}/coach?{bad}", headers=auth(owner))
        assert r.status_code == 400 and r.json()["type"].endswith("/invalid-request"), bad

    again = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner))
    assert again.status_code == 200 and again.json()["id"] == review["id"]
    listed = client.get(f"/v1/reviews?keys={review['key']},{'0' * 64}", headers=auth(owner))
    assert [x["id"] for x in listed.json()["reviews"]] == [review["id"]]
    # Another owner sees none of it.
    other = auth(uuid.uuid4())
    assert client.get(f"/v1/reviews/{review['id']}", headers=other).status_code == 404
    assert client.get(f"/v1/reviews?keys={review['key']}", headers=other).json() == {"reviews": []}


def test_cancel_stops_the_work(stack: tuple[TestClient, Analysis, Settings]) -> None:
    client, stub, _ = stack
    c, owner = case("book-guard-and-miss"), uuid.uuid4()
    stub.delay = 0.3
    try:
        review = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner)).json()
        wait_status(client, review["id"], owner, "running")
        assert (
            client.delete(f"/v1/reviews/{review['id']}/job", headers=auth(owner)).status_code == 204
        )
        time.sleep(1.0)  # the step in flight ends; no other starts
        calls = len(stub.calls)
        time.sleep(1.0)
        assert len(stub.calls) == calls
        body = client.get(f"/v1/reviews/{review['id']}", headers=auth(owner)).json()
        assert body["status"] == "cancelled" and body["done_plies"] < body["total_plies"]
        # Asking again starts it again, from where it stopped.
        stub.delay = 0
        again = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner))
        assert again.status_code == 202
        done = wait_status(client, review["id"], owner, "done")
        assert [p["class"] for p in done["plies"]] == c["expect"]["classes"]
    finally:
        stub.delay = 0


def test_asked_again_while_the_cancelled_step_runs(
    stack: tuple[TestClient, Analysis, Settings],
) -> None:
    # Its event finds the old job still holding the review: the old job must take it up.
    client, stub, _ = stack
    c, owner = case("forced-and-missed-mate"), uuid.uuid4()
    stub.delay = 0.8
    try:
        review = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner)).json()
        wait_status(client, review["id"], owner, "running")
        client.delete(f"/v1/reviews/{review['id']}/job", headers=auth(owner))
        again = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner))
        assert again.status_code == 202
        done = wait_status(client, review["id"], owner, "done")
        assert [p["class"] for p in done["plies"]] == c["expect"]["classes"]
    finally:
        stub.delay = 0


def test_a_job_resumes_and_a_duplicate_does_nothing(
    stack: tuple[TestClient, Analysis, Settings],
) -> None:
    client, stub, settings = stack
    c, owner = case("recaptures-and-great"), uuid.uuid4()
    # A review queued with no worker running: posted, then driven by hand.
    review = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner)).json()

    async def run() -> None:
        engine = make_engine(settings.database_url)
        async with httpx2.AsyncClient(base_url=settings.analysis_url) as http:
            rid = uuid.UUID(review["id"])
            async with engine.begin() as conn:  # as if a worker died after one step
                await conn.execute(
                    text(
                        "UPDATE reviews SET status = 'running', positions = CAST(:p AS jsonb)"
                        " WHERE id = :id"
                    ),
                    {"id": rid, "p": json.dumps([p["lines"] for p in c["positions"][:3]])},
                )
            async with engine.connect() as other:  # another worker running this review
                lock = "SELECT pg_advisory_lock(hashtextextended(:id, 0))"
                await other.execute(text(lock), {"id": str(rid)})
                before = len(stub.calls)
                await worker.review(engine, http, rid, settings.chunk)  # the event, meanwhile
                assert stub.calls[before:] == []
                unlock = "SELECT pg_advisory_unlock(hashtextextended(:id, 0))"
                await other.execute(text(unlock), {"id": str(rid)})
            before = len(stub.calls)
            await worker.review(engine, http, rid, settings.chunk)
            assert sum(stub.calls[before:]) == 2  # only the positions not searched yet
            before = len(stub.calls)
            await worker.review(engine, http, rid, settings.chunk)  # the event again
            assert stub.calls[before:] == []
        await engine.dispose()

    wait_status(client, review["id"], owner, "done")  # the real worker may get there first
    asyncio.run(run())
    body = client.get(f"/v1/reviews/{review['id']}", headers=auth(owner)).json()
    assert [p["class"] for p in body["plies"]] == c["expect"]["classes"]


def test_a_broken_stream_ends_with_an_error_event(
    stack: tuple[TestClient, Analysis, Settings], monkeypatch: pytest.MonkeyPatch
) -> None:
    client, _, _ = stack
    owner = uuid.uuid4()
    review = client.post(
        "/v1/reviews", json={"pgn": pgn(case("scholars-mate"))}, headers=auth(owner)
    )

    async def broken(*_: Any) -> Any:
        yield b": waiting\n\n"
        raise RuntimeError("database gone")

    monkeypatch.setattr(api, "_poll", broken)
    events = follow(client, review.json()["id"], owner)
    assert [name for name, _ in events] == ["error"]
    assert events[0][1]["status"] == 500
    assert events[0][1]["detail"] == "the review stream failed"


def test_completed_event_published_once(stack: tuple[TestClient, Analysis, Settings]) -> None:
    client, _, settings = stack
    c, owner, game_id, other_id = (
        case("greek-gift"),
        uuid.uuid4(),
        str(uuid.uuid4()),
        str(uuid.uuid4()),
    )

    async def listen() -> list[Any]:
        conn = await aio_pika.connect(settings.rabbitmq_url)
        channel = await conn.channel()
        q = await channel.declare_queue(exclusive=True)
        await q.bind("rg.events", "review.completed")

        async def take(review_id: str) -> list[Any]:
            got: list[Any] = []
            deadline = time.monotonic() + 15
            while time.monotonic() < deadline:
                msg = await q.get(fail=False)
                if msg is None:
                    await asyncio.sleep(0.1)
                    continue
                await msg.ack()
                event = json.loads(msg.body)
                if event["data"]["review_id"] == review_id:
                    got.append(event)
                    deadline = min(deadline, time.monotonic() + 1.5)  # and no second copy
            return got

        review = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner)).json()
        got = await take(review["id"])
        # Asked again from the Library: the finished review names the game, once.
        named = {"pgn": pgn(c), "game_id": game_id}
        assert client.post("/v1/reviews", json=named, headers=auth(owner)).status_code == 200
        assert client.post("/v1/reviews", json=named, headers=auth(owner)).status_code == 200
        # The same moves filed again as another Library game: named in its own event.
        twin = {"pgn": pgn(c), "game_id": other_id}
        assert client.post("/v1/reviews", json=twin, headers=auth(owner)).status_code == 200
        got += await take(review["id"])
        await conn.close()
        return got

    events = asyncio.run(listen())
    assert len(events) == 3
    data = events[0]["data"]
    assert data["user_id"] == str(owner) and data["white"]["counts"]["brilliant"] == 1
    assert "game_id" not in data and set(data["white"]) == {"accuracy", "game_rating", "counts"}
    assert events[1]["data"]["game_id"] == game_id
    assert events[2]["data"]["game_id"] == other_id
    review = client.get(f"/v1/reviews/{data['review_id']}", headers=auth(owner)).json()
    assert review["game_id"] == game_id  # the review keeps its first game
    assert len(events[0]["trace_id"]) == 32


def test_a_deleted_account_loses_its_reviews(stack: tuple[TestClient, Analysis, Settings]) -> None:
    client, _, settings = stack
    gone, kept = uuid.uuid4(), uuid.uuid4()
    mine = client.post("/v1/reviews", json={"pgn": pgn(case("greek-gift"))}, headers=auth(gone))
    theirs = client.post("/v1/reviews", json={"pgn": pgn(case("greek-gift"))}, headers=auth(kept))
    assert mine.status_code in (200, 202) and theirs.status_code in (200, 202)

    async def announce() -> None:
        conn = await aio_pika.connect(settings.rabbitmq_url)
        channel = await conn.channel()
        exchange = await channel.get_exchange("rg.events")
        data = {"user_id": str(gone), "deleted_at": "2026-12-18T10:00:00+00:00"}
        envelope = {
            "id": str(uuid.uuid4()),
            "type": "user.deleted",
            "occurred_at": "2026-12-18T10:00:00+00:00",
            "trace_id": "0" * 32,
            "data": data,
        }
        # Twice: at-least-once delivery, and the second finds nothing to delete.
        for _ in range(2):
            await exchange.publish(
                aio_pika.Message(json.dumps(envelope).encode()), routing_key="user.deleted"
            )
        await conn.close()

    asyncio.run(announce())
    # The tombstone and the delete share one transaction: once the old token is turned away
    # (401), the reviews are gone too.
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if client.get(f"/v1/reviews/{mine.json()['id']}", headers=auth(gone)).status_code == 401:
            break
        time.sleep(0.1)
    assert client.get(f"/v1/reviews/{mine.json()['id']}", headers=auth(gone)).status_code == 401
    again = client.post("/v1/reviews", json={"pgn": pgn(case("greek-gift"))}, headers=auth(gone))
    assert again.status_code == 401  # a token from before the delete asks for nothing more
    assert client.get(f"/v1/reviews/{theirs.json()['id']}", headers=auth(kept)).status_code == 200


@pytest.mark.parametrize(
    ("tc", "speed"),
    [
        ("60+0", "bullet"),
        ("120+1", "bullet"),
        ("180+0", "blitz"),
        ("300+3", "blitz"),
        ("600+0", "rapid"),
        ("900+10", "rapid"),
        ("1800+0", "classical"),
        ("1/86400", "correspondence"),
        ("-", None),
        (None, None),
    ],
)
def test_speed_of_a_time_control(tc: str | None, speed: str | None) -> None:
    assert api.speed_of(tc) == speed


def test_stats_sum_up_the_players_games(stack: tuple[TestClient, Analysis, Settings]) -> None:
    client, _, _ = stack
    c, owner = case("scholars-mate"), uuid.uuid4()
    tags = (
        '[White "Me"]\n[Black "Them"]\n[Result "1-0"]\n[WhiteElo "1500"]\n[BlackElo "1480"]\n'
        '[TimeControl "300+0"]\n[UTCDate "2026.12.01"]\n[UTCTime "18:30:00"]\n\n'
    )
    review = client.post(
        "/v1/reviews", json={"pgn": tags + " ".join(c["sans"]) + " 1-0"}, headers=auth(owner)
    ).json()
    assert review["white_elo"] == 1500 and review["speed"] == "blitz"
    assert review["played_at"] == "2026-12-01T18:30:00+00:00" and review["game_id"] is None
    done = wait_status(client, review["id"], owner, "done")
    white = done["summary"]["white"]
    assert white["game_rating"] is not None and white["phases"]["opening"] is not None
    assert {p["phase"] for p in done["plies"]} == {"opening"}
    assert done["summary"]["opening"] is not None

    stats = client.get("/v1/reviews/stats?names=me,nobody", headers=auth(owner)).json()
    assert stats["games"] == 1 and stats["white"] == {"games": 1, "accuracy": white["accuracy"]}
    assert stats["black"]["games"] == 0 and set(stats["speeds"]) == {"blitz"}
    assert stats["recent"][0]["color"] == "w" and stats["recent"][0]["opponent"] == "Them"
    assert stats["openings"][0]["score"] == 1.0
    assert stats["counts"] == white["counts"]
    # Seen from Black's side.
    theirs = client.get("/v1/reviews/stats?names=THEM", headers=auth(owner)).json()
    assert theirs["recent"][0]["color"] == "b" and theirs["openings"][0]["score"] == 0.0
    # Another owner's stats hold none of it; names are needed.
    other = client.get("/v1/reviews/stats?names=me", headers=auth(uuid.uuid4())).json()
    assert other["games"] == 0 and other["accuracy"] is None
    assert client.get("/v1/reviews/stats?names=,", headers=auth(owner)).status_code == 400
    # A NUL cannot be in a stored name (Postgres text): refused, not a 500 from the database.
    nul = client.get("/v1/reviews/stats?names=me%00", headers=auth(owner))
    assert nul.status_code == 400, nul.text


def test_an_older_method_is_computed_again(
    stack: tuple[TestClient, Analysis, Settings],
) -> None:
    client, _, settings = stack
    c, owner = case("scholars-mate"), uuid.uuid4()
    review = client.post("/v1/reviews", json={"pgn": pgn(c)}, headers=auth(owner)).json()
    done = wait_status(client, review["id"], owner, "done")
    assert done["summary"]["white"]["game_rating"] is None  # no ratings in this PGN

    async def age() -> None:
        engine = make_engine(settings.database_url)
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "UPDATE reviews SET method = 'fit-v1', plies = '[]',"
                    " summary = summary #- '{white,phases}' WHERE id = :id"
                ),
                {"id": uuid.UUID(review["id"])},
            )
        await engine.dispose()

    asyncio.run(age())
    again = client.get(f"/v1/reviews/{review['id']}", headers=auth(owner)).json()
    assert again["method"] == grading.calibration().method
    assert again["plies"] == done["plies"] and again["summary"] == done["summary"]

    # The same game with ratings: kept, and computed again with them.
    rated = '[White "W"]\n[Black "B"]\n[WhiteElo "1200"]\n[BlackElo "1300"]\n\n'
    body = client.post(
        "/v1/reviews", json={"pgn": rated + " ".join(c["sans"]) + " *"}, headers=auth(owner)
    )
    assert body.status_code == 200 and body.json()["id"] == review["id"]
    assert body.json()["black_elo"] == 1300
    assert body.json()["summary"]["white"]["game_rating"] is not None

    # A cancelled review from before is given the current shape too.
    async def cancel_old() -> None:
        engine = make_engine(settings.database_url)
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "UPDATE reviews SET status = 'cancelled', method = 'fit-v1',"
                    " plies = '[]' WHERE id = :id"
                ),
                {"id": uuid.UUID(review["id"])},
            )
        await engine.dispose()

    asyncio.run(cancel_old())
    cancelled = client.get(f"/v1/reviews/{review['id']}", headers=auth(owner)).json()
    assert cancelled["status"] == "cancelled" and [p["phase"] for p in cancelled["plies"]] == [
        p["phase"] for p in done["plies"]
    ]
