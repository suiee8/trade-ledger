"""HTTP flows: preview, commit, re-import, blocking questions, downloads, and upload guards."""

import csv
import io
import zipfile
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from trade_ledger.ingest.analysis import analyze
from trade_ledger.ingest.easy import confidence_fields
from trade_ledger.ingest.options import ImportOptions
from trade_ledger.main import create_app
from trade_ledger.settings import Settings

SAMPLES = Path(__file__).resolve().parents[3] / "samples"


@pytest.fixture
def client(tmp_path: Path) -> TestClient:
    settings = Settings.model_validate({"data_dir": str(tmp_path / "data"), "max_upload_mb": 1})
    return TestClient(create_app(settings), base_url="http://127.0.0.1")


def _preview(client: TestClient, name: str, content: bytes | None = None) -> dict[str, Any]:
    body = content if content is not None else (SAMPLES / name).read_bytes()
    response = client.post(
        "/api/imports/preview",
        params={"filename": name},
        content=body,
        headers={"content-type": "application/octet-stream"},
    )
    assert response.status_code == 200, response.text
    return dict(response.json())


def _commit(client: TestClient, preview_id: str, **options: Any) -> Any:
    return client.post(f"/api/imports/{preview_id}/commit", json=options)


def test_preview_reports_layout_mapping_and_no_questions_for_ibkr(client: TestClient) -> None:
    preview = _preview(client, "ibkr_executions.csv")
    assert preview["adapter"] == "ibkr"
    assert preview["shape"] == "executions"
    assert preview["questions"] == []
    assert preview["encoding"] in {"ascii", "utf_8", "utf-8"}
    mapped = {column["header"]: column["field"] for column in preview["columns"] if column["field"]}
    assert mapped["Buy/Sell"] == "side"
    assert len(preview["sample_rows"]) == 5


def test_easy_perpetual_fills_use_execution_fields_and_keep_fractional_times(
    client: TestClient,
) -> None:
    data = (
        b"id,created_at,side,instrument_type,underlying,price,qty,trade_type,status,"
        b"liquidation_trigger_price\n"
        b"14,2026-01-06T10:00:00.900001Z,sell,perpetual_future,DEMO,110,1,liquidation,confirmed,99\n"
        b"13,2026-01-06T10:00:00.900002Z,sell,perpetual_future,OTHER,215,1,liquidation,confirmed,190\n"
        b"11,2026-01-06T10:00:00.123Z,buy,perpetual_future,DEMO,100,1,trade,confirmed,\n"
        b"12,2026-01-06T10:00:00.124Z,buy,perpetual_future,OTHER,200,1,trade,confirmed,\n"
    )
    preview = _preview(client, "export-trades.csv", data)
    assert (preview["adapter"], preview["shape"], preview["questions"]) == (
        "perpetual_fills",
        "executions",
        [],
    )
    mapped = {column["header"]: column["field"] for column in preview["columns"]}
    assert mapped["underlying"] == "symbol"
    assert mapped["created_at"] == "fill_time"
    assert mapped["price"] == "fill_price"
    assert mapped["id"] is None
    assert mapped["liquidation_trigger_price"] is None

    imported = _commit(client, preview["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    assert (imported.json()["inserted"], imported.json()["rejected"]) == (2, 0)
    trades = {row["symbol"]: row for row in client.get("/api/trades").json()}
    assert set(trades) == {"DEMO", "OTHER"}
    assert trades["DEMO"]["side"] == "long"
    assert trades["DEMO"]["net_pnl"] == pytest.approx(10)
    assert trades["DEMO"]["asset_class"] == "perpetual_future"
    assert datetime.fromisoformat(trades["DEMO"]["entry_time"]).microsecond == 123000
    assert datetime.fromisoformat(trades["DEMO"]["exit_time"]).microsecond == 900001


def test_perpetual_fill_validation_survives_column_remapping(client: TestClient) -> None:
    data = (
        b"id,created_at,side,instrument_type,underlying,price,qty,trade_type,status\n"
        b"11,2026-01-06T10:00:00.123Z,buy,perpetual_future,DEMO,100,1,trade,confirmed\n"
        b"12,2026-01-06T10:00:00.456Z,sell,perpetual_future,DEMO,150,1,trade,pending\n"
        b"13,2026-01-06T10:00:00.789Z,sell,perpetual_future,DEMO,110,1,trade,confirmed\n"
    )
    preview = _preview(client, "export-trades.csv", data)
    imported = _commit(
        client,
        preview["preview_id"],
        easy_import="confirm",
        mapping={"created_at": "entry_time", "instrument_type": "order_type", "status": None},
    )
    assert imported.status_code == 200, imported.text
    assert (imported.json()["inserted"], imported.json()["rejected"]) == (1, 1)
    trade = client.get("/api/trades").json()[0]
    assert trade["exit_price"] == pytest.approx(110)
    assert trade["asset_class"] == "perpetual_future"


def test_round_trip_fractional_times_keep_offsets(client: TestClient) -> None:
    data = (
        b"trade_id,symbol,side,entry_time,exit_time,qty,entry_price,exit_price\n"
        b"example-1,DEMO,long,2026-01-06T15:30:00.125+05:30,"
        b"2026-01-06T10:00:00.987654Z,1,100,110\n"
    )
    preview = _preview(client, "round-trip.csv", data)
    imported = _commit(client, preview["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    assert (imported.json()["inserted"], imported.json()["rejected"]) == (1, 0)
    trade = client.get("/api/trades").json()[0]
    assert datetime.fromisoformat(trade["entry_time"]) == datetime(
        2026, 1, 6, 10, 0, 0, 125000, tzinfo=UTC
    )
    assert datetime.fromisoformat(trade["exit_time"]).microsecond == 987654


def test_review_explicit_csv_layout_prepares_records_without_saving(client: TestClient) -> None:
    body = (
        b"Exchange report\nMarket;Opening;Closing;Side;Volume;Net\n"
        b"DEMO;2026-01-06T10:00:00Z;2026-01-06T11:00:00Z;long;1,5;12,50\n"
    )
    upload = client.post(
        "/api/imports/preview",
        params={"filename": "report.csv", "delimiter": ";", "header_row": 2},
        content=body,
    )
    assert upload.status_code == 200, upload.text
    preview = upload.json()
    assert preview["header_record"] == 2
    assert preview["delimiter"] == ";"
    assert "fill_time" in preview["mapping_fields"]
    preview_id = preview["preview_id"]
    options = {
        "shape": "round_trip",
        "decimal": "comma",
        "mapping": {
            "Market": "symbol",
            "Opening": "entry_time",
            "Closing": "exit_time",
            "Side": "side",
            "Volume": "qty",
            "Net": "net_pnl",
        },
    }
    assert client.post(f"/api/imports/{preview_id}/review", json=options).json()["accepted"] == 1
    assert client.post(f"/api/imports/{preview_id}/review", json=options).json()["rejected"] == 0
    assert client.get("/api/imports").json() == []
    assert client.get("/api/trades").json() == []
    imported = _commit(client, preview_id, **options)
    assert imported.status_code == 200, imported.text
    assert imported.json()["inserted"] == 1
    assert client.get("/api/trades").json()[0]["net_pnl"] == pytest.approx(12.5)


def test_production_journal_hides_and_removes_verified_demo_only(tmp_path: Path) -> None:
    sample = (SAMPLES / "synthetic_preview.csv").read_bytes()
    settings = Settings(data_dir=tmp_path, allow_sample_imports=True)
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as test_client:
        demo = _preview(test_client, "renamed.csv", sample)
        seeded = _commit(test_client, demo["preview_id"]).json()
        assert seeded["inserted"] == 1000
        ordinary = (
            b"trade_id,symbol,side,entry_time,exit_time,qty,net_pnl\n"
            b"mine,EXAMPLE,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,1,15\n"
        )
        personal = _preview(test_client, "synthetic_preview.csv", ordinary)
        imported = _commit(test_client, personal["preview_id"]).json()
        assert imported["inserted"] == 1

    with TestClient(
        create_app(settings.model_copy(update={"allow_sample_imports": False})),
        base_url="http://127.0.0.1",
    ) as personal_client:
        assert personal_client.get("/api/journal-status").json() == {
            "trades": 1,
            "activity_events": 0,
        }
        table = personal_client.get("/api/trades/page").json()
        assert [row["symbol"] for row in table["rows"]] == ["EXAMPLE"]
        assert personal_client.get("/api/dashboard").json()["report"]["sample"]["trades"] == 1
        exported = personal_client.get("/api/export")
        assert exported.status_code == 200
        with zipfile.ZipFile(io.BytesIO(exported.content)) as archive:
            assert [name for name in archive.namelist() if name.startswith("raw/")] == [
                f"raw/{imported['import_id']}.parquet"
            ]
            trades = csv.DictReader(io.StringIO(archive.read("trades.csv").decode()))
            assert [row["symbol"] for row in trades] == ["EXAMPLE"]
        rejected = personal_client.post(
            "/api/imports/preview",
            params={"filename": "another-name.csv"},
            content=sample,
        )
        assert rejected.json()["error"]["code"] == "demo_file"
        records = personal_client.get("/api/demo-imports").json()
        assert [(item["filename"], item["trades"]) for item in records] == [("renamed.csv", 1000)]
        endpoint = "/api/demo-imports/remove"
        assert (
            personal_client.post(endpoint, json={"confirm": "", "import_ids": []}).status_code
            == 422
        )
        confirm: dict[str, Any] = {"confirm": "remove demo trades", "import_ids": []}
        assert personal_client.post(endpoint, json=confirm).status_code == 409
        confirm["import_ids"] = [records[0]["id"]]
        assert personal_client.post(endpoint, json=confirm).json() == {
            "imports": 1,
            "trades": 1000,
            "files_pending": 0,
        }
        assert personal_client.get("/api/demo-imports").json() == []
        assert personal_client.get("/api/journal-status").json()["trades"] == 1
        assert not (tmp_path / "raw" / f"{seeded['import_id']}.parquet").exists()


def test_commit_then_reimport_is_idempotent(client: TestClient) -> None:
    preview = _preview(client, "ibkr_executions.csv")
    first = _commit(client, preview["preview_id"], template_name="IBKR export")
    assert first.status_code == 200, first.text
    body = first.json()
    assert (body["accepted"], body["inserted"], body["already_present"]) == (4, 4, 0)

    second = _commit(client, _preview(client, "ibkr_executions.csv")["preview_id"])
    assert second.json()["inserted"] == 0
    assert second.json()["already_present"] == 4

    trades = client.get("/api/trades").json()
    assert len(trades) == 4
    assert trades[0]["trade_id"].startswith("90001-90002")
    assert trades[0]["currency"] == "USD"


def test_import_selection_shows_existing_trades_even_without_base_pnl(client: TestClient) -> None:
    header = b"trade_id,symbol,side,entry_time,exit_time,qty,net_pnl,currency\n"
    dates = b",long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,1,15,"
    unrelated = _preview(client, "unrelated.csv", header + b"other,OTHER" + dates + b"USD\n")
    assert _commit(client, unrelated["preview_id"]).json()["inserted"] == 1

    data = header + b"target,DEMO" + dates + b"EUR\n"
    preview = _preview(client, "fills.csv", data)
    assert _commit(client, preview["preview_id"]).json()["inserted"] == 1
    repeat = _commit(client, _preview(client, "fills.csv", data)["preview_id"]).json()
    assert (repeat["inserted"], repeat["already_present"]) == (0, 1)

    selection = {"selection": repeat["selection_id"]}
    journal = client.get("/api/trades/page").json()
    assert {row["symbol"] for row in journal["rows"]} == {"DEMO", "OTHER"}
    focused = client.get("/api/trades/page", params=selection).json()
    assert focused["total"] == 1
    row = focused["rows"][0]
    assert row["symbol"] == "DEMO"
    assert row["net_pnl_base"] is None
    assert client.get(f"/api/trades/{row['trade_key']}/position", params=selection).json() == {
        "index": 0,
        "total": 1,
    }


def test_tradingview_asks_for_symbol_before_import(client: TestClient) -> None:
    preview = _preview(client, "tradingview_trades.csv")
    assert [q["id"] for q in preview["questions"] if q["blocking"]] == ["default_symbol"]
    refused = _commit(client, preview["preview_id"])
    assert refused.status_code == 422
    assert refused.json()["error"]["code"] == "needs_answers"

    preview = _preview(client, "tradingview_trades.csv")
    accepted = _commit(client, preview["preview_id"], default_symbol="BTCUSD")
    assert accepted.status_code == 200
    assert accepted.json()["accepted"] == 4


def test_file_with_dde_formula_is_refused_at_preview(client: TestClient) -> None:
    response = client.post(
        "/api/imports/preview",
        params={"filename": "messy_journal.csv"},
        content=(SAMPLES / "messy_journal.csv").read_bytes(),
        headers={"content-type": "application/octet-stream"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "dde_formula"


def test_content_inference_maps_unknown_columns_and_user_can_override(
    client: TestClient,
) -> None:
    content = (
        b"Zzz,Qty,Dir,When,Px in,Px out,Done,Net\n"
        b"AAPL,10,long,2026-01-06 10:00,100,101,2026-01-06 11:00,10\n"
    )
    preview = _preview(client, "custom.csv", content)
    question_ids = {q["id"] for q in preview["questions"] if q["blocking"]}
    assert question_ids == {"default_symbol"}
    assert preview["shape"] == "round_trip"
    inferred = {column["header"]: column["field"] for column in preview["columns"]}
    assert inferred["When"] == "entry_time"
    assert inferred["Dir"] == "side"
    refused = _commit(client, preview["preview_id"])
    assert refused.status_code == 422
    body = _commit(
        client,
        preview["preview_id"],
        mapping={
            "Zzz": "symbol",
            "Qty": "qty",
            "Dir": "side",
            "When": "entry_time",
            "Px in": "entry_price",
            "Px out": "exit_price",
            "Done": "exit_time",
            "Net": "net_pnl",
        },
    ).json()
    assert body["accepted"] == 1


def test_content_inference_recognizes_direction_in_unfamiliar_side_column(
    client: TestClient,
) -> None:
    content = (
        b"trade_id,symbol,Dir,entry_time,exit_time,qty,entry_price,exit_price,net_pnl\n"
        b"1,AAPL,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,10,100,101,10\n"
    )
    preview = _preview(client, "side.csv", content)
    inferred = {column["header"]: column["field"] for column in preview["columns"]}
    assert inferred["Dir"] == "side"
    assert not any(question["id"] == "side" for question in preview["questions"])


def test_missing_cost_components_make_fee_drag_unavailable_not_zero(client: TestClient) -> None:
    preview = _preview(
        client,
        "pnl_without_costs.csv",
        b"symbol,side,entry_time,exit_time,qty,net_pnl\n"
        b"AAPL,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,1,10\n",
    )
    result = _commit(client, preview["preview_id"])
    assert result.status_code == 200, result.text

    explore = client.get("/api/explore").json()
    assert explore["fee_drag"]["costs"] is None
    assert explore["fee_drag"]["gross"] is None
    assert explore["fee_drag"]["drag"] is None
    assert explore["fee_drag"]["by_symbol"] == []
    assert "Not available" in explore["fee_drag"]["rule"]


def test_user_confirmed_symbol_alias_is_applied_to_imported_trade(client: TestClient) -> None:
    preview = _preview(
        client,
        "truncated_symbol.csv",
        b"Symbol,Side,Entry Time,Exit Time,Quantity,Net P&L\n"
        b"FARTCOINU,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,1,10\n",
    )
    result = _commit(
        client,
        preview["preview_id"],
        symbol_aliases={"FARTCOINU": "FARTCOIN"},
    )
    assert result.status_code == 200, result.text
    trades = client.get("/api/trades").json()
    assert len(trades) == 1
    assert trades[0]["symbol"] == "FARTCOIN"


def test_mexc_content_import_keeps_nullable_values_and_all_order_events(client: TestClient) -> None:
    preview = _preview(client, "mexc_futures_order_history_normalized.csv")
    assert preview["header_record"] == 1
    assert preview["rows_profiled"] == 944
    assert preview["symbol_count"] == 142
    assert preview["duplicate_rows"] == 3
    assert preview["capabilities"]["has_pnl"] is False
    assert preview["capabilities"]["has_price"] is False
    assert {"hour_precision", "truncated_symbols", "duplicates"} <= set(preview["warnings"])
    assert {column["header"]: column["field"] for column in preview["columns"]}[
        "Filled Quantity"
    ] == "qty"
    assert {column["header"]: column["field"] for column in preview["columns"]}[
        "Order Value"
    ] == "notional"

    result = _commit(client, preview["preview_id"]).json()
    assert result["rows_total"] == 944
    assert result["rejected"] == 0
    assert result["duplicates_in_file"] == 3
    assert result["activity_events"] == 944
    assert result["quantity_conserved"] is True

    trades = client.get("/api/trades", params={"limit": 1000}).json()
    assert trades
    assert len({trade["trade_key"] for trade in trades}) == len(trades)
    assert all(trade["net_pnl"] is None for trade in trades)
    assert all(trade["entry_price"] is None and trade["exit_price"] is None for trade in trades)
    assert all(trade["fees"] is None for trade in trades)
    assert all(
        trade["holding_seconds"] is None or trade["holding_seconds"] >= 0 for trade in trades
    )
    availability = client.get("/api/availability").json()
    assert availability["available"] is False
    assert availability["has_pnl"] is False
    assert availability["has_prices"] is False
    assert availability["activity"]["source_events"] == 944
    assert availability["activity"]["symbols"] == 142
    assert availability["activity"]["hold_times_available"] is True
    metrics = client.get("/api/metrics").json()
    assert metrics["sample"]["trades"] == len(trades)
    assert metrics["core"]["net_pnl"] is None
    assert metrics["risk"]["drawdown"]["max_drawdown"] is None
    coach = client.post("/api/coach/report", json={}).json()
    assert coach["verdict"]["label"] == "cannot_be_assessed"
    assert coach["verdict"]["headline"] == "Cannot be assessed"
    assert coach["sample_trades"]["value"] == len(trades)


@pytest.mark.parametrize(
    "filename",
    [
        "binance_futures_eu.csv",
        "bybit_closed_pnl.csv",
        "zerodha_separate_date_time.csv",
        "mt4_open_close_times.csv",
        "preamble_totals.xlsx",
        "epoch_millisecond_times.csv",
        "date_only_trades.csv",
        "spanish_closed_trades.csv",
    ],
)
def test_synthetic_import_formats_are_readable(filename: str, client: TestClient) -> None:
    preview = _preview(client, filename)
    assert preview["shape"] in {"orders", "round_trip"}
    assert not [question for question in preview["questions"] if question["blocking"]]
    result = _commit(client, preview["preview_id"]).json()
    expected_rows = 4 if filename == "binance_futures_eu.csv" else 2
    assert result["rows_total"] == expected_rows
    assert result["accepted"] == 2
    assert result["rejected"] == 0


def test_headerless_file_requires_and_accepts_explicit_mapping(client: TestClient) -> None:
    preview = _preview(client, "headerless_trades.csv")
    blocking = {question["id"] for question in preview["questions"] if question["blocking"]}
    assert {"mapping_ambiguity", "mapping"} <= blocking
    result = _commit(
        client,
        preview["preview_id"],
        mapping={
            "Column 1": "symbol",
            "Column 2": "side",
            "Column 3": "qty",
            "Column 4": "entry_time",
            "Column 5": "exit_time",
            "Column 6": "entry_price",
            "Column 7": "exit_price",
            "Column 8": "net_pnl",
            "Column 9": None,
        },
    )
    assert result.status_code == 200, result.text
    assert result.json()["accepted"] == 2
    assert result.json()["rejected"] == 0


@pytest.mark.parametrize(
    "filename",
    [
        "mexc_futures_order_history_normalized.csv",
        "binance_futures_eu.csv",
        "bybit_closed_pnl.csv",
        "zerodha_separate_date_time.csv",
        "mt4_open_close_times.csv",
        "preamble_totals.xlsx",
        "epoch_millisecond_times.csv",
        "date_only_trades.csv",
        "headerless_trades.csv",
        "spanish_closed_trades.csv",
    ],
)
def test_renamed_columns_are_equal_or_raise_mapping_questions(
    filename: str, client: TestClient
) -> None:
    source = SAMPLES / filename
    original = _preview(client, filename)
    if [question for question in original["questions"] if question["blocking"]]:
        assert filename == "headerless_trades.csv"
        return
    original_result = _commit(client, original["preview_id"])
    assert original_result.status_code == 200, original_result.text
    original_rows = client.get("/api/trades", params={"limit": 1000}).json()
    canonical_fields = (
        "symbol",
        "side",
        "qty",
        "entry_time",
        "exit_time",
        "entry_price",
        "exit_price",
        "gross_pnl",
        "net_pnl",
        "fees",
    )
    original_canonical = sorted(
        tuple(row[field] for field in canonical_fields) for row in original_rows
    )

    if source.suffix == ".xlsx":
        from openpyxl import Workbook, load_workbook

        workbook = load_workbook(source)
        sheet = workbook.active
        assert sheet is not None
        header_row = next(
            row for row in range(1, sheet.max_row + 1) if sheet.cell(row, 1).value == "Symbol"
        )
        columns = list(range(1, sheet.max_column + 1))
        order = list(reversed(columns))
        reordered = [
            [sheet.cell(row, column).value for column in order]
            for row in range(1, sheet.max_row + 1)
        ]
        renamed_workbook = Workbook()
        renamed_sheet = renamed_workbook.active
        assert renamed_sheet is not None
        for row_index, values in enumerate(reordered, start=1):
            renamed_sheet.append(
                [f"col{column_index}" for column_index in range(1, len(values) + 1)]
                if row_index == header_row
                else values
            )
        output = io.BytesIO()
        renamed_workbook.save(output)
        renamed = output.getvalue()
    else:
        delimiter = original["delimiter"]
        rows = list(
            csv.reader(io.StringIO(source.read_text(encoding="utf-8-sig")), delimiter=delimiter)
        )
        order = list(reversed(range(len(rows[0]))))
        renamed_rows = [
            [f"col{index + 1}" for index in range(len(order))],
            *[[row[index] for index in order] for row in rows[1:]],
        ]
        output = io.StringIO()
        csv.writer(output, delimiter=delimiter, lineterminator="\n").writerows(renamed_rows)
        renamed = output.getvalue().encode("utf-8")

    renamed_preview = _preview(client, filename, renamed)
    blockers = [question for question in renamed_preview["questions"] if question["blocking"]]
    if blockers:
        assert any(
            question["id"] in {"mapping", "mapping_ambiguity", "shape", "side_mode"}
            for question in blockers
        )
        return
    result = _commit(client, renamed_preview["preview_id"])
    assert result.status_code == 200, result.text
    renamed_rows = client.get("/api/trades", params={"limit": 1000}).json()
    renamed_canonical = sorted(
        tuple(row[field] for field in canonical_fields)
        for row in renamed_rows
        if row["import_id"] == result.json()["import_id"]
    )
    assert renamed_canonical == original_canonical


def test_saved_template_is_applied_to_the_same_headers_next_time(client: TestClient) -> None:
    content = (
        b"Zzz,Qty,Dir,When,Px in,Px out,Done,Net\n"
        b"AAPL,10,long,2026-01-06 10:00,100,101,2026-01-06 11:00,10\n"
    )
    mapping = {
        "Zzz": "symbol",
        "Qty": "qty",
        "Dir": "side",
        "When": "entry_time",
        "Px in": "entry_price",
        "Px out": "exit_price",
        "Done": "exit_time",
        "Net": "net_pnl",
    }
    first = _preview(client, "custom.csv", content)
    assert (
        _commit(
            client, first["preview_id"], mapping=mapping, template_name="Custom broker"
        ).status_code
        == 200
    )

    second = _preview(client, "custom.csv", content)
    sources = {column["header"]: column["source"] for column in second["columns"]}
    assert sources["Zzz"] == "template"
    fields = {column["header"]: column["field"] for column in second["columns"]}
    assert fields["Net"] == "net_pnl"
    assert [q for q in second["questions"] if q["blocking"]] == []
    templates = client.get("/api/templates").json()
    assert [template["name"] for template in templates] == ["Custom broker"]


def test_oversized_upload_is_refused_with_413(client: TestClient) -> None:
    response = client.post(
        "/api/imports/preview",
        params={"filename": "big.csv"},
        content=b"x" * (2 * 1024 * 1024),
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "too_large"


def test_zip_bomb_is_refused(client: TestClient) -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/workbook.xml", b"0" * (20 * 1024 * 1024))
    response = client.post(
        "/api/imports/preview", params={"filename": "bomb.xlsx"}, content=buffer.getvalue()
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "archive_compression_ratio"


def test_empty_upload_is_refused(client: TestClient) -> None:
    response = client.post("/api/imports/preview", params={"filename": "empty.csv"}, content=b"")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "empty_file"


def test_bad_ids_are_rejected_before_touching_disk(client: TestClient) -> None:
    assert client.post("/api/imports/../../etc/commit", json={}).status_code in {404, 422}
    assert client.get("/api/imports/not-a-real-id").status_code == 422
    assert client.get("/api/imports/0123456789abcdef0123456789abcdef").status_code == 404


def test_unknown_option_fields_are_refused(client: TestClient) -> None:
    preview = _preview(client, "ibkr_executions.csv")
    response = _commit(client, preview["preview_id"], surprise=True)
    assert response.status_code == 422


def test_preview_expires_after_commit(client: TestClient) -> None:
    preview = _preview(client, "ibkr_executions.csv")
    assert _commit(client, preview["preview_id"]).status_code == 200
    assert _commit(client, preview["preview_id"]).status_code == 404


def test_easy_template_imports_without_questions_and_is_idempotent(client: TestClient) -> None:
    template = SAMPLES.parent / "web/public/templates/trade-ledger-template.csv"
    first = _preview(client, template.name, template.read_bytes())
    assert first["questions"] == []
    assert first["warnings"] == []
    imported = _commit(client, first["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    assert imported.json()["inserted"] == 3
    assert [(issue["code"], issue["severity"]) for issue in imported.json()["issues"]] == [
        ("missing_risk", "info")
    ]
    latest = _preview(client, template.name, template.read_bytes())
    again = _commit(client, latest["preview_id"], easy_import="auto").json()
    assert (again["inserted"], again["already_present"]) == (0, 3)
    first_trade = next(
        row for row in client.get("/api/trades").json() if row["trade_id"] == "example-001"
    )
    assert first_trade["account"] == "Paper"
    assert first_trade["net_pnl"] == pytest.approx(8.50)


def test_easy_required_column_confidence_starts_at_eighty_percent() -> None:
    template = SAMPLES.parent / "web/public/templates/trade-ledger-template.csv"
    analysis = analyze(template, ImportOptions())
    quantity = next(column for column in analysis.columns if column.field == "qty")
    quantity.source = "synonym"
    quantity.match_score = 0.79
    assert confidence_fields(analysis) == ["qty"]
    quantity.match_score = 0.80
    assert confidence_fields(analysis) == []


def test_easy_defaults_infer_symbol_and_preserve_file_offsets(client: TestClient) -> None:
    data = (
        b"side,entry_time,exit_time,qty,entry_price,exit_price\n"
        b"long,2026-01-06T14:35:00+05:30,2026-01-06T15:10:00+05:30,10,188.20,189.05\n"
    )
    preview = _preview(client, "AAPL_trades.csv", data)
    imported = _commit(client, preview["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    assert {item["key"]: item["value"] for item in imported.json()["assumptions"]}[
        "default_symbol"
    ] == "AAPL"
    [trade] = client.get("/api/trades").json()
    assert trade["symbol"] == "AAPL"
    assert trade["entry_time"].startswith("2026-01-06T09:05:00")
    assert client.get("/api/settings").json()["starting_equity"] is None


def test_easy_defaults_to_unknown_and_utc_when_the_file_has_no_clues(client: TestClient) -> None:
    data = (
        b"side,entry_time,exit_time,qty,net_pnl\n"
        b"long,2026-01-06 14:35:00,2026-01-06 15:10:00,10,8.10\n"
    )
    preview = _preview(client, "portfolio-export.csv", data)
    imported = _commit(client, preview["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    assumptions = {item["key"]: item["value"] for item in imported.json()["assumptions"]}
    assert assumptions["default_symbol"] == "UNKNOWN"
    assert assumptions["timezone"] == "UTC"
    [trade] = client.get("/api/trades").json()
    assert trade["symbol"] == "UNKNOWN"
    assert trade["entry_time"].startswith("2026-01-06T14:35:00")


@pytest.mark.parametrize(
    ("valid", "expected"),
    [(19, None), (18, "confirm_valid_rows"), (10, "confirm_valid_rows"), (9, "too_few_valid_rows")],
)
def test_easy_row_gates_run_before_writing(
    client: TestClient, valid: int, expected: str | None
) -> None:
    header = "trade_id,symbol,side,entry_time,exit_time,qty,net_pnl\n"
    rows = [
        f"trade-{i},AAPL,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,"
        f"{5 if i < valid else 'bad'},10"
        for i in range(20)
    ]
    preview = _preview(client, "validation.csv", (header + "\n".join(rows) + "\n").encode())
    imported = _commit(client, preview["preview_id"], easy_import="auto")
    if expected is None:
        assert imported.status_code == 200, imported.text
        assert imported.json()["inserted"] == valid
    else:
        assert imported.json()["error"]["code"] == expected, imported.text
        assert client.get("/api/imports").json() == []
        if expected == "confirm_valid_rows":
            confirmed = _commit(client, preview["preview_id"], easy_import="confirm")
            assert confirmed.status_code == 200, confirmed.text
            assert confirmed.json()["inserted"] == valid


def test_easy_rejects_tied_required_columns(client: TestClient) -> None:
    data = (
        b"symbol,side,entry_time,exit_time,qty,quantity,net_pnl\n"
        b"AAPL,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,5,10,20\n"
    )
    preview = _preview(client, "tied.csv", data)
    result = _commit(client, preview["preview_id"], easy_import="auto")
    assert result.json()["error"]["details"]["fields"] == ["qty"], result.text
    assert client.get("/api/imports").json() == []


def test_easy_orders_net_plain_buys_and_sells_and_keeps_duplicates(client: TestClient) -> None:
    data = (
        b"UID,Timestamp,Symbol,Side,Leverage,Order Type,"
        b"Order Quantity,Filled Quantity,Order Value\n"
        b"10000001,2026-01-06 10:00:00,AAPL,buy,1,LIMIT,2,2,200\n"
        b"10000001,2026-01-06 10:00:00,AAPL,buy,1,LIMIT,2,2,200\n"
        b"10000001,2026-01-06 11:00:00,AAPL,sell,1,LIMIT,4,4,440\n"
    )
    preview = _preview(client, "mexc.csv", data)
    assert "side_mode" in [question["id"] for question in preview["questions"]]
    imported = _commit(client, preview["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    outcomes = {item["key"]: item["value"] for item in imported.json()["assumptions"]}
    assert outcomes["buy_sell"] == "netting"
    assert outcomes["duplicate_rows"] == "1"
    assert imported.json()["inserted"] == 2


def test_one_open_order_has_activity_without_closed_trades(client: TestClient) -> None:
    data = (
        b"UID,Timestamp,Symbol,Side,Leverage,Order Type,"
        b"Order Quantity,Filled Quantity,Order Value\n"
        b"10000001,2026-01-06 10:00:00,AAPL,buy,1,LIMIT,2,2,200\n"
    )
    preview = _preview(client, "orders.csv", data)
    imported = _commit(client, preview["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    assert client.get("/api/journal-status").json() == {"trades": 0, "activity_events": 1}
    assert client.get("/api/availability").json()["activity"] is not None


def test_easy_uses_saved_timezone_for_times_without_an_offset(client: TestClient) -> None:
    assert client.put("/api/settings", json={"import_timezone": "Asia/Kolkata"}).status_code == 200
    data = (
        b"symbol,side,entry_time,exit_time,qty,entry_price,exit_price,stop_loss,tags\n"
        b"AAPL,long,2026-01-06 14:35:00,2026-01-06 15:10:00,10,188.20,189.05,187.80,breakout\n"
    )
    preview = _preview(client, "trade-rows.csv", data)
    imported = _commit(client, preview["preview_id"], easy_import="auto")
    assert imported.status_code == 200, imported.text
    [trade] = client.get("/api/trades").json()
    assert trade["entry_time"].startswith("2026-01-06T09:05:00")
    assert trade["planned_risk"] == pytest.approx(4)
    assert trade["tags"] == "breakout"


@pytest.mark.parametrize(
    "step",
    [
        "raw_file",
        "rejected_file",
        "insert_frame",
        "set_setting",
        "save_template",
        "insert_activity_events",
        "record_import",
    ],
)
def test_failed_commit_retries_without_partial_rows(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, step: str, tmp_path: Path
) -> None:
    from collections.abc import Generator
    from contextlib import contextmanager

    from trade_ledger.ingest import service
    from trade_ledger.store.db import Store

    preview = _preview(client, "ibkr_executions.csv")["preview_id"]
    atomic_path = service.atomic_path

    @contextmanager
    def interrupt_file(path: Path) -> Generator[Path]:
        with atomic_path(path) as temporary:
            yield temporary
        if step == f"{path.parent.name}_file":
            raise RuntimeError("simulated write interruption")

    def interrupt(store: Store, *args: Any, **kwargs: Any) -> None:
        original(store, *args, **kwargs)
        raise RuntimeError("simulated write interruption")

    with monkeypatch.context() as patch:
        if step.endswith("_file"):
            patch.setattr(service, "atomic_path", interrupt_file)
        else:
            original = getattr(Store, step)
            patch.setattr(Store, step, interrupt)
        with pytest.raises(RuntimeError, match="simulated write interruption"):
            _commit(client, preview, starting_equity=5000, template_name="IBKR export")
    assert client.get("/api/trades").json() == []
    assert client.get("/api/imports").json() == []
    assert client.get("/api/templates").json() == []
    for directory in ("raw", "rejected"):
        assert not list((tmp_path / "data" / directory).iterdir())
    result = _commit(client, preview, starting_equity=5000, template_name="IBKR export")
    assert result.status_code == 200
    assert result.json()["inserted"] == 4
    assert result.json()["already_present"] == 0
