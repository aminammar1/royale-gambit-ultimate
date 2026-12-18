"""Access tokens issued by auth-profile, checked against its published keys (as games does): the
gateway checked the token already; this service checks it again to know, from `sub`, whose
reviews these are."""

import asyncio
import uuid
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Request

from service import store


class Verifier:
    def __init__(self, jwks_url: str, issuer: str) -> None:
        # Keys cached and fetched again when a token names one not seen (a key rotation).
        self.keys = jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=600, timeout=5)
        self.issuer = issuer

    def subject(self, token: str) -> uuid.UUID:
        key = self.keys.get_signing_key_from_jwt(token).key
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],  # pinned: no "none", no RS256-to-HS256 trick
            issuer=self.issuer,
            leeway=30,
            options={"require": ["exp", "sub"], "verify_aud": False},
        )
        return uuid.UUID(claims["sub"])


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})


async def owner(request: Request) -> uuid.UUID:
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise _unauthorized("a bearer token is needed")
    verifier: Verifier = request.app.state.verifier
    try:
        user = await asyncio.to_thread(verifier.subject, token)
    except (jwt.PyJWTError, ValueError) as exc:
        raise _unauthorized("invalid token") from exc
    # A token issued before its account was deleted lives on for minutes: it asks for nothing more.
    if await store.deleted(request.app.state.engine, user):
        raise _unauthorized("this account was deleted")
    return user


Owner = Annotated[uuid.UUID, Depends(owner)]
