import type { ReactNode } from "react";
import { IconImport } from "./icons";
import { chapters } from "./Introduction";
import { ROUTE_LABELS, type Route } from "../routes";
export function Guide({
  route,
  data,
  busy,
  pick,
  load,
  actions,
}: {
  route: Route;
  data: boolean;
  busy: boolean;
  pick: () => void;
  load: (files: File[]) => void;
  actions: ReactNode;
}) {
  const chapter = chapters.find((c) => c.route === route);
  if (route === "settings")
    return (
      <div className="guide-page">
        <p className="overline">Workspace</p>
        <h1 className="screen-title">Settings</h1>
        <section className="guide">
          <h2>Journal privacy</h2>
          <p>
            Trade Ledger analyzes your history inside this tab, even when you
            sign in. Save a copy of your results before you leave.
          </p>
          <dl>
            <dt>Current journal</dt>
            <dd>{data ? "Loaded in this tab" : "No trades loaded"}</dd>
            <dt>File processing</dt>
            <dd>On this device</dd>
            <dt>Coach</dt>
            <dd>Local rules engine</dd>
            <dt>Saved history</dt>
            <dd>Cleared on refresh or close</dd>
          </dl>
          <p>
            Keep your CSV or XLSX to import again. A downloaded JSON report is a
            record of the selected results. Use the original file to reopen your
            journal.
          </p>
        </section>
      </div>
    );
  return (
    <div className="guide-page">
      <p className="overline">{chapter ? "Journal workspace" : "File guide"}</p>
      <h1 className="screen-title">{ROUTE_LABELS[route]}</h1>
      <p className="lede">
        {chapter?.copy ??
          "Bring in completed trades or a full set of perpetual futures executions. Choose all files for the same journal together."}
      </p>
      <div className="guide-columns">
        <section className="guide upload-box">
          <button
            className="file-picker"
            disabled={busy}
            onClick={pick}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy && e.dataTransfer.files.length)
                load(Array.from(e.dataTransfer.files));
            }}
          >
            <IconImport />
            <strong>
              {busy
                ? "Analyzing…"
                : data
                  ? "Select replacement files"
                  : "Import trades"}
            </strong>
            <span>Drop files here or browse your device</span>
            <small>CSV or XLSX · 20 MB total · 100,000 rows</small>
          </button>
          {data ? (
            <p>
              A successful import replaces the current journal. Export your
              report first to keep a copy.
            </p>
          ) : (
            <div className="row-actions">{actions}</div>
          )}
        </section>
        <section className="guide">
          <h2>Prepare your file</h2>
          <p>
            Use one currency per batch and the first worksheet of each workbook.
            Dates without a time zone use UTC.
          </p>
          <details open>
            <summary>Closed trades</summary>
            <p>
              Use <code>symbol</code>, <code>exit_time</code> (YYYY-MM-DD or ISO
              timestamp) and <code>net_pnl</code> after costs. Include{" "}
              <code>currency</code> if it isn’t USD. For simple stocks the
              template uses prices, side and quantity instead.
            </p>
          </details>
          <details>
            <summary>Optional analysis columns</summary>
            <p>
              Include entry_time and exit_time with times for holding periods,
              re-entry analysis and daily limits. Add qty, planned_risk,
              r_multiple, fees and stop_loss for the risk report. Use setup,
              session, plan_followed, emotion and account to group trades.
            </p>
          </details>
          <details>
            <summary>Perpetual futures fills</summary>
            <p>
              Include every opening and closing fill for one account. Use id,
              created_at with time zone, side, instrument_type, underlying,
              price, qty, trade_type and status. Select confirmed
              perpetual_future trades and liquidations only.
            </p>
            <p>
              Each position runs from flat to flat. Estimates assume a shared
              quote currency and unit multipliers, excluding fees and funding.
            </p>
          </details>
          <details>
            <summary>Multiple files</summary>
            <p>
              Choose non-overlapping exports together. Closed trades are
              combined without removing duplicates. Repeated execution IDs or
              unmatched positions require corrected files.
            </p>
          </details>
          <a href="/template.csv" download className="text-link">
            Download template ↓
          </a>
        </section>
      </div>
    </div>
  );
}
