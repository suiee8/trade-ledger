"""Production access and schema invariants."""

import json
from pathlib import Path
from unittest.mock import patch

import duckdb
import pytest
from fastapi.testclient import TestClient

from trade_ledger.main import create_app
from trade_ledger.security.events import SecurityLog
from trade_ledger.settings import Settings
from trade_ledger.store.db import SCHEMA_STEPS, Store


def test_migration_replay_and_rollback(tmp_path: Path) -> None:
    store = Store(tmp_path)
    store.set_setting("marker", "saved")
    store.close()
    backups = tmp_path / "backups"
    before = set(backups.iterdir())
    Store(tmp_path).close()
    assert set(backups.iterdir()) == before
    steps = (*SCHEMA_STEPS, "CREATE TABLE transient_data (id INT)", "INVALID SQL")
    with patch("trade_ledger.store.db.SCHEMA_STEPS", steps), pytest.raises(duckdb.Error):
        Store(tmp_path)
    (snapshot,) = set(backups.iterdir()) - before
    for path in (snapshot, tmp_path / "ledger.duckdb"):
        with duckdb.connect(str(path), read_only=True) as db:
            assert db.execute("SELECT value FROM settings WHERE key='marker'").fetchone() == (
                "saved",
            )
            assert db.execute("SELECT max(version) FROM schema_version").fetchone() == (2,)
            assert ("transient_data",) not in db.execute("SHOW TABLES").fetchall()


def test_public_default_deny(tmp_path: Path) -> None:
    settings = Settings.model_validate(
        {
            "data_dir": tmp_path,
            "public": True,
            "google_client_id": "test-client",
            "google_client_secret": "mock",
            "session_secret": "x" * 32,
            "auth_allowed_emails": "owner@example.com",
            "google_redirect_uri": "https://ledger.example/api/auth/callback",
            "cors_origins": "https://ledger.example",
        }
    )
    app = create_app(settings)

    @app.get("/new-route")
    def new_route() -> bool:
        return True

    with TestClient(app, base_url="https://127.0.0.1") as client:
        assert client.get("/health").status_code == 200
        for path in ["/health/ready", "/new-route", "/api/trades", "/openapi.json"]:
            assert client.get(path).status_code == 401


def test_redacted_event(tmp_path: Path) -> None:
    events = SecurityLog(tmp_path)
    events.record("auth_failure", path="/api/auth/callback?code=private")
    events.close()
    line = (tmp_path / "logs/security.log").read_text()
    assert "private" not in line
    assert json.loads(line)["path"] == "/api/auth"


def test_diagnostics_allowlist(tmp_path: Path) -> None:
    app = create_app(Settings.model_validate({"data_dir": tmp_path}))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        report = client.get("/api/diagnostics").json()
        assert set(report) == {"version", "database", "database_bytes", "schema_version"}
        assert report["database"] == "ok"
        assert report["schema_version"] == 2
        assert str(tmp_path) not in json.dumps(report)


def test_api_log_discards_values() -> None:
    import logging

    from trade_ledger.logging_setup import EventFormatter

    record = logging.LogRecord("api", logging.ERROR, "", 1, "private %s", ("sensitive",), None)
    line = EventFormatter().format(record)
    assert json.loads(line)["event"] == "application_event"
    assert "sensitive" not in line and "private" not in line


def test_strict_request_bounds(tmp_path: Path) -> None:
    app = create_app(Settings.model_validate({"data_dir": tmp_path}))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        for payload in [{"seed": -1}, {"seed": "2"}, {"rules": {"exclude_hours": [24]}}]:
            assert client.post("/api/simulate", json={"rules": {}, **payload}).status_code == 422
