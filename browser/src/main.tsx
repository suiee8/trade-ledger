import { CoachPanel } from "./CoachPanel";
import { review } from "./coach.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { group, summary, type Trade } from "./analysis.ts";
import { Shell } from "./components/Shell";
import { ROUTE_LABELS, type Route } from "./routes";
import {
  IconAnalytics,
  IconBehavior,
  IconSimulator,
  IconTrades,
} from "./components/icons";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/sora/latin-600.css";
import "./theme.css";
import "./components/shell-effects.css";
import "./style.css";

const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const pct = (n: number, d: number) =>
  d ? ((100 * n) / d).toFixed(1) + "%" : "—";
const tone = (n: number) => (n < 0 ? "tone-loss" : "tone-profit");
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
      aria-label="Cumulative profit and loss by closing time"
      viewBox="0 0 900 200"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#6384ee" stopOpacity=".28" />
          <stop offset="1" stopColor="#6384ee" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[20, 60, 100, 140, 180].map((a) => (
        <path key={a} stroke="#253543" d={"M0 " + a + "h900"} />
      ))}
      <path stroke="#8494a7" strokeDasharray="4 6" d={"M0 " + y(0) + "h900"} />
      <path d={path + " L900 200 H0 Z"} fill="url(#area)" />
      <path
        d={path}
        stroke="#6384ee"
        strokeWidth="2"
        fill="none"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
function Coach({ trades, currency }: { trades: Trade[]; currency: string }) {
  const r = useMemo(() => review(trades), [trades]);
  const [focus, setFocus] = useState("Performance");
  const money = (n: number | null) =>
    n === null ? "—" : fmt(n) + " " + currency;
  const best = r.comparisons[0],
    low = r.comparisons.at(-1);
  return (
    <section className="glass panel coach-review">
      <h2 className="panel-title">Review your results</h2>
      <p className="muted">
        Local analysis of {trades.length} selected trades.{" "}
        {trades.length < 20
          ? "Small sample. Treat these results as preliminary."
          : "Historical results cannot predict future returns."}
      </p>
      <div className="row-actions">
        {["Performance", "Risk", "Patterns"].map((label) => (
          <button
            key={label}
            className={focus === label ? "btn btn-primary" : "btn"}
            aria-pressed={focus === label}
            onClick={() => setFocus(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {focus === "Performance" ? (
          <>
            <p>
              Average per trade <strong>{money(r.average)}</strong>. Average win{" "}
              {money(r.averageWin)}. Average loss size {money(r.averageLoss)}.
            </p>
            <p>
              {r.averageLoss === null
                ? "No losses recorded. Check that the export includes losing trades before assessing risk."
                : r.averageWin === null
                  ? "No wins recorded. Review the entry criteria and planned exits for these trades."
                  : r.averageLoss > r.averageWin
                    ? "The average loss exceeds the average win. Compare your actual exits against your planned stops."
                    : "Compare your largest losses with a typical win in the Risk review."}
            </p>
          </>
        ) : focus === "Risk" ? (
          <>
            <p>
              {r.worst ? (
                <>
                  Largest loss <strong>{money(r.worst.pnl)}</strong> on{" "}
                  {r.worst.symbol}, {r.worst.date.slice(0, 10)} UTC. Longest
                  losing streak {r.longest}. Check the position size and exit
                  against your original risk limit.
                </>
              ) : (
                "No losing trades in this selection. A loss limit still matters."
              )}
            </p>
            {trades[0]?.fills && (
              <p>
                {r.liquidations} liquidation fills across {r.affected} closed
                positions.{" "}
                {r.affected > 0 &&
                  "Review margin and leverage on those positions before comparing strategies."}
              </p>
            )}
          </>
        ) : (
          <>
            <p>
              Comparing average results by {r.by} with at least five trades per
              group.
            </p>
            {best && low && best.average > low.average ? (
              <p>
                {best.name} averaged {money(best.average)} over {best.count}{" "}
                trades. {low.name} averaged {money(low.average)} over{" "}
                {low.count}. Compare the trade sizes and market conditions
                before attributing the gap to strategy.
              </p>
            ) : (
              <p>
                No clear comparison yet. Include more trades across different
                markets or add setup labels.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Report({
  rows,
  tab,
  coach,
  close,
}: {
  rows: Trade[];
  tab: string;
  coach: boolean;
  close: () => void;
}) {
  const [symbol, setSymbol] = useState(""),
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
  const estimate = !!rows[0].fills;
  const labelPnl = estimate ? "Est. gross P&L" : "Net P&L";
  function download() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            currency,
            ...(estimate
              ? {
                  estimatedGross: m.total,
                  assumptions:
                    "Linear unit contracts, one net position per market starting flat, before fees and funding",
                }
              : { net: m.total }),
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
      {coach && (
        <CoachPanel
          key={JSON.stringify([symbol, simulated, exclude, side])}
          rows={trades}
          scope={
            (symbol || "All markets") +
            (simulated
              ? " · Simulator " +
                (side || "both sides") +
                (exclude ? " excluding " + exclude : "")
              : "")
          }
          close={close}
        >
          <Coach trades={trades} currency={currency} />
        </CoachPanel>
      )}
      <div className="row">
        <h1 className="screen-title">{tab}</h1>
        <div className="row-actions">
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
          <button className="btn" onClick={download}>
            Export report
          </button>
        </div>
      </div>
      {simulated && (
        <section className="glass panel">
          <h2 className="panel-title">Replay with filters</h2>
          <div className="row-actions">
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
            Original {labelPnl} {fmt(summary(selected).total)} {currency} ·
            Difference {fmt(m.total - summary(selected).total)} {currency}.
            Filters leave your imported trades unchanged.
          </p>
        </section>
      )}
      {estimate && (
        <section className="glass panel" role="note">
          <strong>
            Estimated gross P&L ·{" "}
            {trades.reduce((n, t) => n + (t.fills ?? 0), 0)} fills ·{" "}
            {trades.reduce((n, t) => n + (t.liquidations ?? 0), 0)} liquidation
            fills
          </strong>
          <p>
            Each trade runs from flat to flat. Assumes one account starting
            flat, one net position per market, linear contracts with multiplier
            1 and a shared quote currency. Fees and funding are excluded. Use
            closed trades with net P&L for exact results.
          </p>
        </section>
      )}
      <div className="kpi-strip">
        {[
          [labelPnl + " · " + currency, fmt(m.total)],
          ["Closed trades", m.count],
          ["Win rate", pct(m.wins, m.count)],
          ["Max drawdown", fmt(m.dd)],
        ].map(([name, value], i) => (
          <section className="glass panel kpi" key={name}>
            <small className="label">{name}</small>
            <strong className={"kpi-value " + (i === 0 ? tone(m.total) : "")}>
              {value}
            </strong>
          </section>
        ))}
      </div>
      {tab === "Trades" ? (
        <section className="glass panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {[
                    "Close · UTC",
                    "Market",
                    "Direction",
                    estimate ? "Exit details" : "Setup",
                    labelPnl,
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
                    <td>
                      {estimate
                        ? t.fills +
                          " fills · " +
                          t.liquidations +
                          " liquidation fills"
                        : t.setup}
                    </td>
                    <td className={tone(t.pnl)}>{fmt(t.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button
              className="btn"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            {page + 1} / {Math.ceil(trades.length / 25)}
            <button
              className="btn"
              disabled={(page + 1) * 25 >= trades.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </section>
      ) : (
        <>
          {tab !== "Behavior" && (
            <section className="glass panel">
              <div className="row">
                <h2 className="panel-title">Cumulative P&L</h2>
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
            : ([
                [estimate ? "Direction" : "Setup", estimate ? sides : groups],
              ] as const)
          ).map(([label, list]) => (
            <section className="glass panel" key={label}>
              <h2 className="panel-title">{label}</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{label}</th>
                      <th>Trades</th>
                      <th>Win rate</th>
                      <th>{labelPnl}</th>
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
const sections = [
  {
    title: "Trades",
    icon: IconTrades,
    description: "Inspect individual trades, markets and net results.",
  },
  {
    title: "Analytics",
    icon: IconAnalytics,
    description:
      "Review P&L, win rate, drawdown, and performance by market or setup.",
  },
  {
    title: "Behavior",
    icon: IconBehavior,
    description:
      "Compare results by direction and whether you followed your plan.",
  },
  {
    title: "Simulator",
    icon: IconSimulator,
    description: "Compare what-if rules against your trading history.",
  },
];

function App() {
  const [route, setRoute] = useState<Route>("dashboard");
  const [coach, setCoach] = useState(false);
  function navigate(next: Route) {
    setCoach(false);
    setRoute(next);
    window.scrollTo(0, 0);
  }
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
    navigate("dashboard");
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
        window.scrollTo(0, 0);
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
        navigate("analytics");
      };
      w.postMessage(files);
    } catch {
      fail("Could not open the selected files.");
    }
  }
  const pick = (
    <button
      className="btn btn-primary"
      disabled={busy}
      onClick={() => input.current?.click()}
    >
      {busy ? "Analyzing…" : data ? "Replace trades" : "Import trades"}
    </button>
  );
  const report = ["analytics", "behavior", "simulator", "trades"].includes(
    route,
  );
  const sampleButton = (
    <button className="btn" disabled={busy} onClick={() => load([], true)}>
      Explore 1,000 sample trades
    </button>
  );
  return (
    <Shell
      route={route}
      onNavigate={navigate}
      busy={busy}
      coachOpen={coach}
      showCoach={true}
      onToggleCoach={() => {
        setCoach(!coach);
        window.scrollTo(0, 0);
      }}
      filters={null}
      status={
        <div className="row-actions">
          {auth.enabled &&
            (auth.signed ? (
              <button
                className="btn"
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
      }
    >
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
      {(error || location.search.includes("signin=failed")) && (
        <p role="alert">
          {error || "Google sign-in did not finish. Please try again."}{" "}
          {data && error && "Your current report is unchanged."}
          {error && (
            <>
              {" "}
              <a href="/template.csv" download>
                Download template
              </a>{" "}
              <button className="btn" onClick={() => input.current?.click()}>
                Try another file
              </button>
            </>
          )}
        </p>
      )}
      {data && (
        <div className="row tools">
          <small className="muted">
            {data.sample ? "Sample journal" : "Private journal"} ·{" "}
            {data.rows.length} trades
          </small>
          <div className="row-actions">
            {pick}
            <button className="btn" onClick={clear}>
              Clear workspace
            </button>
          </div>
        </div>
      )}
      {coach && (!data || !report) && (
        <CoachPanel
          key={data?.id ?? 0}
          rows={data?.rows ?? []}
          scope="All markets"
          close={() => setCoach(false)}
        >
          {data && (
            <Coach trades={data.rows} currency={data.rows[0].currency} />
          )}
        </CoachPanel>
      )}
      {data && report ? (
        <div className="dashboard">
          <Report
            key={data.id}
            rows={data.rows}
            tab={ROUTE_LABELS[route]}
            coach={coach}
            close={() => setCoach(false)}
          />
        </div>
      ) : route === "dashboard" ? (
        <div className="journal-home">
          <header className="glass panel journal-welcome">
            <p className="eyebrow">Private trading journal</p>
            <h1 className="screen-title">Trade Ledger</h1>
            <p className="lede">
              Understand your trading from your own records. Import a trade
              history, review the results, and see which habits shape your
              performance.
            </p>
            <div className="row-actions">
              {data ? (
                <>
                  <button
                    className="btn btn-primary"
                    onClick={() => navigate("trades")}
                  >
                    View trades
                  </button>
                  <button className="btn" onClick={() => navigate("analytics")}>
                    Open Analytics
                  </button>
                </>
              ) : (
                <>
                  {pick}
                  <a className="btn" href="/template.csv" download>
                    Download template
                  </a>
                  {sampleButton}
                  {busy && (
                    <button className="btn" onClick={clear}>
                      Cancel
                    </button>
                  )}
                </>
              )}
            </div>
            <p className="muted">
              Your files stay in this tab. Closing or refreshing it clears the
              analysis.
            </p>
          </header>
          <section className="glass panel journal-start">
            <h2 className="panel-title">Get started</h2>
            <ol>
              <li>
                Download a trade history CSV or XLSX from your exchange or
                broker.
              </li>
              <li>
                Import up to 20 MB and 100,000 trades together. See Import for
                column requirements.
              </li>
              <li>Export your report before closing the tab to keep a copy.</li>
            </ol>
          </section>
          <section>
            <h2 className="panel-title">Explore your journal</h2>
            <div className="journal-sections">
              {sections.map(({ title, icon: Icon, description }) => (
                <article className="glass panel" key={title}>
                  <Icon />
                  <h3>{title}</h3>
                  <p className="muted">{description}</p>
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="import-screen">
          <h1 className="screen-title">{ROUTE_LABELS[route]}</h1>
          {route === "settings" ? (
            <section className="glass panel">
              <h2 className="panel-title">Private workspace</h2>
              <p>
                Trades stay in this tab. Closing or refreshing it clears your
                journal. Sign-in does not save your trades.
              </p>
            </section>
          ) : (
            <>
              {report && (
                <p className="lede">
                  Import trades or explore the sample journal to see your
                  results.
                </p>
              )}
              <button
                className="dropzone glass"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                {busy
                  ? "Analyzing…"
                  : data
                    ? "Select replacement files"
                    : "Import trades"}
              </button>
              {!data && (
                <div className="row-actions">
                  {sampleButton}
                  {busy && (
                    <button className="btn" onClick={clear}>
                      Cancel
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          <section className="glass panel import-notes">
            <p>
              CSV or XLSX · First worksheet · 20 MB and 100,000 trades per
              batch. Select multiple files together to combine them. A
              successful import replaces the previous batch.
            </p>
            <p>
              For confirmed perpetual futures fills, select the complete history
              for one account, including opening and closing fills. The app
              estimates gross results from price and quantity.
            </p>
            <p>
              For closed trades, include symbol, ISO exit date and net P&L. USD
              is assumed when currency is missing. Use the template for simple
              stock trades.{" "}
              <a href="/template.csv" download>
                Download template
              </a>
            </p>
            <p>
              Only reports you explicitly download are saved. Keep your original
              files. No investment advice.
            </p>
          </section>
        </div>
      )}
    </Shell>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
