"""RFC 9457 problem details for every error response."""

from collections.abc import Mapping
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from starlette.routing import Match

from service.telemetry import current_trace_id

PROBLEM = "application/problem+json"
BASE = "https://royale-gambit.dev/problems/"


class Problem(Exception):
    """An error with its own problem type (`.../problems/<kind>`)."""

    def __init__(self, status: int, kind: str, detail: str) -> None:
        super().__init__(detail)
        self.status, self.kind, self.detail = status, kind, detail


METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")


def problem(
    request: Request,
    status: int,
    detail: str,
    headers: Mapping[str, str] | None = None,
    kind: str | None = None,
) -> JSONResponse:
    body: dict[str, object] = {
        "type": BASE + kind if kind else "about:blank",
        "title": HTTPStatus(status).phrase,
        "status": status,
        "detail": detail,
        "instance": request.url.path,
    }
    if trace_id := current_trace_id():
        body["trace_id"] = trace_id
    return JSONResponse(body, status_code=status, media_type=PROBLEM, headers=headers)


def install(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def own(request: Request, exc: Problem) -> JSONResponse:
        return problem(request, exc.status, exc.detail, kind=exc.kind)

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else HTTPStatus(exc.status_code).phrase
        if exc.status_code == 404 and detail == "Not Found":
            detail = "no such route"
        # Keep the headers the framework set, such as Allow on 405 (RFC 9110).
        headers = dict(exc.headers or {})
        if exc.status_code == 405:  # Starlette names the first route's methods only; list them all
            allowed = [
                m
                for m in METHODS
                if any(
                    r.matches({**request.scope, "method": m})[0] == Match.FULL
                    for r in request.app.router.routes
                )
            ]
            headers["Allow"] = ", ".join(allowed)
        return problem(request, exc.status_code, detail, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
        first = exc.errors()[0] if exc.errors() else {}
        where = ".".join(str(p) for p in first.get("loc", ()) if p != "body")
        detail = f"{where}: {first.get('msg', 'invalid request')}".strip(": ")
        return problem(request, 400, detail, kind="invalid-request")

    @app.exception_handler(Exception)
    async def unexpected(request: Request, exc: Exception) -> JSONResponse:
        import logging

        logging.getLogger("service").exception("unhandled error")
        return problem(request, 500, "unexpected error")
