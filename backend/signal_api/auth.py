"""Sign-in check: who is calling, and are they allowed?

People sign in with Amazon Cognito (email + password) in the website. Cognito gives the
browser a signed "ID token", and the website sends it with every request:
    Authorization: Bearer <token>

Here we check that token without calling AWS on every request: Cognito publishes its
public signing keys at a fixed web address (no AWS keys needed to read them), we fetch
them once, and use them to confirm the token is genuine, unexpired and meant for Signal.

The person's role comes from the Cognito group they are in: admin, manager or operator.

Sign-in is switched on by two settings in backend/.env:
    COGNITO_USER_POOL_ID=us-west-2_XXXXXXXXX
    COGNITO_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
Leave them empty and the API stays open (laptop preview mode, website shows a role picker).
"""
from __future__ import annotations

import json
import time
import urllib.request
from dataclasses import dataclass
from threading import Lock

import jwt
from fastapi import Depends, HTTPException, Request

from .config import Settings, get_settings

ROLES = ("admin", "manager", "operator")  # strongest first
PUBLIC_PATHS = {"/api/health", "/api/auth/config"}


@dataclass
class User:
    email: str
    name: str
    role: str
    groups: list[str]

    def as_dict(self) -> dict:
        return {"email": self.email, "name": self.name, "role": self.role, "groups": self.groups}


def issuer(s: Settings) -> str:
    return f"https://cognito-idp.{s.cognito_region}.amazonaws.com/{s.cognito_user_pool_id}"


class _Keys:
    """Cognito's public signing keys, fetched once and refreshed at most every 10 minutes."""

    def __init__(self):
        self.lock = Lock()
        self.by_kid: dict[str, object] = {}
        self.fetched_at = 0.0

    def get(self, s: Settings, kid: str):
        with self.lock:
            if kid not in self.by_kid and time.time() - self.fetched_at > 600:
                self.by_kid = fetch_keys(s)
                self.fetched_at = time.time()
            return self.by_kid.get(kid)


def fetch_keys(s: Settings) -> dict[str, object]:
    url = issuer(s) + "/.well-known/jwks.json"
    with urllib.request.urlopen(url, timeout=10) as r:
        jwks = json.load(r)
    return {k["kid"]: jwt.PyJWK(k).key for k in jwks.get("keys", [])}


_keys = _Keys()


def verify(token: str, s: Settings) -> User:
    """Check a Cognito ID token and return who it belongs to. Raises 401 or 403."""
    try:
        kid = jwt.get_unverified_header(token).get("kid", "")
    except jwt.PyJWTError:
        raise HTTPException(401, "Sign-in token is not valid. Please sign in again.") from None
    key = _keys.get(s, kid)
    if key is None:
        raise HTTPException(401, "Sign-in token is not valid. Please sign in again.")
    try:
        claims = jwt.decode(
            token, key, algorithms=["RS256"], audience=s.cognito_client_id, issuer=issuer(s),
            options={"require": ["exp", "iss", "aud", "token_use"]}, leeway=30,
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Your sign-in has expired. Please sign in again.") from None
    except jwt.PyJWTError:
        raise HTTPException(401, "Sign-in token is not valid. Please sign in again.") from None
    if claims.get("token_use") != "id":
        raise HTTPException(401, "Sign-in token is not valid. Please sign in again.")

    groups = [g.lower() for g in claims.get("cognito:groups", [])]
    role = next((r for r in ROLES if r in groups), None)
    if role is None:
        raise HTTPException(403, "Your account has no role yet. Ask a Signal admin to add you to a group.")
    email = claims.get("email", "")
    return User(email=email, name=claims.get("name") or email, role=role, groups=groups)


def require_user(request: Request) -> User | None:
    """Applied to every API route. Returns None when sign-in is switched off (preview mode)."""
    s = get_settings()
    if not s.auth_enabled or request.url.path in PUBLIC_PATHS or request.method == "OPTIONS":
        return None
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise HTTPException(401, "Please sign in.")
    user = verify(header[7:].strip(), s)
    request.state.user = user
    return user


def require_admin(user: User | None = Depends(require_user)) -> User | None:
    """Extra check for admin-only routes (reload data, uploads, users)."""
    if user is not None and user.role != "admin":
        raise HTTPException(403, "Only Signal admins can do this.")
    return user
