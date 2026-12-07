"""Real Postgres and RabbitMQ (Testcontainers); a JWKS and a stand-in for `analysis` served from
threads. The stand-in answers from a golden case's lines, as the real service would."""

import json
import threading
import time
import uuid
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from testcontainers.community.postgres import PostgresContainer
from testcontainers.community.rabbitmq import RabbitMqContainer

CONTRACTS = Path("/contracts")
if not CONTRACTS.is_dir():
    CONTRACTS = Path(__file__).resolve().parents[3] / "contracts"
FIXTURES = CONTRACTS / "fixtures" / "review"
ISSUER = "royale-gambit"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def case(name: str) -> dict[str, Any]:
    cases = json.loads((FIXTURES / "cases.json").read_text())["cases"]
    return next(c for c in cases if c["name"] == name)


def token(sub: uuid.UUID | None = None) -> str:
    claims = {"sub": str(sub or uuid.uuid4()), "iss": ISSUER, "exp": int(time.time()) + 600}
    return jwt.encode(claims, KEY, algorithm="RS256", headers={"kid": "test"})


def pgn(c: dict[str, Any]) -> str:
    fen = c["start_fen"]
    tags = "" if fen.startswith("rnbqkbnr/pppppppp") else f'[SetUp "1"]\n[FEN "{fen}"]\n'
    return f'[White "W"]\n[Black "B"]\n[Result "*"]\n{tags}\n' + " ".join(c["sans"]) + " *"


class Analysis:
    """Answers POST /v1/analysis/batch from cases' lines, keyed by start FEN and moves."""

    def __init__(self) -> None:
        self.lines: dict[tuple[str, tuple[str, ...]], list[Any]] = {}
        self.calls: list[int] = []  # how many positions each call asked for
        self.delay = 0.0
        self.fail = False

    def learn(self, c: dict[str, Any]) -> None:
        # Two cases play the same moves (the Greek gift, winning or not): the first one answers.
        for i, p in enumerate(c["positions"]):
            self.lines.setdefault((c["start_fen"], tuple(c["moves"][:i])), p["lines"])

    def answer(self, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        time.sleep(self.delay)
        if self.fail:
            return 503, {"type": "about:blank", "title": "Service Unavailable", "status": 503}
        self.calls.append(len(body["positions"]))
        results = []
        for index, pos in enumerate(body["positions"]):
            lines = self.lines[(pos["fen"], tuple(pos.get("moves", [])))]
            results.append(
                {
                    "index": index,
                    "lines": [
                        {"multipv": k + 1, "depth": body["depth"], **ln}
                        for k, ln in enumerate(lines)
                    ],
                }
            )
        return 200, {"results": list(reversed(results))}  # any order: the index says which


def serve(handle: Any) -> Iterator[str]:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args: Any) -> None:
            pass

        def _send(self, status: int, body: Any) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Retry-After", "0")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            self._send(*handle("GET", None))

        def do_POST(self) -> None:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            self._send(*handle("POST", body))

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


@pytest.fixture(scope="session")
def jwks_url() -> Iterator[str]:
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key()))
    keys = {"keys": [{**jwk, "kid": "test", "alg": "RS256", "use": "sig"}]}
    yield from serve(lambda method, body: (200, keys))


@pytest.fixture(scope="session")
def analysis() -> Iterator[tuple[Analysis, str]]:
    stub = Analysis()
    for c in json.loads((FIXTURES / "cases.json").read_text())["cases"]:
        stub.learn(c)
    for url in serve(lambda method, body: stub.answer(body)):
        yield stub, url


@pytest.fixture(scope="session")
def postgres_url() -> Iterator[str]:
    with PostgresContainer("postgres:19.0-trixie", driver="psycopg") as pg:
        yield pg.get_connection_url()


@pytest.fixture(scope="session")
def rabbitmq_url() -> Iterator[str]:
    with RabbitMqContainer("rabbitmq:4.4.1-management-alpine") as mq:
        params = mq.get_connection_params()
        host, port = params.host, params.port
        yield f"amqp://guest:guest@{host}:{port}/"
