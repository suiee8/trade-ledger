"""Malicious-file corpus. Each file is refused or gets a structured error, never a 500."""

from __future__ import annotations

import io
import os
import random
import subprocess
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from trade_ledger.main import create_app
from trade_ledger.security.scanner import detect_scanner
from trade_ledger.settings import Settings

from .live_api import live_api

SAFE_CSV = b"Symbol,Side,Qty\nAAPL,long,1\n"


@pytest.fixture(scope="module")
def client(tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    settings = Settings.model_validate(
        {"data_dir": str(tmp_path_factory.mktemp("corpus") / "data"), "max_upload_mb": 50}
    )
    if os.getenv("LEDGER_VERIFY_LIVE") == "1":
        settings.persist_journal = True
        settings.scanner = "off"
        with live_api(settings) as remote:
            yield remote
    else:
        with TestClient(create_app(settings), base_url="http://127.0.0.1") as local:
            yield local


def test_readiness_acl(client: TestClient) -> None:
    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["checks"]["data_dir_private"] is True


def _zip(members: dict[str, bytes], compression: int = zipfile.ZIP_DEFLATED) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=compression) as archive:
        for name, data in members.items():
            archive.writestr(name, data)
    return buffer.getvalue()


def _upload(client: TestClient, name: str, content: bytes) -> Any:
    response = client.post(
        "/api/imports/preview",
        params={"filename": name},
        content=content,
        headers={"content-type": "application/octet-stream"},
    )
    assert response.status_code < 500, (name, response.status_code, response.text[:300])
    text = response.text
    assert "Traceback" not in text
    assert "/vercel/" not in text and "site-packages" not in text
    if response.status_code >= 400:
        assert "code" in response.json()["error"]
    return response


def _refused(client: TestClient, name: str, content: bytes, code: str | None = None) -> None:
    response = _upload(client, name, content)
    assert response.status_code in {400, 413, 415, 422}, response.text
    if code is not None:
        assert response.json()["error"]["code"] == code


def test_zip_bomb_is_refused(client: TestClient) -> None:
    bomb = _zip({"xl/workbook.xml": b"<workbook/>", "xl/worksheets/sheet1.xml": b"0" * 120_000_000})
    _refused(client, "bomb.xlsx", bomb, "archive_compression_ratio")


def test_zip_slip_path_is_refused(client: TestClient) -> None:
    _refused(
        client,
        "slip.xlsx",
        _zip({"xl/workbook.xml": b"<workbook/>", "../../evil.sh": b"x"}),
        "archive_path_traversal",
    )


def test_zip_with_too_many_entries_is_refused(client: TestClient) -> None:
    members = {"xl/workbook.xml": b"<workbook/>"}
    members.update({f"xl/pad/{i}.xml": b"<a/>" for i in range(5200)})
    _refused(client, "many.xlsx", _zip(members))


def test_macro_enabled_workbook_is_refused(client: TestClient) -> None:
    _refused(
        client,
        "macro.xlsx",
        _zip({"xl/workbook.xml": b"<workbook/>", "xl/vbaProject.bin": b"\xd0\xcf\x11\xe0"}),
    )


def test_workbook_with_external_links_is_refused(client: TestClient) -> None:
    _refused(
        client,
        "linked.xlsx",
        _zip(
            {
                "xl/workbook.xml": b"<workbook/>",
                "xl/externalLinks/externalLink1.xml": b"<externalLink/>",
            }
        ),
    )


@pytest.mark.parametrize("name", ["fake.xlsx", "fake.xls", "fake.csv", "fake.json", "fake.txt"])
def test_wrong_magic_bytes_are_refused(client: TestClient, name: str) -> None:
    _refused(client, name, b"MZ\x90\x00\x03\x00\x00\x00" + b"\x00" * 64)
    _refused(client, name, b"\x7fELF\x02\x01\x01\x00" + b"\x00" * 64)


def test_unsupported_types_are_refused_by_content_and_extension(client: TestClient) -> None:
    _refused(client, "doc.pdf", b"%PDF-1.7\n" + SAFE_CSV)
    _refused(client, "page.html", b"<html><script>alert(1)</script></html>")
    _refused(client, "archive.zip", _zip({"a.csv": SAFE_CSV}))


def test_polyglot_files_are_refused(client: TestClient) -> None:
    _refused(client, "poly.csv", b"%PDF-1.7\n" + SAFE_CSV)
    _refused(client, "poly2.csv", b"<script>alert(1)</script>\n" + SAFE_CSV)
    _refused(client, "poly3.csv", b"PK\x03\x04" + SAFE_CSV)
    _refused(client, "poly4.xlsx", SAFE_CSV + _zip({"xl/workbook.xml": b"<workbook/>"}))


def test_dde_formula_is_refused(client: TestClient) -> None:
    _refused(client, "dde.csv", b"Symbol,Note\nAAPL,=cmd|' /C calc'!A0\n", "dde_formula")


def test_oversized_rows_and_columns_do_not_crash(client: TestClient) -> None:
    wide = (
        ",".join(f"c{i}" for i in range(5000)) + "\n" + ",".join("1" for _ in range(5000))
    ).encode()
    _refused(client, "wide.csv", wide)
    _refused(client, "longcell.csv", b"Symbol,Note\nAAPL," + b"A" * 5_000_000 + b"\n")


def test_deeply_nested_json_does_not_crash(client: TestClient) -> None:
    _refused(client, "deep.json", b"[" * 200_000 + b"]" * 200_000)
    _refused(client, "deep2.json", b'{"a":' * 50_000 + b"1" + b"}" * 50_000)


def test_json_with_prototype_keys_is_inert(client: TestClient) -> None:
    payload = (
        b'[{"__proto__": {"polluted": true}, "constructor": {"prototype": {"x": 1}}, '
        b'"symbol": "AAPL", "side": "long", "qty": 1}]'
    )
    _upload(client, "proto.json", payload)
    assert client.get("/health").status_code == 200


def test_eicar_is_refused_when_a_scanner_is_present(tmp_path: Path) -> None:
    scanner = os.getenv("LEDGER_VERIFY_AV") or detect_scanner()
    if not scanner:
        pytest.skip("EICAR needs ClamAV or Windows Defender.")
    data_dir = tmp_path / "data"
    if os.name == "nt":
        # Python's private temp folders carry explicit group entries. Give only
        # this empty fixture the current user's ACL before the API verifies it.
        data_dir.mkdir()
        system = Path(os.environ["SystemRoot"]) / "System32"
        user = subprocess.check_output([str(system / "whoami.exe")], text=True).strip()
        subprocess.run(
            [
                str(system / "icacls.exe"),
                str(data_dir),
                "/inheritance:r",
                "/grant:r",
                f"{user}:(OI)(CI)F",
                "/remove",
                "*S-1-3-4",
                "*S-1-5-18",
                "*S-1-5-32-544",
            ],
            check=True,
        )
    config = Settings.model_validate(
        {"data_dir": str(data_dir), "persist_journal": True, "scanner": scanner}
    )
    eicar = rb"X5O!P%@AP[4\PZX54(P^)7CC)7}$" + b"EICAR-STANDARD-" + b"ANTIVIRUS-TEST-FILE!$H+H*"
    with live_api(config) as scanning:
        clean = _upload(scanning, "safe.csv", SAFE_CSV)
        assert clean.status_code == 200 and clean.json()["scan"] == "clean"
        _refused(scanning, "eicar.csv", eicar, "malware_detected")


def test_random_bytes_never_raise_an_unhandled_exception(client: TestClient) -> None:
    rng = random.Random(1234)
    names = ["a.csv", "a.tsv", "a.txt", "a.json", "a.xlsx", "a.xls"]
    for index in range(36):
        blob = rng.randbytes(rng.randint(0, 4096))
        _upload(client, names[index % len(names)], blob)


def test_mutated_valid_files_never_raise_an_unhandled_exception(client: TestClient) -> None:
    rng = random.Random(99)
    base = bytearray(b"Symbol,Side,Qty,Entry Time\nAAPL,long,1,2026-01-01 10:00\n" * 20)
    for _ in range(20):
        mutated = bytearray(base)
        for _ in range(rng.randint(1, 30)):
            mutated[rng.randrange(len(mutated))] = rng.randrange(256)
        _upload(client, "mutated.csv", bytes(mutated))
    assert client.get("/health").status_code == 200


@pytest.mark.parametrize(
    "xml",
    [
        b'<!DOCTYPE x [<!ENTITY a SYSTEM "file:///nonexistent">]><x>&a;</x>',
        b'<!DOCTYPE x [<!ENTITY a "ha"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><x>&b;</x>',
        b"<workbook>",
    ],
)
def test_unsafe_xml(client: TestClient, xml: bytes) -> None:
    _refused(client, "unsafe.xlsx", _zip({"xl/workbook.xml": xml}), "unsafe_xml")


def test_truncated_and_nested_inputs(client: TestClient) -> None:
    _refused(client, "broken.xlsx", _zip({"xl/workbook.xml": b"<workbook/>"})[:-20])
    _refused(client, "nested.json", b"[" * 35 + b"0" + b"]" * 35, "json_too_deep")
    _refused(client, "large.csv", SAFE_CSV + b"x" * 33000 + b",long,1\n", "cell_too_long")


def test_original_discarded(tmp_path: Path) -> None:
    with TestClient(
        create_app(Settings.model_validate({"data_dir": tmp_path, "persist_journal": True})),
        base_url="http://127.0.0.1",
    ) as session:
        result = _upload(session, "safe.csv", SAFE_CSV)
        assert result.status_code == 200
        assert result.json()["scan"] == "not_scanned"
        staged = list(tmp_path.rglob("*.bin"))
        assert len(staged) == 1
        assert SAFE_CSV not in staged[0].read_bytes()
        assert b'["AAPL","long","1"]' in staged[0].read_bytes()


@given(
    blob=st.binary(max_size=4096),
    suffix=st.sampled_from(["csv", "xlsx", "json", "xls", "tsv", "txt"]),
)
@settings(max_examples=12, deadline=None)
def test_fuzz_upload(client: TestClient, blob: bytes, suffix: str) -> None:
    _upload(client, "input." + suffix, blob)


def test_legacy_workbook_in_worker(client: TestClient) -> None:
    source = (Path(__file__).parent / "fixtures" / "legacy.xls").read_bytes()
    accepted = _upload(client, "legacy.xls", source)
    assert accepted.status_code == 200
    assert "SAMPLE" in accepted.text
    _refused(client, "truncated.xls", source[:256])
    _refused(client, "macro.xls", source + "_VBA_PROJECT".encode("utf-16-le"), "macro_enabled")
