"""Settings, column templates, export of all data, and wiping everything."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, Path, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.background import BackgroundTask

from trade_ledger.metrics.engine import AnalysisEngine
from trade_ledger.store.db import Store
from trade_ledger.store.export import write_export
from trade_ledger.workspace.selection import SelectionStore

router = APIRouter(prefix="/api", tags=["settings"])

# The exact text a person types to confirm a wipe. The server checks it too.
WIPE_PHRASE = "delete all my data"
DEMO_CONFIRMATION = "remove demo trades"
STARTING_EQUITY_KEY = "starting_equity"
PRIVACY_KEY = "privacy"
LLM_NOTE = (
    "The Coach report is always computed on this computer with fixed rules. An AI provider you "
    "choose (GLM or Kimi) can add a plain-language summary and answer questions. It only "
    "rewords computed results, and every number it writes is checked."
)


class PrivacyIn(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    aggregates_only: bool = True
    include_notes: bool = False
    include_trade_rows: bool = False


class SettingsIn(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    starting_equity: float | None = Field(default=None, gt=0, le=1e12)
    privacy: PrivacyIn | None = None
    import_timezone: str | None = Field(default=None, max_length=64)

    @field_validator("import_timezone")
    @classmethod
    def _valid_import_timezone(cls, value: str | None) -> str | None:
        if value is not None:
            try:
                ZoneInfo(value)
            except (ZoneInfoNotFoundError, ValueError) as exc:
                raise ValueError("Choose a known timezone.") from exc
        return value


class TemplateRename(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    name: str = Field(min_length=1, max_length=80)


class WipeBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    confirm: str


def _store(request: Request) -> Store:
    store: Store = request.state.journal.store
    return store


def _privacy(store: Store) -> dict[str, bool]:
    saved = store.get_preferences().get(PRIVACY_KEY, {})
    merged = PrivacyIn.model_validate({**PrivacyIn().model_dump(), **saved})
    if merged.aggregates_only:  # the master switch wins
        merged = PrivacyIn(aggregates_only=True)
    return merged.model_dump()


def _settings_out(store: Store) -> dict[str, Any]:
    raw = store.get_setting(STARTING_EQUITY_KEY)
    return {
        "starting_equity": float(raw) if raw is not None else None,
        "privacy": _privacy(store),
        "import_timezone": store.get_setting("import_timezone") or "UTC",
        "llm": {"provider": "cloud", "note": LLM_NOTE},
        "data": {
            "trades": store.count_trades(),
            "imports": len(store.list_imports()),
            "templates": len(store.list_templates()),
        },
        "wipe_phrase": WIPE_PHRASE,
    }


class DemoRemoval(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    confirm: str
    import_ids: list[Annotated[str, Field(pattern=r"^[a-f0-9]{32}$")]]


@router.get("/journal-status")
def journal_status(request: Request) -> dict[str, int]:
    return _store(request).journal_status()


@router.get("/demo-imports")
def demo_imports(request: Request) -> list[dict[str, Any]]:
    return _store(request).demo_records()


@router.post("/demo-imports/remove")
def remove_demo_imports(request: Request, body: DemoRemoval) -> dict[str, Any]:
    if body.confirm != DEMO_CONFIRMATION:
        raise HTTPException(status_code=422, detail="Type 'remove demo trades' to confirm.")
    store = _store(request)
    removed = store.remove_demo(body.import_ids)
    if removed is None:
        raise HTTPException(status_code=409, detail="The list changed. Refresh before removing.")
    failures = 0
    if removed:
        engine: AnalysisEngine = request.state.journal.analysis
        engine.reset()
        selections: SelectionStore = request.state.journal.selections
        selections.clear()
    for item in removed:
        import_id = item["id"]
        for path in (
            store.raw_dir / f"{import_id}.parquet",
            store.rejected_dir / f"{import_id}.csv",
        ):
            try:
                path.unlink(missing_ok=True)
            except OSError:
                failures += 1
    return {
        "imports": len(removed),
        "trades": sum(row["trades"] for row in removed),
        "files_pending": failures,
    }


@router.get("/settings")
def get_settings(request: Request) -> dict[str, Any]:
    return _settings_out(_store(request))


@router.put("/settings")
def put_settings(request: Request, body: SettingsIn) -> dict[str, Any]:
    store = _store(request)
    if "starting_equity" in body.model_fields_set:
        if body.starting_equity is None:
            store.delete_setting(STARTING_EQUITY_KEY)
        else:
            store.set_setting(STARTING_EQUITY_KEY, repr(float(body.starting_equity)))
    if body.import_timezone is not None:
        store.set_setting("import_timezone", body.import_timezone)
    if body.privacy is not None:
        privacy = body.privacy
        if privacy.aggregates_only:
            privacy = PrivacyIn(aggregates_only=True)
        store.set_preference(PRIVACY_KEY, privacy.model_dump())
    return _settings_out(store)


@router.patch("/templates/{fingerprint}")
def rename_template(
    request: Request,
    fingerprint: Annotated[str, Path(min_length=1, max_length=128)],
    body: TemplateRename,
) -> dict[str, Any]:
    store = _store(request)
    if not store.rename_template(fingerprint, body.name.strip()):
        raise HTTPException(status_code=404, detail="No such column template.")
    return {"fingerprint": fingerprint, "name": body.name.strip()}


@router.delete("/templates/{fingerprint}", status_code=204)
def delete_template(
    request: Request, fingerprint: Annotated[str, Path(min_length=1, max_length=128)]
) -> None:
    if not _store(request).delete_template(fingerprint):
        raise HTTPException(status_code=404, detail="No such column template.")


@router.get("/export")
def export_all(request: Request) -> FileResponse:
    """A zip with every trade, import, view, template, report, setting, and original file."""
    store = _store(request)
    path = store.staging_dir / f"export-{uuid.uuid4().hex}.zip"
    write_export(store, path)
    stamp = datetime.now(UTC).strftime("%Y%m%d")
    return FileResponse(
        path,
        media_type="application/zip",
        filename=f"trade-ledger-export-{stamp}.zip",
        background=BackgroundTask(lambda: path.unlink(missing_ok=True)),
    )


@router.post("/wipe")
def wipe_everything(request: Request, body: WipeBody) -> dict[str, Any]:
    """Delete all data. Needs the exact confirmation phrase, which the screen asks you to type."""
    if body.confirm != WIPE_PHRASE:
        raise HTTPException(
            status_code=422, detail=f'To wipe everything, send the phrase "{WIPE_PHRASE}".'
        )
    removed = _store(request).wipe()
    engine: AnalysisEngine = request.state.journal.analysis
    engine.reset()
    selections: SelectionStore = request.state.journal.selections
    selections.clear()
    # Saved AI provider keys live in the system keychain, outside the data folder. Remove them too.
    llm: Any = request.state.journal.llm
    keys = 0
    for provider in llm.providers:
        try:
            if llm.secrets.get(provider):
                llm.secrets.delete(provider)
                keys += 1
        except Exception:  # noqa: BLE001 - a keychain problem must not undo the wipe
            continue
    removed["api_keys"] = keys
    return {"wiped": True, "removed": removed}


class DiagnosticsOut(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    version: str
    database_bytes: int
    schema_version: int
    database: str


@router.get("/diagnostics", response_model=DiagnosticsOut)
def diagnostics(request: Request) -> dict[str, str | int]:
    """Only explicitly allowed non-journal fields can be exported."""
    from trade_ledger import __version__
    from trade_ledger.store.db import SCHEMA_STEPS

    store = _store(request)
    return {
        "version": __version__,
        "database_bytes": store.db_path.stat().st_size,
        "schema_version": len(SCHEMA_STEPS),
        "database": str(store.health_check()["database"]),
    }
