"""Private replay format. One bounded JSON array per record, no archive or executable content."""

from __future__ import annotations

import json
from pathlib import Path

from pydantic import TypeAdapter

from trade_ledger.ingest.analysis import Source, open_source
from trade_ledger.ingest.errors import IngestError
from trade_ledger.ingest.fileio import iter_text_records
from trade_ledger.ingest.options import ImportOptions
from trade_ledger.security.files import DDE_TEXT

SOURCE = TypeAdapter(Source)
MAX_CELL = 32767
MAX_STAGE = 512 * 1024 * 1024


def convert(path: Path, output: Path, options: ImportOptions) -> None:
    source = open_source(path, options)
    if source.memory_rows is not None:
        records = iter(source.memory_rows)
    else:
        records = (
            row for _, row in iter_text_records(path, source.encoding, source.delimiter or ",")
        )
    source.memory_rows = None
    source.staged = True
    with output.open("xb") as stream:
        stream.write(SOURCE.dump_json(source) + b"\n")
        for row in records:
            if any(len(cell) > MAX_CELL for cell in row):
                raise IngestError("cell_too_long", "A cell exceeds the character limit.")
            if any(DDE_TEXT.search(cell.encode()) for cell in row if "|" in cell):
                raise IngestError("dde_formula", "Command formulas are not accepted.")
            stream.write(
                json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode() + b"\n"
            )
            if stream.tell() > MAX_STAGE:
                raise IngestError("stage_limit", "The decoded table is too large.")


def read_source(path: Path) -> Source:
    with path.open("rb") as stream:
        source = SOURCE.validate_json(stream.readline())
    source.path = path
    source.staged = True
    source.memory_rows = None
    return source
