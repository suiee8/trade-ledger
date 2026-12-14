"""Real Authlib exchanges against a local transport and ephemeral RSA test key."""

from __future__ import annotations

import base64
import hashlib
import time
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx2 as httpx
import pytest
from fastapi.testclient import TestClient
from joserfc import jwt
from joserfc.jwk import RSAKey

from trade_ledger.main import create_app
from trade_ledger.security.auth import SESSION_COOKIE, SessionStore
from trade_ledger.settings import Settings

ORIGIN = "https://ledger.example"
KEY = RSAKey.generate_key(2048, parameters={"kid": "sample"})


def hosted(tmp_path: Path, rate: int = 100, *, multi: bool = False) -> Any:
    app = create_app(
        Settings.model_validate(
            dict(
                data_dir=tmp_path,
                public=True,
                allowed_hosts="ledger.example",
                cors_origins=ORIGIN,
                google_client_id="client",
                google_client_secret="mock",
                session_secret="a" * 32,
                google_redirect_uri=ORIGIN + "/api/auth/callback",
                auth_allowed_emails="" if multi else "owner@example.com",
                multi_user=multi,
                persist_journal=True,
                requests_per_minute=rate,
            )
        )
    )
    return TestClient(app, base_url=ORIGIN, follow_redirects=False)


def attempt(client: Any, case: str) -> Any:
    response = client.get("/api/auth/login")
    qs = parse_qs(urlsplit(str(response.headers["location"])).query)
    assert qs["code_challenge_method"] == ["S256"]
    now = int(time.time())
    claims: dict[str, Any] = dict(
        sub="123",
        iss="https://accounts.google.com",
        iat=now,
        exp=now + 100,
        nonce=qs["nonce"][0],
        email="owner@example.com",
        email_verified=True,
        aud="client",
    )
    overrides: dict[str, Any] = {
        "nonce": "bad",
        "exp": now - 5,
        "iat": now + 600,
        "aud": "other",
        "iss": "other",
        "email": "unknown@example.com",
        "email_verified": False,
        "sub": "changed",
    }
    if case in overrides:
        claims[case] = overrides[case]
    calls: list[str] = []

    def google(req: httpx.Request) -> httpx.Response:
        calls.append(req.url.host)
        if req.url.host == "www.googleapis.com":
            return httpx.Response(200, json={"keys": [KEY.as_dict(private=False)]})
        assert req.url.host == "oauth2.googleapis.com"
        verifier = parse_qs(req.content.decode())["code_verifier"][0]
        digest = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        assert digest.rstrip(b"=").decode() == qs["code_challenge"][0]
        key = RSAKey.generate_key(2048) if case == "signature" else KEY
        signed = jwt.encode({"alg": "RS256", "kid": "sample"}, claims, key)
        return httpx.Response(
            200, json=dict(access_token="mock", token_type="Bearer", id_token=signed)
        )

    client.app.state.owner.client.client_kwargs["transport"] = httpx.MockTransport(google)
    params = {"code": "once", "state": "tampered" if case == "state" else qs["state"][0]}
    result = client.get("/api/auth/callback", params=params)
    assert bool(calls) == (case != "state")
    return result


def test_session_lifecycle(tmp_path: Path) -> None:
    with hosted(tmp_path) as client:
        assert client.get("/api/trades").status_code == 401
        result = attempt(client, "ok")
        assert result.headers["location"] == "/"
        cookie = client.cookies[SESSION_COOKIE]
        assert "HttpOnly" in result.headers["set-cookie"]
        assert client.get("/api/trades").status_code == 200
        assert client.get(result.request.url).headers["location"] == "/?signin=failed"
        assert attempt(client, "ok").headers["location"] == "/"
        assert not client.app.state.sessions.validate(cookie)
        assert attempt(client, "sub").headers["location"] == "/?signin=denied"
        cookie = client.cookies[SESSION_COOKIE]
        assert client.post("/api/auth/logout").status_code == 403
        assert client.post("/api/auth/logout", headers={"Origin": ORIGIN}).status_code == 200
        assert not client.app.state.sessions.validate(cookie)
        assert client.get("/api/trades").status_code == 401


@pytest.mark.parametrize(
    "case", ["state", "nonce", "exp", "iat", "aud", "iss", "email_verified", "email", "signature"]
)
def test_reject_bad_login(tmp_path: Path, case: str) -> None:
    with hosted(tmp_path) as client:
        assert attempt(client, case).headers["location"] in ("/?signin=failed", "/?signin=denied")
        assert client.get("/api/trades").status_code == 401
        assert not (tmp_path / "owner.sub").exists()


def test_limits(tmp_path: Path) -> None:
    with hosted(tmp_path, 2) as client:
        assert [client.get("/api/auth/login").status_code for _ in range(3)] == [302, 302, 429]
    clock = [0]
    sessions = SessionStore(1800, lambda: clock[0])
    token = sessions.create()
    idle = sessions.create()
    for i in range(1, 32):
        clock[0] = i * 900
        assert sessions.validate(token)
    assert not sessions.validate(idle)
    clock[0] = 28800
    assert not sessions.validate(token)


def test_private_google_journals(tmp_path: Path) -> None:
    with hosted(tmp_path, multi=True) as client:
        assert attempt(client, "email_verified").headers["location"] == "/?signin=denied"
        assert attempt(client, "email").headers["location"] == "/"
        assert client.get("/api/trades").status_code == 200
        first = client.app.state.sessions.account(client.cookies[SESSION_COOKIE])
        saved = client.post(
            "/api/views",
            headers={"Origin": ORIGIN, "X-Ledger-Client": "web"},
            json={"name": "Private", "config": {"sort": "net_pnl_base", "dir": "asc"}},
        )
        assert saved.status_code == 201
        assert attempt(client, "sub").headers["location"] == "/"
        views = client.get("/api/views", headers={"X-Ledger-Workspace": first})
        assert views.status_code == 200
        assert "Private" not in [view["name"] for view in views.json()]
        assert not (tmp_path / "owner.sub").exists()
    with hosted(tmp_path, multi=True) as client:
        assert attempt(client, "ok").headers["location"] == "/"
        assert client.app.state.sessions.account(client.cookies[SESSION_COOKIE]) == first
        assert "Private" in [view["name"] for view in client.get("/api/views").json()]
