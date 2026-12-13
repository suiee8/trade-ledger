"""HTTP routes for the Coach: report, progress stream, stored reports, export, and tools."""

from __future__ import annotations

import json
from collections.abc import Iterator
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Path, Query, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from trade_ledger.coach import export
from trade_ledger.coach.models import CoachReport
from trade_ledger.coach.service import CoachService
from trade_ledger.coach.tools import ToolBox
from trade_ledger.metrics.data import Filters
from trade_ledger.metrics.routes import FiltersIn
from trade_ledger.store.db import Store
from trade_ledger.workspace.selection import SelectionStore

router = APIRouter(prefix="/api/coach", tags=["coach"])
REPORT_ID = r"^[a-f0-9]{32}$"


class ReportBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    filters: FiltersIn = Field(default_factory=FiltersIn)
    force: bool = False


class FindingSelectionBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    filters: FiltersIn = Field(default_factory=FiltersIn)
    finding_id: str = Field(min_length=5, max_length=120)


class ToolBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False, str_max_length=5000)

    arguments: dict[str, Any] = Field(default_factory=dict[str, Any], max_length=100)


def _coach(request: Request) -> CoachService:
    service: CoachService = request.state.journal.coach
    return service


def _tools(request: Request) -> ToolBox:
    box: ToolBox = request.state.journal.tools
    return box


def _store(request: Request) -> Store:
    store: Store = request.state.journal.store
    return store


@router.post("/report")
def create_report(request: Request, body: ReportBody) -> CoachReport:
    """The Coach report for these filters. A stored report is returned if the data is unchanged."""
    return _coach(request).report(body.filters.to_filters(), force=body.force)


@router.post("/findings/selection")
def select_finding_trades(request: Request, body: FindingSelectionBody) -> dict[str, Any]:
    """Turn one finding into the set of trades behind it, for the Trades table.

    Pass the filters the report was built with. The count equals the finding's `n`.
    """
    keys = _coach(request).finding_trade_keys(body.filters.to_filters(), body.finding_id)
    if keys is None:
        raise HTTPException(
            status_code=404, detail="That finding is not in this data. Run the report again."
        )
    selections: SelectionStore = request.state.journal.selections
    selection = selections.add(keys)
    return {"selection_id": selection.selection_id, "count": len(keys)}


@router.get("/stream")
def stream_report(
    request: Request,
    force: bool = False,
    date_from: date | None = None,
    date_to: date | None = None,
    account: Annotated[list[str] | None, Query()] = None,
    symbol: Annotated[list[str] | None, Query()] = None,
    setup: Annotated[list[str] | None, Query()] = None,
    side: Annotated[list[str] | None, Query()] = None,
    tag: str | None = None,
) -> StreamingResponse:
    """Server-sent events: one event per timeline step, then `done` with the report id."""
    filters = Filters(
        date_from=date_from,
        date_to=date_to,
        accounts=tuple(account or []),
        symbols=tuple(symbol or []),
        setups=tuple(setup or []),
        sides=tuple(side or []),
        tag=tag,
    )
    service = _coach(request)

    def events() -> Iterator[str]:
        remaining = 32 * 1024 * 1024
        for event in service.stream(filters, force=force):
            payload = json.dumps(event)
            remaining -= len(payload) + 32
            if remaining < 0:
                yield (
                    'event: error\ndata: {"step":"error","status":"error",'
                    '"detail":"Narrow your selection."}\n\n'
                )
                return
            yield f"event: {event['step'] if event['step'] in ('done', 'error') else 'step'}\n"
            yield f"data: {payload}\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/reports")
def list_reports(
    request: Request, limit: Annotated[int, Query(ge=1, le=100)] = 20
) -> list[dict[str, Any]]:
    return _store(request).list_coach_reports(limit)


@router.get("/reports/{report_id}")
def get_report(request: Request, report_id: Annotated[str, Path(pattern=REPORT_ID)]) -> CoachReport:
    report = _coach(request).stored(report_id)
    if report is None:
        raise HTTPException(status_code=404, detail="No report with that id.")
    return report


@router.get("/reports/{report_id}/export")
def export_report(
    request: Request,
    report_id: Annotated[str, Path(pattern=REPORT_ID)],
    format: Annotated[str, Query(pattern="^(md|html|csv)$")] = "md",  # noqa: A002 - query name
) -> Response:
    report = _coach(request).stored(report_id)
    if report is None:
        raise HTTPException(status_code=404, detail="No report with that id.")
    if format == "html":
        return Response(export.to_html(report), media_type="text/html; charset=utf-8")
    if format == "csv":
        return Response(
            export.to_csv(report),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": (f'attachment; filename="coach-report-{report_id[:8]}.csv"')
            },
        )
    return Response(
        export.to_markdown(report),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="coach-report-{report_id[:8]}.md"'},
    )


@router.get("/tools")
def list_tools(request: Request) -> list[dict[str, Any]]:
    return _tools(request).schemas()


@router.post("/tools/{name}")
def call_tool(request: Request, name: str, body: ToolBody) -> dict[str, Any]:
    try:
        return _tools(request).call(name, body.arguments)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc.args[0])) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
