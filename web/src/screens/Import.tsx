import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useDropzone } from "react-dropzone";

import { ApiError } from "../lib/api";
import { IMPORT_COLUMNS, IMPORT_TEMPLATE } from "../lib/import-format";
import { useImportSession, type ImportedFile } from "../lib/import-session";
import { dashboardQuery, useCommitImport, usePreviewImport, useReviewImport } from "../lib/queries";
import type { ImportReview, Preview } from "../lib/schemas";
import { useFilters } from "../state/filters";
import { useUi } from "../state/ui";

const ACCEPT = {
  "text/csv": [".csv", ".tsv", ".txt"],
  "application/json": [".json"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.ms-excel": [".xls"],
};

const WARNING_LABELS: Record<string, string> = {
  hour_precision: "Hour-only timestamps; holding durations are approximate.",
  truncated_symbols: "Some symbols may be truncated; values are preserved as-is.",
  duplicates: "Exact duplicate rows were found and will be kept.",
  zero_leverage: "Zero leverage values were found.",
  partial_fills: "Order and filled quantities differ; filled quantities are used.",
  totals_row: "Trailing totals rows will be ignored.",
};

type Options = Record<string, unknown>;
type Mapping = Record<string, string | null>;
type CheckedImport = { result: ImportReview; options: Options };
type StagedFile = { preview: Preview; checked?: CheckedImport };

const ROW_TYPES = {
  round_trip: "Completed trade",
  executions: "Execution fill",
  orders: "Order or position event",
  legs: "Opening or closing leg",
};

const FIELD_LABELS: Record<string, string> = {
  symbol: "Instrument / symbol",
  qty: "Quantity",
  side: "Buy / sell or trade direction",
  leg: "Opening / closing leg",
  net_pnl: "Net P&L",
  gross_pnl: "Gross P&L",
};

const HIDDEN_MAPPING_FIELDS = new Set([
  "unassigned", "confidence", "entry_clock", "exit_clock", "timeframe", "tags",
  "swap", "setup", "session", "emotion",
]);

function fieldLabel(field: string) {
  return FIELD_LABELS[field] ?? field.replaceAll("_", " ");
}

function importError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "preview_not_found") return "This upload expired. Choose the file again.";
    if (error.status === 404) return "The running API does not support import review. Restart the dev server and try again.";
    return error.message;
  }
  return error instanceof Error ? error.message : "The import could not be read.";
}

function TemplateLink() {
  return <a className="btn" href={IMPORT_TEMPLATE} download>Download template</a>;
}

function ImportDialog({ title, onClose, children, drawer = false }: { title: string; onClose: () => void; children: ReactNode; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className={`easy-import-dialog glass panel${drawer ? " import-details-dialog" : ""}`} aria-labelledby={titleId} onClose={onClose}>
      <div className="row-actions">
        <h2 id={titleId} className="panel-title">{title}</h2>
        <button type="button" className="btn" onClick={() => ref.current?.close()}>Close</button>
      </div>
      {children}
    </dialog>
  );
}

function ColumnGuide({ onClose }: { onClose: () => void }) {
  return (
    <ImportDialog title="Column guide" onClose={onClose}>
      <p>Fill in the symbol, side, quantity, entry and exit times, and both prices.</p>
      <div className="table-wrap" role="region" aria-label="Import column guide" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">Column</th><th scope="col">Meaning</th><th scope="col">Accepted values</th><th scope="col">Example</th></tr></thead>
          <tbody>{IMPORT_COLUMNS.map(([column, meaning, values, example]) => (
            <tr key={column}><th scope="row">{column}</th><td>{meaning}</td><td>{values}</td><td>{example}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </ImportDialog>
  );
}

function showFileTrades(entry: ImportedFile) {
  if (!entry.result.selection_id) return false;
  const ui = useUi.getState();
  ui.setSelection({
    id: entry.result.selection_id,
    count: entry.result.accepted,
    label: entry.result.filename,
    source: "import",
  });
  ui.setRoute("trades");
  return true;
}

function ImportReceipt({ entry, onSelect }: { entry: ImportedFile; onSelect: () => void }) {
  const { preview, result } = entry;
  const warnings = result.issues.filter(({ severity }) => severity !== "info");
  return (
    <section className="import-file-details" aria-label={result.filename}>
      <h3>{result.filename}</h3>
      <p>{result.inserted.toLocaleString("en-US")} added · {result.already_present.toLocaleString("en-US")} already in journal · {result.rejected.toLocaleString("en-US")} rejected rows</p>
      {result.selection_id && <div className="row-actions">
        <button type="button" className="btn btn-quiet" onClick={onSelect}>View file trades</button>
      </div>}
      {(warnings.length > 0 || preview.warnings.length > 0) && (
        <details className="import-file-warnings">
          <summary>Warnings</summary>
          <ul>
            {preview.warnings.map((warning) => <li key={warning}>{WARNING_LABELS[warning] ?? fieldLabel(warning)}</li>)}
            {warnings.filter(({ code }) => !preview.warnings.includes(code)).map((issue) =>
              <li key={issue.code}>{issue.title} ({issue.count.toLocaleString("en-US")})</li>,
            )}
          </ul>
        </details>
      )}
    </section>
  );
}

export function ImportNotice() {
  const files = useImportSession((state) => state.files);
  const route = useUi((state) => state.route);
  const setRoute = useUi((state) => state.setRoute);
  const [details, setDetails] = useState(false);
  if (files.length === 0) return null;
  const imported = files.reduce((total, file) => total + file.result.inserted, 0);
  const activity = files.reduce((total, file) => total + file.result.activity_events, 0);
  const succeeded = imported > 0 || activity > 0;
  const alreadyPresent = files.reduce((total, file) => total + file.result.already_present, 0);
  const canViewTrades = succeeded || alreadyPresent > 0;
  const singleFile = files.length === 1 ? files[0] : undefined;
  const rejected = files.reduce((total, file) => total + file.result.rejected, 0);
  const filename = singleFile?.result.filename ?? `${files.length} files`;
  const needsPrices = files.some(({ preview }) => !preview.capabilities.has_price && !preview.capabilities.has_pnl);
  return (
    <>
      <div className={`import-status glass${succeeded ? " import-status-success" : ""}`}>
        {succeeded && <span className="import-status-mark" aria-hidden="true">✓</span>}
        <p role="status">
          {succeeded && <strong>Import successful. </strong>}
          {imported > 0
            ? `Imported ${imported.toLocaleString("en-US")} ${imported === 1 ? "trade" : "trades"} from ${filename}.`
            : activity > 0
              ? `Imported ${activity.toLocaleString("en-US")} order ${activity === 1 ? "event" : "events"} from ${filename}.`
              : `No new trades from ${filename}.`}
          {alreadyPresent > 0 && <> {alreadyPresent.toLocaleString("en-US")} already in the journal.</>}
          {rejected > 0 && <> {rejected.toLocaleString("en-US")} rejected {rejected === 1 ? "row" : "rows"}.</>}
          {needsPrices && <> Profit numbers need prices or P&L. <a href={IMPORT_TEMPLATE} download>Download template</a>.</>}
        </p>
        {canViewTrades && route !== "analytics" && (
          <button type="button" className="btn btn-quiet" onClick={() => setRoute("analytics")}>View analytics</button>
        )}
        {canViewTrades && route !== "trades" && (
          <button type="button" className="btn btn-quiet" onClick={() => {
            if (singleFile && showFileTrades(singleFile)) return;
            useUi.getState().setSelection(null);
            setRoute("trades");
          }}>{singleFile?.result.selection_id ? "View imported trades" : "Open Trades"}</button>
        )}
        <button type="button" className="btn btn-quiet" onClick={() => setDetails(true)}>Details</button>
        <button type="button" className="btn btn-quiet" onClick={() => useImportSession.setState({ files: [] })}>Dismiss</button>
      </div>
      {details && (
        <ImportDialog title="Import details" drawer onClose={() => setDetails(false)}>
          {files.map((entry) => (
            <ImportReceipt key={entry.result.import_id} entry={entry} onSelect={() => {
              setDetails(false);
              showFileTrades(entry);
            }} />
          ))}
        </ImportDialog>
      )}
    </>
  );
}


function ReviewFile({ staged, remaining, onImported, onSkip }: {
  staged: StagedFile;
  remaining: number;
  onImported: (entry: ImportedFile) => void;
  onSkip: () => void;
}) {
  const { preview } = staged;
  const [options, setOptions] = useState<Options>({ timezone: preview.timezone });
  const [mapping, setMapping] = useState<Mapping>({});
  const [review, setReview] = useState<CheckedImport | null>(staged.checked ?? null);
  const [error, setError] = useState<{ message: string; questions: string[] } | null>(null);
  const inspect = useReviewImport();
  const commit = useCommitImport();
  const busy = inspect.isPending || commit.isPending;

  function resetReview() {
    setReview(null);
    setError(null);
  }

  function updateOption(key: string, value: string) {
    setOptions((current) => ({ ...current, [key]: value || undefined }));
    resetReview();
  }

  function updateMapping(header: string, role: string, detectedField: string | null) {
    setMapping((previous) => {
      const next = { ...previous };
      if (role && role === detectedField) delete next[header];
      else next[header] = role || null;
      return next;
    });
    resetReview();
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    resetReview();
    const reviewedOptions = {
      ...Object.fromEntries(Object.entries(options).map(([key, value]) =>
        [key, typeof value === "string" ? value.trim() || undefined : value],
      )),
      mapping,
    };
    try {
      const result = await inspect.mutateAsync({ previewId: preview.preview_id, options: reviewedOptions });
      setReview({ result, options: reviewedOptions });
    } catch (failure) {
      const details = failure instanceof ApiError
        ? failure.details as { questions?: { id: string; text: string; options: string[] }[] } | undefined
        : undefined;
      setError({
        message: importError(failure),
        questions: details?.questions?.map(({ id, text, options }) =>
          id === "mapping_ambiguity" ? `${text} Columns: ${options.join(", ")}.` : text,
        ) ?? [],
      });
    }
  }

  async function save() {
    if (!review || busy) return;
    setError(null);
    try {
      const result = await commit.mutateAsync({ previewId: preview.preview_id, options: review.options });
      onImported({ preview: { capabilities: preview.capabilities, warnings: preview.warnings }, result });
    } catch (failure) {
      setError({ message: importError(failure), questions: [] });
    }
  }

  const result = review?.result;
  const canSave = result && (result.accepted > 0 || result.activity_events > 0);
  const roleOptions = [...new Set([
    ...preview.mapping_fields,
    ...preview.columns.flatMap(({ field }) => field === null ? [] : [field]),
  ])].filter((field) => !HIDDEN_MAPPING_FIELDS.has(field));
  const columnRoles = preview.columns.map(({ header, field }) =>
    Object.hasOwn(mapping, header) ? mapping[header] : field,
  );
  const assignedRoles = new Set(columnRoles);
  const ambiguousColumns = new Set(preview.questions.flatMap(({ id, options }) =>
    id === "mapping_ambiguity" ? options : [],
  ));
  const mappingUncertain = preview.questions.some(({ id }) =>
    ["mapping", "mapping_ambiguity", "side", "shape"].includes(id),
  );
  const missingSymbol = !preview.columns.some(({ field }) => field === "symbol");
  const suggestedType = preview.shape ? ROW_TYPES[preview.shape as keyof typeof ROW_TYPES] : undefined;
  const rowType = ROW_TYPES[(options.shape ?? preview.shape) as keyof typeof ROW_TYPES];
  const needsSettings = mappingUncertain || preview.date_ambiguous || missingSymbol
    || preview.questions.some(({ id }) => id === "side_mode") || Boolean(error?.questions.length);

  return (
    <form className="glass panel import-review" onSubmit={(event) => void check(event)}>
      <header className="import-review-heading">
        <div>
          <h2 className="panel-title">{preview.filename}</h2>
          <p className="muted">Malware scan · {preview.scan === "clean" ? "No threats detected" : "Not scanned"}</p>
          {remaining > 0 && <p className="muted">{remaining} more {remaining === 1 ? "file" : "files"}</p>}
        </div>
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={onSkip}>
          {remaining > 0 ? "Skip file" : "Cancel"}
        </button>
      </header>

      <details className="import-review-section import-settings" open={needsSettings || undefined}>
        <summary>Import settings{rowType ? ` · ${rowType}` : ""}</summary>
        <fieldset disabled={busy} className="import-review-fields">
          <div className="control-row">
            <label className="field">
              <span>Each row is</span>
              <select value={String(options.shape ?? "")} onChange={(event) => updateOption("shape", event.target.value)}>
                <option value="">{suggestedType ? `Detected: ${suggestedType}` : "Auto-detect"}</option>
                {Object.entries(ROW_TYPES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </label>
            {((options.shape ?? preview.shape) === "orders") && (
              <label className="field">
                <span>Buy and sell pairing</span>
                <select value={String(options.side_mode ?? "")} onChange={(event) => updateOption("side_mode", event.target.value)}>
                  <option value="">Use explicit open / close actions</option>
                  <option value="netting">Net buys and sells per instrument</option>
                </select>
              </label>
            )}
          </div>

          <details className="import-review-section" open={mappingUncertain || undefined}>
            <summary>Column mapping</summary>
            <div className="table-wrap" role="region" aria-label="Column mapping" tabIndex={0}>
              <table className="mapping-table">
                <thead><tr><th scope="col">File column</th><th scope="col">Sample</th><th scope="col">Trade field</th></tr></thead>
                <tbody>{preview.columns.map(({ index, header, field }, position) => {
                  const selectedRole = columnRoles[position];
                  const needsChoice = !selectedRole && !Object.hasOwn(mapping, header) && ambiguousColumns.has(header);
                  return (
                    <tr key={index}>
                      <th scope="row">{header}</th>
                      <td className="import-cell-sample">{preview.sample_rows.find((row) => row[header])?.[header]?.slice(0, 80) || "—"}</td>
                      <td>
                        <select aria-label={`Role for ${header}`} value={selectedRole ?? (needsChoice ? "choose" : "")}
                          onChange={(event) => updateMapping(header, event.target.value, field)}>
                          {needsChoice && <option value="choose" disabled>Choose a field</option>}
                          <option value="">Ignore column</option>
                          {field && HIDDEN_MAPPING_FIELDS.has(field) && (field === selectedRole || !assignedRoles.has(field)) && (
                            <option value={field}>Keep detected mapping</option>
                          )}
                          {roleOptions.filter((role) => role === selectedRole || !assignedRoles.has(role)).map((role) => (
                            <option value={role} key={role}>{role === field ? `Detected: ${fieldLabel(role)}` : fieldLabel(role)}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <button type="button" className="btn btn-quiet" onClick={() => { setMapping({}); resetReview(); }}>
              Reset mapping
            </button>
          </details>

          <details className="import-review-section" open={preview.date_ambiguous || missingSymbol || undefined}>
            <summary>Dates, currency, and defaults</summary>
            <div className="import-settings-grid">
              <label className="field">
                <span>Date order</span>
                <select value={String(options.date_format ?? "")} onChange={(event) => updateOption("date_format", event.target.value)}>
                  <option value="">Auto-detect</option><option value="dayfirst">Day first</option><option value="monthfirst">Month first</option>
                </select>
              </label>
              <label className="field">
                <span>Decimal separator</span>
                <select value={String(options.decimal ?? "")} onChange={(event) => updateOption("decimal", event.target.value)}>
                  <option value="">Auto-detect</option><option value="dot">Dot (1.25)</option><option value="comma">Comma (1,25)</option>
                </select>
              </label>
              <label className="field">
                <span>Timezone for dates without an offset</span>
                <input maxLength={64} value={String(options.timezone ?? "")} placeholder="UTC"
                  onChange={(event) => updateOption("timezone", event.target.value)} />
              </label>
              <label className="field">
                <span>Instrument if missing</span>
                <input maxLength={64} value={String(options.default_symbol ?? "")} placeholder="Optional"
                  onChange={(event) => updateOption("default_symbol", event.target.value)} />
              </label>
              <label className="field">
                <span>Currency if missing</span>
                <input maxLength={3} pattern="[A-Za-z]{3}" value={String(options.default_currency ?? "")} placeholder={preview.base_currency}
                  onChange={(event) => updateOption("default_currency", event.target.value.toUpperCase())} />
              </label>
              <label className="field">
                <span>Account if missing</span>
                <input maxLength={64} value={String(options.default_account ?? "")} placeholder="Default"
                  onChange={(event) => updateOption("default_account", event.target.value)} />
              </label>
            </div>
          </details>
        </fieldset>
      </details>

      {error && <div className="import-review-result" role="alert">
        <p>{error.message}</p>
        {error.questions.length > 0 && <ul>{error.questions.map((question, index) => <li key={index}>{question}</li>)}</ul>}
      </div>}
      {result && <div className="import-review-result">
        <p role="status">{result.rows_total.toLocaleString("en-US")} rows read · {result.accepted.toLocaleString("en-US")} {result.accepted === 1 ? "trade" : "trades"} ready · {result.rejected.toLocaleString("en-US")} rejected rows</p>
        {result.open_positions > 0 && <p>{result.open_positions.toLocaleString("en-US")} unmatched positions remain open.</p>}
        {result.activity_events > 0 && <p>{result.activity_events.toLocaleString("en-US")} order events ready.</p>}
        {!canSave && <p>Nothing is ready to import. Check the row type, mapping, and file contents.</p>}
        {preview.adapter === "perpetual_fills" && <p>Review the currency and contract sizes before relying on calculated P&amp;L.</p>}
        {result.issues.some(({ severity }) => severity !== "info") && (
          <details className="import-review-section">
            <summary>Review warnings</summary>
            <ul>{result.issues.filter(({ severity }) => severity !== "info").map(({ code, title, count, suggested_fix }) =>
              <li key={code}>{title} ({count.toLocaleString("en-US")}). {suggested_fix}</li>,
            )}</ul>
          </details>
        )}
        <details className="import-review-section">
          <summary>Calculation assumptions</summary>
          <ul>{result.assumptions.filter(({ key }) => ["buy_sell", "currency", "account", "contract_size", "timezone"].includes(key)).map(({ key, value, detail }) =>
            <li key={key}>{fieldLabel(key)}: {value}. {detail}</li>,
          )}</ul>
        </details>
      </div>}
      <div className="row-actions">
        {!result && <button className="btn btn-primary" type="submit" disabled={busy}>{inspect.isPending ? "Checking rows…" : "Check import"}</button>}
        {result && canSave && <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void save()}>
          {commit.isPending ? "Importing…" : result.rejected > 0 ? "Import valid records" : "Import records"}
        </button>}
      </div>
    </form>
  );
}

export default function Import() {
  const client = useQueryClient();
  const read = usePreviewImport();
  const inspect = useReviewImport();
  const setRoute = useUi((state) => state.setRoute);
  const [guide, setGuide] = useState(false);
  const [error, setError] = useState("");
  const [staged, setStaged] = useState<StagedFile | null>(null);
  const [delimiter, setDelimiter] = useState("");
  const [header, setHeader] = useState("");
  const queue = useRef<File[]>([]);
  const completed = useRef<ImportedFile[]>([]);
  const loading = useRef(false);

  async function nextFile() {
    if (loading.current) return;
    loading.current = true;
    setError("");
    setStaged(null);
    try {
      const file = queue.current.shift();
      if (file) {
        const preview = await read.mutateAsync({
          file, delimiter: delimiter || undefined, headerRow: header === "" ? undefined : Number(header),
        });
        let checked: CheckedImport | undefined;
        if (preview.adapter && !preview.questions.some(({ blocking }) => blocking)) {
          const options = { timezone: preview.timezone };
          try {
            const result = await inspect.mutateAsync({ previewId: preview.preview_id, options });
            checked = { result, options };
          } catch {
            // Keep the staged file available so the user can check or adjust its settings.
          }
        }
        setStaged({ preview, checked });
      } else if (completed.current.length > 0) {
        const imported = completed.current;
        useImportSession.setState({ files: imported });
        completed.current = [];
        const hasTrades = imported.some(({ result }) => result.accepted > 0);
        const hasActivity = imported.some(({ result }) => result.activity_events > 0);
        const ui = useUi.getState();
        if (hasTrades || hasActivity) {
          ui.setSelection(null);
          useFilters.getState().reset();
          if (hasTrades) void client.prefetchQuery(dashboardQuery(""));
          if (hasTrades && ui.coachOpen) ui.requestCoachRun();
          setRoute("analytics");
          return;
        }
        setRoute("dashboard");
      }
    } catch (failure) {
      setError(importError(failure));
    } finally {
      loading.current = false;
    }
  }

  const busy = read.isPending || inspect.isPending;
  const dropzone = useDropzone({
    accept: ACCEPT,
    multiple: true,
    noKeyboard: true,
    disabled: busy || staged !== null,
    maxSize: 200 * 1024 * 1024,
    onDrop: (accepted, rejected) => {
      if (loading.current || staged) return;
      if (rejected.length > 0) {
        setError("Choose a supported file under 200 MB.");
        return;
      }
      if (accepted.length === 0) return;
      if (header !== "" && (!Number.isSafeInteger(Number(header)) || Number(header) < 0)) {
        setError("Enter a whole header record number. Use 0 if there is no header.");
        return;
      }
      queue.current = [...accepted];
      completed.current = [];
      void nextFile();
    },
  });

  return (
    <div className="import-screen">
      <h1 className="screen-title">Import</h1>
      <input {...dropzone.getInputProps()} aria-label="Trade file" />
      {staged ? (
        <ReviewFile key={staged.preview.preview_id} staged={staged} remaining={queue.current.length}
          onSkip={() => void nextFile()} onImported={(entry) => {
            completed.current.push(entry);
            void nextFile();
          }} />
      ) : (
        <>
          <button {...dropzone.getRootProps({ className: `dropzone glass${dropzone.isDragActive ? " is-active" : ""}`, role: "button" })}
            type="button" disabled={busy} aria-describedby="import-drop-formats">
            {busy ? "Checking file…" : dropzone.isDragActive ? "Release to read the files" : "Choose or drop trade files"}
          </button>
          <p id="import-drop-formats" className="import-formats muted">CSV, TSV, TXT, XLSX, XLS, or JSON. Up to 200 MB per file.</p>
          <div className="row-actions">
            <TemplateLink />
            <button type="button" className="btn" onClick={() => setGuide(true)}>Column guide</button>
          </div>
          <details className="import-review-section">
            <summary>CSV layout options</summary>
            <div className="control-row">
              <label className="field">
                <span>Column separator</span>
                <select value={delimiter} onChange={(event) => setDelimiter(event.target.value)}>
                  <option value="">Auto-detect</option>
                  <option value=",">Comma</option>
                  <option value=";">Semicolon</option>
                  <option value={"\t"}>Tab</option>
                  <option value="|">Pipe</option>
                </select>
              </label>
              <label className="field">
                <span>Header record (0 for no header)</span>
                <input type="number" min={0} step={1} value={header} placeholder="Auto-detect"
                  onChange={(event) => setHeader(event.target.value)} />
              </label>
            </div>
          </details>
        </>
      )}
      {error && (
        <div className="glass panel">
          <p role="alert">{error}</p>
          {(queue.current.length > 0 || completed.current.length > 0) && (
            <button type="button" className="btn" onClick={() => void nextFile()}>
              {queue.current.length > 0 ? "Review next file" : "Open Dashboard"}
            </button>
          )}
        </div>
      )}
      {guide && <ColumnGuide onClose={() => setGuide(false)} />}
    </div>
  );
}
