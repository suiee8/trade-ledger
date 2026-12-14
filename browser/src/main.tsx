import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { group, summary, type Trade } from "./analysis.ts";
import "./style.css";

const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const pct = (n: number, d: number) =>
  d ? ((100 * n) / d).toFixed(1) + "%" : "—";
const tone = (n: number) => (n < 0 ? "red" : "green");
function Chart({ values }: { values: number[] }) {
  const low = values.reduce((a, b) => Math.min(a, b)),
    high = values.reduce((a, b) => Math.max(a, b));
  const y = (v: number) => 180 - (160 * (v - low)) / (high - low || 1);
  const path = values
    .map(
      (v, i) =>
        (i ? "L" : "M") +
        ((900 * i) / Math.max(1, values.length - 1)).toFixed(2) +
        " " +
        y(v).toFixed(2),
    )
    .join(" ");
  return (
    <svg
      role="img"
      aria-label="Cumulative net profit and loss by closing time"
      viewBox="0 0 900 200"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#5fe8c2" stopOpacity=".28" />
          <stop offset="1" stopColor="#5fe8c2" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[20, 60, 100, 140, 180].map((a) => (
        <path key={a} stroke="#253543" d={"M0 " + a + "h900"} />
      ))}
      <path stroke="#8494a7" strokeDasharray="4 6" d={"M0 " + y(0) + "h900"} />
      <path d={path + " L900 200 H0 Z"} fill="url(#area)" />
      <path
        d={path}
        stroke="#5fe8c2"
        strokeWidth="2"
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
function Report({ rows }: { rows: Trade[] }) {
  const [tab, setTab] = useState("Analytics"),
    [symbol, setSymbol] = useState(""),
    [page, setPage] = useState(0);
  const [exclude, setExclude] = useState(""),
    [side, setSide] = useState("");
  const selected = useMemo(
    () => rows.filter((t) => !symbol || symbol === t.symbol),
    [rows, symbol],
  );
  const simulated = tab === "Simulator";
  const trades = useMemo(
    () =>
      simulated
        ? selected.filter(
            (t) =>
              (!exclude || t.setup !== exclude) && (!side || t.side === side),
          )
        : selected,
    [selected, exclude, side, simulated],
  );
  const m = useMemo(() => summary(trades), [trades]);
  const groups = useMemo(
    () => group(trades, tab === "Behavior" ? "plan" : "setup"),
    [trades, tab],
  );
  const sides = useMemo(() => group(trades, "side"), [trades]);
  const currency = rows[0].currency;
  function download() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            currency,
            net: m.total,
            drawdown: m.dd,
            count: m.count,
            wins: m.wins,
            trades,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "trade-ledger-report.json";
    a.click();
    const url = a.href;
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <nav>
        {["Analytics", "Trades", "Behavior", "Simulator", "Coach"].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      <div className="row">
        <h1>{tab}</h1>
        <div className="actions">
          <select
            aria-label="Market"
            value={symbol}
            onChange={(e) => {
              setSymbol(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All markets</option>
            {[...new Set(rows.map((t) => t.symbol))].sort().map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button onClick={download}>Export report</button>
        </div>
      </div>
      {simulated && (
        <section>
          <h2>Replay with filters</h2>
          <div className="actions">
            <select
              aria-label="Exclude setup"
              value={exclude}
              onChange={(e) => setExclude(e.target.value)}
            >
              <option value="">Keep all setups</option>
              {[...new Set(rows.map((t) => t.setup))].map((s) => (
                <option key={s} value={s}>
                  Exclude {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Direction"
              value={side}
              onChange={(e) => setSide(e.target.value)}
            >
              <option value="">All directions</option>
              <option>Long</option>
              <option>Short</option>
            </select>
          </div>
          <p>
            Original net {fmt(summary(selected).total)} {currency} · Difference{" "}
            {fmt(m.total - summary(selected).total)} {currency}. Filters leave
            your imported trades unchanged.
          </p>
        </section>
      )}
      <div className="metrics">
        {[
          ["Net P&L · " + currency, fmt(m.total)],
          ["Closed trades", m.count],
          ["Win rate", pct(m.wins, m.count)],
          ["Max drawdown", fmt(m.dd)],
        ].map(([name, value], i) => (
          <section key={name}>
            <small>{name}</small>
            <strong className={i === 0 ? tone(m.total) : ""}>{value}</strong>
          </section>
        ))}
      </div>
      {tab === "Trades" ? (
        <section>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Close · UTC",
                    "Market",
                    "Direction",
                    "Setup",
                    "Net P&L",
                  ].map((v) => (
                    <th key={v}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trades.slice(page * 25, page * 25 + 25).map((t, i) => (
                  <tr key={i}>
                    <td>{t.date.slice(0, 16).replace("T", " ")}</td>
                    <td>{t.symbol}</td>
                    <td>{t.side}</td>
                    <td>{t.setup}</td>
                    <td className={tone(t.pnl)}>{fmt(t.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button disabled={!page} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            {page + 1} / {Math.ceil(trades.length / 25)}
            <button
              disabled={(page + 1) * 25 >= trades.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </section>
      ) : tab === "Coach" ? (
        <section>
          <small>Local review · No external AI</small>
          <h2>Review your results</h2>
          <p>
            Your average result was {fmt(m.total / m.count)} {currency} per
            trade. Winning trades earned {fmt(m.profit)} in total and losing
            trades cost {fmt(m.loss)}.
          </p>
          {groups.length > 1 ? (
            <p>
              Compare your highest and lowest net setups. {groups[0].name}{" "}
              returned {fmt(groups[0].total)} across {groups[0].count} trades.{" "}
              {groups.at(-1)!.name} returned {fmt(groups.at(-1)!.total)} across{" "}
              {groups.at(-1)!.count}. Try excluding either in Simulator to
              measure its effect on drawdown.
            </p>
          ) : (
            <p>Add a setup column to compare strategies across trades.</p>
          )}
          <p>
            Review your largest loss (
            {fmt(trades.reduce((v, t) => Math.min(v, t.pnl), 0))} {currency})
            against your risk plan. Past outcomes do not predict future results.
          </p>
        </section>
      ) : (
        <>
          {tab !== "Behavior" && (
            <section>
              <div className="row">
                <h2>Cumulative P&L</h2>
                <small>{currency} · Zero baseline</small>
              </div>
              <Chart values={m.curve} />
              <div className="row">
                <small>{trades[0]?.date.slice(0, 10)}</small>
                <small>{trades.at(-1)?.date.slice(0, 10)}</small>
              </div>
            </section>
          )}
          {(tab === "Behavior"
            ? ([
                ["Plan followed", groups],
                ["Direction", sides],
              ] as const)
            : ([["Setup", groups]] as const)
          ).map(([label, list]) => (
            <section key={label}>
              <h2>{label}</h2>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{label}</th>
                      <th>Trades</th>
                      <th>Win rate</th>
                      <th>Net P&L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((g) => (
                      <tr key={g.name}>
                        <td>{g.name}</td>
                        <td>{g.count}</td>
                        <td>{pct(g.wins, g.count)}</td>
                        <td className={tone(g.total)}>{fmt(g.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}
function App() {
  const [data, setData] = useState<{
    rows: Trade[];
    sample: boolean;
    id: number;
  } | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [auth, setAuth] = useState({ enabled: false, signed: false });
  const job = useRef<Worker | null>(null),
    serial = useRef(0),
    input = useRef<HTMLInputElement>(null);
  function clear() {
    serial.current++;
    job.current?.terminate();
    job.current = null;
    setData(null);
    setError("");
    setBusy(false);
    if (input.current) input.current.value = "";
  }
  useEffect(() => {
    if (import.meta.env.PROD)
      fetch("/api/auth/status", { cache: "no-store" })
        .then((r) => r.json())
        .then((s) => setAuth(s))
        .catch(() => {});
    const channel = new BroadcastChannel("ledger-signout");
    channel.onmessage = () => {
      clear();
      setAuth((a) => ({ ...a, signed: false }));
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restore);
    return () => {
      channel.close();
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  async function load(files: File[], sample = false) {
    const id = ++serial.current;
    job.current?.terminate();
    setBusy(true);
    setError("");
    function fail(message: string) {
      if (id === serial.current) {
        job.current?.terminate();
        job.current = null;
        setBusy(false);
        setError(message);
      }
    }
    try {
      if (sample) {
        const response = await fetch("/examples/sample.csv");
        if (id !== serial.current) return;
        files = [new File([await response.blob()], "sample.csv")];
      }
      if (id !== serial.current) return;
      if (
        files.some((f) => !/[.](csv|xlsx)$/i.test(f.name)) ||
        files.reduce((n, f) => n + f.size, 0) > 20 * 1024 * 1024
      )
        return fail("Select CSV or XLSX files totaling up to 20 MB.");
      const w = (job.current = new Worker(
        new URL("./import.worker.ts", import.meta.url),
        { type: "module" },
      ));
      w.onerror = () => fail("The import worker stopped. Try a smaller file.");
      w.onmessage = ({ data: reply }) => {
        if (serial.current !== id) return;
        if (reply.error) return fail(reply.error);
        w.terminate();
        job.current = null;
        setBusy(false);
        setData({ rows: reply.result, sample, id });
      };
      w.postMessage(files);
    } catch {
      fail("Could not open the selected files.");
    }
  }
  const pick = (
    <button
      className="primary"
      disabled={busy}
      onClick={() => input.current?.click()}
    >
      {busy ? "Analyzing…" : data ? "Replace trades" : "Import trades"}
    </button>
  );
  return (
    <main>
      <header className="row">
        <div className="brand">
          <img src="/favicon.svg" alt="" width="34" />
          Trade Ledger
        </div>
        <div className="actions">
          <small className="badge">● Tab only</small>
          {auth.enabled &&
            (auth.signed ? (
              <button
                onClick={async () => {
                  clear();
                  const c = new BroadcastChannel("ledger-signout");
                  c.postMessage("clear");
                  c.close();
                  const response = await fetch("/api/auth/logout", {
                    method: "POST",
                  }).catch(() => null);
                  if (response?.ok) location.replace("/");
                  else
                    setError(
                      "Workspace cleared. Sign-out could not be confirmed.",
                    );
                }}
              >
                Sign out
              </button>
            ) : (
              !data &&
              !busy && <a href="/api/auth/login">Sign in with Google</a>
            ))}
        </div>
      </header>
      <input
        hidden
        ref={input}
        type="file"
        multiple
        accept=".csv,.xlsx"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void load(files);
        }}
      />
      {data ? (
        <div className="row tools">
          <small>
            {data.sample ? "Sample journal" : "Private journal"} ·{" "}
            {data.rows.length} trades
          </small>
          <div className="actions">
            {pick}
            <button onClick={clear}>Clear workspace</button>
          </div>
        </div>
      ) : (
        <section className="welcome">
          <small className="green">PRIVATE TRADING JOURNAL</small>
          <h1>Review your trades.</h1>
          <p>
            Explore performance, compare setups and replay decisions. Your files
            stay in this tab. Closing or refreshing it clears the analysis.
          </p>
          <div className="actions">
            {pick}
            <button disabled={busy} onClick={() => load([], true)}>
              Explore 1,000 sample trades
            </button>
            {busy && <button onClick={clear}>Cancel</button>}
          </div>
        </section>
      )}
      {(error || location.search.includes("signin=failed")) && (
        <p role="alert">
          {error || "Google sign-in did not finish. Please try again."}{" "}
          {data && error && "Your current report is unchanged."}
        </p>
      )}
      {data && <Report key={data.id} rows={data.rows} />}
      <footer>
        <p>
          CSV or XLSX · First worksheet · 20 MB and 100,000 trades per batch.
          Select multiple files together to combine them. A successful import
          replaces the previous batch.
        </p>
        <p>
          Include symbol, ISO exit date and net P&L. USD is assumed when
          currency is missing. Use the template for simple stock trades.{" "}
          <a href="/template.csv" download>
            Download template
          </a>
        </p>
        <p>
          Only reports you explicitly download are saved. Keep your original
          files. No investment advice.
        </p>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
