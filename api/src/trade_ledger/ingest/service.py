"""Preview and commit an import: the two steps behind the HTTP routes."""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from trade_ledger.atomic import atomic_path
from trade_ledger.ingest.analysis import Analysis
from trade_ledger.ingest.canonical import ALL_FIELDS
from trade_ledger.ingest.easy import check_rows, confidence_fields, defaults, record_assumptions
from trade_ledger.ingest.errors import IngestError
from trade_ledger.ingest.export import rejected_csv
from trade_ledger.ingest.options import ImportOptions
from trade_ledger.ingest.quality import build_issues
from trade_ledger.ingest.run import RunOutcome, run_import
from trade_ledger.ingest.schemas import (
    AssumptionOut,
    ColumnOut,
    ColumnProfileOut,
    CommitOut,
    IssueOut,
    PreviewOut,
    QuestionOut,
    ReviewOut,
)
from trade_ledger.security.events import SecurityLog
from trade_ledger.security.sandbox import run_isolated_probe
from trade_ledger.security.scanner import scan_file
from trade_ledger.store.db import Store
from trade_ledger.store.demo import DEMO_HASHES
from trade_ledger.store.raw import write_raw


def _question_out(analysis: Analysis) -> list[QuestionOut]:
    return [
        QuestionOut(id=q.id, text=q.text, options=list(q.options), blocking=q.blocking)
        for q in analysis.questions
    ]


def _assumption_out(analysis: Analysis) -> list[AssumptionOut]:
    return [
        AssumptionOut(key=a.key, value=a.value, detail=a.detail, adjustable=a.adjustable)
        for a in analysis.assumptions
    ]


class ImportService:
    def __init__(
        self,
        store: Store,
        default_timezone: str,
        max_upload_bytes: int,
        *,
        scanner: str = "off",
        parse_timeout_seconds: int = 60,
        parse_memory_mb: int = 4096,
        security_log: SecurityLog | None = None,
    ) -> None:
        self.store = store
        self.default_timezone = default_timezone
        self.max_upload_bytes = max_upload_bytes
        self.scanner = scanner
        self.parse_timeout_seconds = parse_timeout_seconds
        self.parse_memory_mb = parse_memory_mb
        self.security_log = security_log

    def _refuse(self, reason: str) -> None:
        if self.security_log is not None:
            self.security_log.record("rejected_upload", path="/api/imports", reason=reason)

    def _analyze(self, path: Path, options: ImportOptions, filename: str = "") -> Analysis:
        def run(output: Path | None, template: dict[str, str | None] | None = None) -> Analysis:
            return run_isolated_probe(
                path,
                filename,
                timezone=self.default_timezone,
                timeout_seconds=self.parse_timeout_seconds,
                memory_mb=self.parse_memory_mb,
                options=options,
                output=output,
                template=template,
            )

        if filename:
            with atomic_path(path) as output:
                analysis = run(output)
        else:
            analysis = run(None)
        template = self.store.get_template(analysis.fingerprint)
        return run(None, template) if template else analysis

    def staged_path(self, preview_id: str) -> Path:
        return self.store.staging_dir / f"{preview_id}.bin"

    def preview(
        self,
        preview_id: str,
        path: Path,
        filename: str,
        sha256: str,
        size: int,
        options: ImportOptions | None = None,
    ) -> PreviewOut:
        options = options or ImportOptions()
        if sha256 in DEMO_HASHES and not self.store.allow_sample_imports:
            raise IngestError("demo_file", "Choose your own trade export to start your journal.")
        try:
            scan_status = scan_file(path, self.scanner).status
            if scan_status == "infected":
                raise IngestError("malware_detected", "The scanner flagged this file.", status=422)
            timezone = self.store.get_setting("import_timezone")
            analysis = self._analyze(
                path, options.model_copy(update={"timezone": timezone}), filename
            )
        except IngestError as exc:
            self._refuse(exc.code)
            raise
        if self.security_log:
            self.security_log.record("upload_preview", path="/api/imports", reason=scan_status)
        meta = {
            "filename": filename,
            "sha256": sha256,
            "size_bytes": size,
            "layout": options.model_dump(include={"delimiter", "header_row"}, exclude_none=True),
        }
        with atomic_path(path.with_suffix(".json")) as temporary:
            temporary.write_text(json.dumps(meta), encoding="utf-8")
        date = analysis.date
        return PreviewOut(
            preview_id=preview_id,
            filename=filename,
            sha256=sha256,
            size_bytes=size,
            kind=analysis.source.kind,
            encoding=analysis.source.encoding or "utf-8",
            delimiter=analysis.source.delimiter,
            line_ending=analysis.source.line_ending,
            header_record=analysis.source.header_record,
            adapter=analysis.adapter,
            shape=analysis.shape,
            decimal=analysis.context.decimal,
            date_formats=date.summary(),
            date_ambiguous=date.ambiguous,
            timezone=analysis.context.tz_name,
            base_currency=analysis.context.base_currency,
            columns=[
                ColumnOut(
                    index=c.index,
                    header=c.header,
                    field=c.field,
                    confidence=c.confidence,
                    source=c.source,
                    reasons=list(c.reasons),
                )
                for c in analysis.columns
            ],
            mapping_fields=sorted(ALL_FIELDS),
            profiles=[
                ColumnProfileOut(
                    index=profile.index,
                    header=profile.header,
                    type_mix=profile.type_mix,
                    regex_shape=list(profile.regex_shape),
                    cardinality=profile.cardinality,
                    minimum=profile.minimum,
                    maximum=profile.maximum,
                    monotonicity=profile.monotonicity,
                    max_length=profile.max_length,
                    samples=list(profile.samples),
                )
                for profile in analysis.profiles
            ],
            capabilities=analysis.capabilities,
            warnings=list(analysis.warnings),
            rows_profiled=analysis.rows_profiled,
            duplicate_rows=analysis.duplicate_rows,
            symbol_count=len(analysis.symbols_sampled),
            row_order=analysis.row_order,
            totals_rows=analysis.totals_rows,
            questions=_question_out(analysis),
            assumptions=_assumption_out(analysis),
            sample_rows=analysis.preview_rows,
            fingerprint=analysis.fingerprint,
            scan="clean" if scan_status == "clean" else "not_scanned",
        )

    def _staged(self, preview_id: str) -> Path:
        staged = self.staged_path(preview_id)
        if staged.is_symlink() or not staged.is_file() or staged.with_suffix(".json").is_symlink():
            raise IngestError(
                "preview_not_found", "That preview has expired or does not exist.", status=404
            )
        return staged

    def _prepare(
        self, staged: Path, filename: str, options: ImportOptions
    ) -> tuple[Analysis, ImportOptions, RunOutcome]:
        if options.easy_import:
            timezone = self.store.get_setting("import_timezone") or "UTC"
            options = options.model_copy(update={"timezone": options.timezone or timezone})
        analysis = self._analyze(staged, options)
        if options.easy_import:
            chosen = defaults(analysis, options, filename)
            if chosen != options:
                options = chosen
                analysis = self._analyze(staged, options)
        if analysis.blocking:
            details: dict[str, Any] = {"questions": [q.__dict__ for q in analysis.blocking]}
            if any(question.id == "mapping" for question in analysis.blocking):
                caps = analysis.capabilities
                details["fields"] = [
                    field
                    for field, found in (
                        (
                            "exit_time" if analysis.shape == "round_trip" else "fill_time",
                            caps["has_time"],
                        ),
                        ("side", caps["has_direction"]),
                        ("qty", caps["has_quantity"] or caps["has_notional"]),
                    )
                    if not found
                ]
            raise IngestError(
                "needs_answers",
                "Answer the blocking questions before importing.",
                details=details,
            )

        if options.easy_import == "auto" and (fields := confidence_fields(analysis)):
            raise IngestError(
                "needs_column_confirmation",
                "Check the highlighted columns before importing.",
                details={"fields": fields},
            )
        outcome = run_import(analysis, options)
        if options.easy_import:
            record_assumptions(analysis, options)
        return analysis, options, outcome

    def review(self, preview_id: str, options: ImportOptions) -> ReviewOut:
        staged = self._staged(preview_id)
        meta = json.loads(staged.with_suffix(".json").read_text(encoding="utf-8"))
        options = options.model_copy(
            update={"delimiter": None, "header_row": None, **meta.get("layout", {})}
        )
        analysis, _, outcome = self._prepare(staged, str(meta["filename"]), options)
        return ReviewOut(
            rows_total=outcome.rows_total,
            accepted=outcome.frame.height,
            rejected=len(outcome.rejected),
            open_positions=len(outcome.open_positions),
            activity_events=len(outcome.activity_events),
            issues=[IssueOut(**issue.__dict__) for issue in build_issues(outcome)],
            assumptions=_assumption_out(analysis),
        )

    def commit(
        self,
        preview_id: str,
        options: ImportOptions,
        select_trades: Callable[[list[str]], str] | None = None,
    ) -> CommitOut:
        staged = self._staged(preview_id)
        meta_path = staged.with_suffix(".json")
        meta: dict[str, Any] = json.loads(meta_path.read_text(encoding="utf-8"))
        filename = str(meta["filename"])
        sha256 = str(meta["sha256"])
        if sha256 in DEMO_HASHES and not self.store.allow_sample_imports:
            raise IngestError("demo_file", "Choose your own trade export to start your journal.")
        options = options.model_copy(
            update={"delimiter": None, "header_row": None, **meta.get("layout", {})}
        )
        analysis, options, outcome = self._prepare(staged, filename, options)
        if options.easy_import:
            check_rows(outcome, automatic=options.easy_import == "auto")
        issues = build_issues(outcome)
        import_id = uuid.uuid4().hex

        raw_path = self.store.raw_dir / f"{import_id}.parquet"
        rejected_path = self.store.rejected_dir / f"{import_id}.csv"
        try:
            with atomic_path(raw_path) as temporary:
                raw_rows = write_raw(analysis.source, temporary)
            with atomic_path(rejected_path) as temporary:
                temporary.write_bytes(rejected_csv(analysis.source.headers, outcome.rejected))

            with self.store.import_transaction():
                inserted, present = self.store.insert_frame(
                    import_id, outcome.frame, options.base_currency
                )
                if options.starting_equity is not None:
                    self.store.set_setting("starting_equity", repr(options.starting_equity))
                if options.template_name:
                    mapping = {column.header: column.field for column in analysis.columns}
                    self.store.save_template(analysis.fingerprint, options.template_name, mapping)

                activity_events = self.store.insert_activity_events(
                    import_id, outcome.activity_events
                )
                record: dict[str, Any] = {
                    "rows_total": outcome.rows_total,
                    "blank_rows": outcome.blank_rows,
                    "accepted": outcome.frame.height,
                    "inserted": inserted,
                    "already_present": present,
                    "rejected": len(outcome.rejected),
                    "duplicates_in_file": outcome.duplicates_in_file,
                    "orphan_closes": outcome.orphan_closes,
                    "quantity_conserved": outcome.quantity_conserved,
                    "raw_rows": raw_rows,
                    "adapter": analysis.adapter,
                    "shape": analysis.shape,
                    "capabilities": analysis.capabilities,
                    "warnings": list(analysis.warnings),
                    "assumptions": [a.key + ": " + a.value for a in analysis.assumptions],
                    "issues": [issue.code for issue in issues],
                    "options": options.model_dump(exclude_none=True),
                    "created_at": datetime.now(UTC).isoformat(),
                }
                self.store.record_import(import_id, filename, sha256, record)
        except BaseException:
            # Both paths are unique to this attempt. Retain the preview for a safe retry.
            raw_path.unlink(missing_ok=True)
            rejected_path.unlink(missing_ok=True)
            raise
        staged.unlink(missing_ok=True)
        meta_path.unlink(missing_ok=True)

        selection_id = None
        if select_trades is not None and not outcome.frame.is_empty():
            keys = outcome.frame.get_column("trade_key").unique().to_list()
            selection_id = select_trades(keys)

        return CommitOut(
            import_id=import_id,
            selection_id=selection_id,
            filename=filename,
            rows_total=outcome.rows_total,
            blank_rows=outcome.blank_rows,
            accepted=outcome.frame.height,
            inserted=inserted,
            already_present=present,
            rejected=len(outcome.rejected),
            duplicates_in_file=outcome.duplicates_in_file,
            open_positions=len(outcome.open_positions),
            orphan_closes=outcome.orphan_closes,
            quantity_conserved=outcome.quantity_conserved,
            activity_events=activity_events,
            issues=[
                IssueOut(
                    code=i.code,
                    severity=i.severity,
                    title=i.title,
                    count=i.count,
                    example_rows=list(i.example_rows),
                    suggested_fix=i.suggested_fix,
                )
                for i in issues
            ],
            assumptions=_assumption_out(analysis),
            rejected_csv_path=f"/api/imports/{import_id}/rejected.csv",
        )
