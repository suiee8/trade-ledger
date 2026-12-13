"""Parse untrusted files in a separate process with a hard timeout."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any, cast

from pydantic import TypeAdapter

from trade_ledger.ingest.analysis import Analysis
from trade_ledger.ingest.errors import IngestError
from trade_ledger.ingest.options import ImportOptions


def run_isolated_probe(
    path: Path,
    filename: str,
    *,
    timezone: str,
    timeout_seconds: int,
    memory_mb: int,
    options: ImportOptions,
    output: Path | None = None,
    template: dict[str, str | None] | None = None,
) -> Analysis:
    """Return typed inference results without loading the raw upload in the API."""
    environment = {
        k: os.environ[k] for k in ("SYSTEMROOT", "WINDIR", "LANG", "TZ") if k in os.environ
    }
    environment.update({"OPENBLAS_NUM_THREADS": "1", "POLARS_MAX_THREADS": "2"})
    command = [
        sys.executable,
        "-I",
        "-m",
        "trade_ledger.security.worker",
        str(memory_mb),
        str(timeout_seconds),
    ]
    payload = json.dumps(
        {
            "path": str(path),
            "filename": filename,
            "timezone": timezone,
            "output": str(output) if output else None,
            "template": template,
            "options": options.model_dump(mode="json"),
        }
    ).encode()
    try:
        completed = subprocess.run(  # noqa: S603 - fixed argv, no shell
            command,
            capture_output=True,
            close_fds=True,
            timeout=timeout_seconds,
            check=False,
            env=environment,
            input=payload,
        )
    except subprocess.TimeoutExpired as exc:
        raise IngestError(
            "parse_timeout", "Reading the file took too long, so it was refused."
        ) from exc
    except OSError as exc:
        raise IngestError("parse_failed", "The file could not be read.") from exc
    if completed.returncode:
        raise IngestError("parse_failed", "The reader stopped before finishing.")
    lines = [line for line in completed.stdout.decode("utf-8", "replace").splitlines() if line]
    try:
        parsed: object = json.loads(lines[-1])
    except (IndexError, ValueError) as exc:
        raise IngestError("parse_failed", "The file crashed the reader and was refused.") from exc
    result: dict[str, Any] = (
        {str(key): value for key, value in cast("dict[Any, Any]", parsed).items()}
        if isinstance(parsed, dict)
        else {}
    )
    if result.get("ok") is not True:
        status = result.get("status", 422)
        raise IngestError(
            str(result.get("code", "parse_failed")),
            str(result.get("message", "The file could not be read.")),
            status=status if isinstance(status, int) else 422,
        )

    try:
        analysis = TypeAdapter(Analysis).validate_json(result["analysis"])
    except (ValueError, KeyError, TypeError) as exc:
        raise IngestError("parse_failed", "Invalid reader response.") from exc
    analysis.source.path = path
    analysis.source.staged = True
    return analysis
