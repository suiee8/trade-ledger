"""Run in a child process: validate and fully analyse an untrusted file, then report one JSON line.

The parent enforces the wall-clock timeout. This process also applies an address-space and CPU limit
where the operating system supports it, so a crafted file can crash or exhaust only this process.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def _report(payload: dict[str, object]) -> None:
    sys.stdout.write("\n" + json.dumps(payload) + "\n")
    sys.stdout.flush()


def main(argv: list[str]) -> int:
    from trade_ledger.security.restrictions import restrict

    restrict(int(argv[1]), int(argv[2]))
    from pydantic import TypeAdapter

    from trade_ledger.ingest.analysis import Analysis, analyze
    from trade_ledger.ingest.errors import IngestError
    from trade_ledger.ingest.fileio import validate_extension_and_content
    from trade_ledger.ingest.options import ImportOptions
    from trade_ledger.ingest.staging import convert, read_source

    try:
        request = json.load(sys.stdin)
        path = Path(request["path"])
        options = ImportOptions.model_validate(request["options"])
        if request["output"]:
            validate_extension_and_content(path, request["filename"])
            output = Path(request["output"])
            convert(path, output, options)
            path = output
        result = analyze(
            path,
            options,
            prepared=read_source(path),
            default_timezone=request["timezone"],
            template_lookup=lambda _: request["template"],
        )
        _report({"ok": True, "analysis": TypeAdapter(Analysis).dump_json(result).decode()})
    except IngestError as exc:
        _report({"ok": False, "code": exc.code, "message": exc.message, "status": exc.status})
        return 0
    except MemoryError:
        _report({"ok": False, "code": "parse_memory", "message": "The file needs too much memory."})
        return 0
    except Exception:  # noqa: BLE001 - any parser failure must become a structured error
        _report({"ok": False, "code": "parse_failed", "message": "The file could not be read."})
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
