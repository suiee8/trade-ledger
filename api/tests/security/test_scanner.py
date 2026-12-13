from pathlib import Path
from unittest.mock import patch

import pytest

from trade_ledger.security import scanner


@pytest.mark.parametrize(
    "mode,code,status",
    [
        ("clamd", 1, "infected"),
        ("clamd", 2, "not_scanned"),
        ("clamd", 0, "clean"),
        ("defender", 2, "infected"),
        ("defender", 0, "clean"),
        ("defender", 7, "not_scanned"),
    ],
)
def test_auto_scan(mode: str, code: int, status: str) -> None:
    path = Path("file with spaces")
    with (
        patch.object(scanner.shutil, "which", return_value="clamscan" if mode == "clamd" else None),
        patch.object(scanner, "defender_path", return_value=Path("MpCmdRun.exe")),
        patch.object(scanner.subprocess, "run") as run,
    ):
        run.return_value.returncode = code
        assert scanner.scan_file(path, "auto").status == status
        assert str(path) in run.call_args.args[0]
        assert run.call_args.kwargs["close_fds"]


def test_no_scanner() -> None:
    with (
        patch.object(scanner.shutil, "which", return_value=None),
        patch.object(scanner, "defender_path", return_value=None),
    ):
        assert scanner.scan_file(Path("input"), "auto").status == "not_scanned"
