"""Use an available local scanner. Only an explicit successful scan is clean."""

from __future__ import annotations

import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

ScanStatus = Literal["clean", "not_scanned", "infected"]


@dataclass(frozen=True)
class ScanResult:
    status: ScanStatus


def defender_path() -> Path | None:
    if os.name != "nt":
        return None
    platform = (
        Path(os.environ.get("ProgramData", r"C:\ProgramData"))
        / "Microsoft"
        / "Windows Defender"
        / "Platform"
    )
    fallback = (
        Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        / "Windows Defender"
        / "MpCmdRun.exe"
    )
    candidates = [p for p in platform.glob("*/MpCmdRun.exe") if p.is_file()]
    if candidates:
        return max(candidates, key=lambda p: p.stat().st_mtime_ns)
    return fallback if fallback.is_file() else None


def detect_scanner() -> str | None:
    if shutil.which("clamscan") or shutil.which("clamdscan"):
        return "clamd"
    return "defender" if defender_path() else None


def scan_file(path: Path, mode: str, timeout: float = 120.0) -> ScanResult:
    try:
        selected = detect_scanner() if mode == "auto" else mode
        if selected == "clamd":
            exe = shutil.which("clamscan") or shutil.which("clamdscan")
            if not exe:
                return ScanResult("not_scanned")
            command = [exe, "--no-summary", str(path)]
        elif selected == "defender":
            program = defender_path()
            if not program:
                return ScanResult("not_scanned")
            command = [
                str(program),
                "-Scan",
                "-ScanType",
                "3",
                "-File",
                str(path),
                "-DisableRemediation",
            ]
        else:
            return ScanResult("not_scanned")
        completed = subprocess.run(  # noqa: S603 - fixed arguments, no shell
            command,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=timeout,
            check=False,
            close_fds=True,
        )
    except (OSError, subprocess.SubprocessError):
        return ScanResult("not_scanned")
    if completed.returncode == 0:
        return ScanResult("clean")
    if completed.returncode == (1 if selected == "clamd" else 2):
        return ScanResult("infected")
    return ScanResult("not_scanned")
