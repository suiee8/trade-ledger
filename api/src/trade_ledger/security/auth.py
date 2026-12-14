"""Google OIDC. Only opaque handles cross the browser boundary."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from authlib.integrations.starlette_client import OAuth  # pyright: ignore[reportMissingTypeStubs]

from trade_ledger.atomic import atomic_path
from trade_ledger.settings import Settings

SESSION_COOKIE = "__Host-ledger"
FLOW_COOKIE = "__Host-ledger-flow"
ABSOLUTE_SECONDS = 8 * 3600
CALLBACK = "/api/auth/callback"


class SessionStore:
    def __init__(self, idle_seconds: float, clock: Callable[[], float] = time.monotonic) -> None:
        self.clock = clock
        self.idle = min(idle_seconds, 1800)
        self.sessions: dict[str, tuple[float, float, str]] = {}

    def create(self, account: str = "owner") -> str:
        now = self.clock()
        self.sessions = {
            k: v
            for k, v in self.sessions.items()
            if now - v[0] < ABSOLUTE_SECONDS and now - v[1] < self.idle
        }
        token = secrets.token_urlsafe(32)
        self.sessions[token] = (now, now, account)
        return token

    def validate(self, token: str | None) -> bool:
        if not token or token not in self.sessions:
            return False
        start, seen, account = self.sessions[token]
        now = self.clock()
        if now - start >= ABSOLUTE_SECONDS or now - seen >= self.idle:
            self.destroy(token)
            return False
        self.sessions[token] = (start, now, account)
        return True

    def account(self, token: str | None) -> str | None:
        if token and self.validate(token):
            return self.sessions[token][2]
        return None

    def destroy(self, token: str | None) -> None:
        if token:
            self.sessions.pop(token, None)


class GoogleOwner:
    def __init__(self, settings: Settings) -> None:
        self.redirect = settings.google_redirect_uri
        uri = urlsplit(self.redirect)
        if (
            uri.scheme != "https"
            or not uri.hostname
            or uri.username is not None
            or uri.path != CALLBACK
            or uri.query
            or uri.fragment
            or f"https://{uri.netloc}" not in settings.cors_origin_list
        ):
            raise RuntimeError("Configure an exact same-origin HTTPS Google callback.")
        self.allowed = {
            s.strip().casefold() for s in settings.auth_allowed_emails.split(",") if s.strip()
        }
        self.multi_user = settings.multi_user
        if self.multi_user and self.allowed:
            raise RuntimeError("Choose either multi-user access or an email allowlist.")
        self.client_id = settings.google_client_id
        self.secret = settings.session_secret.get_secret_value().encode()
        if (
            (not self.allowed and not self.multi_user)
            or not self.client_id
            or not settings.google_client_secret.get_secret_value()
            or len(self.secret) < 32
        ):
            raise RuntimeError(
                "Public mode requires Google credentials, owner email and session secret."
            )
        self.binding: Path = settings.data_dir / "owner.sub"
        self.pending: dict[str, tuple[float, dict[str, Any]]] = {}
        oauth: Any = OAuth()
        self.client: Any = oauth.register(
            name="google",
            client_id=self.client_id,
            client_secret=settings.google_client_secret.get_secret_value(),
            authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
            access_token_url="https://oauth2.googleapis.com/token",  # noqa: S106 - public endpoint
            jwks_uri="https://www.googleapis.com/oauth2/v3/certs",
            id_token_signing_alg_values_supported=["RS256"],
            client_kwargs={
                "scope": "openid email",
                "code_challenge_method": "S256",
                "timeout": 10,
                "trust_env": False,
                "follow_redirects": False,
            },
        )

    def start(self) -> tuple[str, dict[str, Any]]:
        now = time.monotonic()
        self.pending = {k: v for k, v in self.pending.items() if v[0] > now}
        if len(self.pending) >= 512:
            raise ValueError("Too many sign-in attempts.")
        flow = secrets.token_urlsafe(32)
        session: dict[str, Any] = {}
        self.pending[flow] = (now + 300, session)
        return flow, session

    def consume(self, flow: str) -> dict[str, Any]:
        expires, session = self.pending.pop(flow)
        if expires <= time.monotonic():
            raise ValueError("Expired sign-in attempt.")
        return session

    def accept(self, claims: dict[str, Any]) -> str | None:
        email = claims.get("email")
        sub = claims.get("sub")
        if (
            not isinstance(email, str)
            or not email.strip()
            or (not self.multi_user and email.casefold() not in self.allowed)
            or claims.get("email_verified") is not True
            or not isinstance(sub, str)
            or not sub
            or claims.get("aud") != self.client_id
        ):
            return None
        digest = hmac.new(self.secret, sub.encode(), hashlib.sha256).hexdigest()
        if self.multi_user:
            return digest
        # One API process. No await between checking and installing the binding.
        if not self.binding.exists():
            with atomic_path(self.binding) as temp:
                temp.write_text(digest, encoding="ascii")
        if hmac.compare_digest(digest, self.binding.read_text(encoding="ascii")):
            return digest
        return None
