import { createContext, useContext, useState, useEffect, useRef } from "react";
import { summary, type Trade } from "./analysis";
const models = [
  ["OpenRouter", "z-ai/glm-4.7-flash"],
  ["Z.ai", "glm-4.7-flash"],
  ["Moonshot", "kimi-k2.6"],
  ["OpenAI", "gpt-4.1-mini"],
];
export const Preferences = createContext({
  index: 0,
  keyText: "",
  change: (_index: number, _key: string) => {},
  settings: () => {},
});
export function Settings({ rows, open }: { rows: Trade[]; open: () => void }) {
  const { index, keyText, change } = useContext(Preferences);
  const [draft, set] = useState("");
  return (
    <div className="guide-page preferences">
      <p className="overline">Workspace</p>
      <h1 className="screen-title">Settings</h1>
      <section className="guide">
        <h2>Coach connection</h2>
        <p>
          Local analysis works without a key. For a second review, choose a
          provider and use its API key. Provider charges may apply.
        </p>
        <label>
          Provider and model
          <select
            value={index}
            onChange={(e) => {
              set("");
              change(Number(e.target.value), "");
            }}
          >
            {models.map(([name, id], i) => (
              <option key={id} value={i}>
                {name} · {id}
              </option>
            ))}
          </select>
        </label>
        {keyText ? (
          <div className="row-actions">
            <strong>Key set for this tab</strong>
            <button className="btn" onClick={() => change(index, "")}>
              Remove key
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              change(index, draft.trim());
              set("");
            }}
          >
            <label>
              API key
              <input
                type="password"
                autoComplete="off"
                maxLength={500}
                value={draft}
                onChange={(e) => set(e.target.value)}
                placeholder="Paste provider key"
              />
            </label>
            <button
              className="btn btn-primary"
              disabled={!/^[!-~]{8,500}$/.test(draft.trim())}
            >
              Use key for this tab
            </button>
          </form>
        )}
        <p>
          Only “Send summary” in Coach sends the key and performance totals
          through Trade Ledger’s server to the selected provider. Files, notes,
          account names and individual rows stay local. The app keeps the key in
          memory until you remove it, change provider, clear the workspace or
          reload.
        </p>
        {rows.length > 0 && (
          <button className="btn" onClick={open}>
            Review journal in Coach
          </button>
        )}
      </section>
      <section className="guide">
        <h2>Current journal</h2>
        <dl>
          <dt>Closed trades</dt>
          <dd>{rows.length.toLocaleString()}</dd>
          {rows.length > 0 && (
            <>
              <dt>Currency</dt>
              <dd>{rows[0].currency}</dd>
              <dt>Closing dates · UTC</dt>
              <dd>
                {rows[0].date.slice(0, 10)} – {rows.at(-1)?.date.slice(0, 10)}
              </dd>
              <dt>Result basis</dt>
              <dd>{rows[0].fills ? "Gross estimate" : "Net P&L"}</dd>
            </>
          )}
        </dl>
        <p>
          Reloading clears the journal. Keep the original export to reopen it.
        </p>
        <a className="text-link" href="/template.csv" download>
          Download CSV template ↓
        </a>
      </section>
    </div>
  );
}
function totals(rows: Trade[]) {
  const s = summary(rows);
  let streak = 0,
    worst = 0;
  for (const t of rows) {
    streak = t.pnl < 0 ? streak + 1 : 0;
    worst = Math.max(worst, streak);
  }
  return [
    s.count,
    s.wins,
    s.decided - s.wins,
    s.total,
    s.profit,
    s.loss,
    s.dd,
    worst,
  ];
}
export function ExtraReview({ rows }: { rows: Trade[] }) {
  const { index, keyText, settings } = useContext(Preferences);
  const [name, model] = models[index];
  const [busy, setBusy] = useState(false),
    [result, setResult] = useState("");
  const current = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
    },
    [rows, index, keyText],
  );
  async function send() {
    if (current.current) return;
    const c = (current.current = new AbortController());
    setBusy(true);
    setResult("");
    try {
      const stats = [
        Number(!!rows[0].fills),
        ...totals(rows),
        ...totals(rows.filter((t) => t.side === "Long")),
        ...totals(rows.filter((t) => t.side === "Short")),
        ...totals(rows.slice(-20)),
      ];
      const r = await fetch("/api/review", {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + keyText,
        },
        body: JSON.stringify({ model, stats }),
        signal: c.signal,
      });
      if (!r.ok)
        throw Error(
          [401, 403].includes(r.status)
            ? "Check your API key and model access in Settings."
            : r.status === 429 || r.status === 402
              ? "Provider limit reached. Check your quota or billing."
              : "",
        );
      const body = await r.json();
      if (!body.text) throw Error();
      setResult(body.text);
    } catch (e) {
      if (!c.signal.aborted)
        setResult(
          e instanceof Error &&
            /^(Check your API|Provider limit)/.test(e.message)
            ? e.message
            : "Review unavailable. Check your connection and try again. Your local report is still available.",
        );
    } finally {
      current.current = null;
      setBusy(false);
    }
  }
  return (
    <details className="external">
      <summary>Detailed provider review</summary>
      {keyText ? (
        <>
          <p>
            Send the API key and totals for this selection, long trades, short
            trades and the last 20 closes via Trade Ledger to {name}. Charges
            may apply.
          </p>
          <button className="btn" disabled={busy} onClick={send}>
            {busy ? "Reviewing…" : "Send summary to " + name}
          </button>
          <p role="status" style={{ whiteSpace: "pre-wrap" }}>
            {result}
          </p>
        </>
      ) : (
        <button className="btn" onClick={settings}>
          Add API key in Settings
        </button>
      )}
    </details>
  );
}
