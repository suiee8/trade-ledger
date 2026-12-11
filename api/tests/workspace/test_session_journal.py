from pathlib import Path

from fastapi.testclient import TestClient

from trade_ledger.main import create_app
from trade_ledger.settings import Settings
from trade_ledger.store.db import Store


def test_page_journals_are_empty_isolated_and_discarded(tmp_path: Path) -> None:
    # A saved database can remain on disk without becoming the website journal.
    prior = Store(tmp_path)
    prior.set_setting("starting_equity", "999")
    prior.close()

    app = create_app(Settings(data_dir=tmp_path, persist_journal=False))
    base = "http://127.0.0.1"
    first = {"X-Ledger-Workspace": "a" * 32}
    second = {"X-Ledger-Workspace": "b" * 32}
    empty = {"trades": 0, "activity_events": 0}

    with TestClient(app, base_url=base) as client:
        assert client.get("/api/journal-status").status_code == 400
        initial = client.get("/api/journal-status", headers=first)
        assert initial.json() == empty
        assert initial.headers["cache-control"] == "no-store"
        assert client.get("/api/settings", headers=first).json()["starting_equity"] is None

        csv = (
            b"trade_id,symbol,side,entry_time,exit_time,qty,net_pnl\n"
            b"one,STOCK,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,1,15\n"
        )
        preview = client.post("/api/imports/preview?filename=page.csv", headers=first, content=csv)
        assert preview.status_code == 200, preview.text
        preview_id = preview.json()["preview_id"]
        path = f"/api/imports/{preview_id}/commit"
        assert client.post(path, headers=second, json={}).status_code == 404
        imported = client.post(path, headers=first, json={})
        assert imported.status_code == 200, imported.text
        assert imported.json()["inserted"] == 1

        assert client.get("/api/journal-status", headers=second).json() == empty
        report = client.get("/api/dashboard", headers=first)
        assert report.json()["report"]["sample"]["trades"] == 1
        exported = client.get("/api/export", params={"workspace": first["X-Ledger-Workspace"]})
        assert exported.status_code == 200
        assert exported.headers["cache-control"] == "no-store"
        assert client.get("/api/trades?workspace=" + first["X-Ledger-Workspace"]).status_code == 400

        assert client.delete("/api/journal-session", headers=first).status_code == 204
        assert client.get("/api/journal-status", headers=first).json() == empty

    prior = Store(tmp_path)
    try:
        assert prior.get_setting("starting_equity") == "999"
    finally:
        prior.close()
