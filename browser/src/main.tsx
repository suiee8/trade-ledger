import { Preferences, Settings } from "./Preferences";
import { Match, type Mapping } from "./Match";
import { CoachPanel } from "./CoachPanel";
import { review } from "./coach.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { summary, type Trade } from "./analysis.ts";
import { Shell } from "./components/Shell";
import { ROUTE_LABELS, type Route } from "./routes";
import { Introduction } from "./components/Introduction";
import { Analytics } from "./components/Analytics";
import { Behavior } from "./components/Behavior";
import { Simulator } from "./components/Simulator";
import { Trades } from "./components/Trades";
import { defaults, replay } from "./replay";
import { day } from "./performance";
import { Guide } from "./components/Guide";
import { IconArrow, IconImport } from "./components/icons";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/sora/latin-600.css";
import "./theme.css";
import "./components/shell-effects.css";
import "./style.css";
import "./journal.css";
import "./reports.css";
import "./curves.css";
import { tone } from "./components/ReportUI";

const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const pct = (n: number, d: number) =>
  d ? ((100 * n) / d).toFixed(1) + "%" : "—";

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
  navigate,
  rows,
  tab,
  coach,
  close,
}: {
  rows: Trade[];
  tab: string;
  navigate: (route: Route) => void;
  coach: boolean;
  close: () => void;
}) {
  const [symbol, setSymbol] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [outcome, setOutcome] = useState("");
  const [rules, setRules] = useState(defaults);
  const [selection, setSelection] = useState<{
    name: string;
    items: Trade[];
  } | null>(null);
  const simulated = tab === "Simulator";
  const drill = tab === "Trades" ? selection : null;
  useEffect(() => {
    if (tab !== "Trades") setSelection(null);
  }, [tab]);
  const selected = useMemo(
    () =>
      rows.filter(
        (t) =>
          (!symbol || t.symbol === symbol) &&
          (!from || day(t) >= from) &&
          (!to || day(t) <= to) &&
          (!outcome || Math.sign(t.pnl) === +outcome),
      ),
    [rows, symbol, from, to, outcome],
  );
  const simulation = useMemo(
    () => (simulated ? replay(selected, rules) : null),
    [selected, rules, simulated],
  );
  const trades = simulation?.trades ?? drill?.items ?? selected;
  const m = useMemo(() => summary(trades), [trades]);
  const scope = [
    symbol || "All markets",
    from && "From " + from,
    to && "Through " + to,
    outcome && { "1": "Wins", "-1": "Losses", "0": "Flat" }[outcome],
    drill?.name,
    simulated && "Simulator",
  ]
    .filter(Boolean)
    .join(" · ");
  const inspect = (name: string, items: Trade[]) => {
    const members = new Set(items);
    setSelection({ name, items: selected.filter((t) => members.has(t)) });
    navigate("trades");
  };
  function reset() {
    setSelection(null);
    setSymbol("");
    setFrom("");
    setTo("");
    setOutcome("");
    setRules(defaults);
  }
  const reportKey = JSON.stringify([
    symbol,
    from,
    to,
    outcome,
    drill?.name,
    simulated && rules,
  ]);
  const currency = rows[0].currency;
  const estimate = !!rows[0].fills;
  const labelPnl = estimate ? "Est. gross P&L" : "Net P&L";
  function download() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            currency,
            scope,
            ...(simulated ? { simulationRules: rules } : {}),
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
          key={"coach-" + reportKey}
          rows={trades}
          scope={scope}
          close={close}
        >
          <Coach trades={trades} currency={currency} />
        </CoachPanel>
      )}
      <div className="row report-heading">
        <h1 className="screen-title">{tab}</h1>
        <div className="row-actions report-filters">
          <select
            aria-label="Market"
            value={symbol}
            onChange={(e) => {
              setSelection(null);
              setSymbol(e.target.value);
            }}
          >
            <option value="">All markets</option>
            {[...new Set(rows.map((t) => t.symbol))].sort().map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            aria-label="Outcome"
            value={outcome}
            onChange={(e) => {
              setSelection(null);
              setOutcome(e.target.value);
            }}
          >
            <option value="">All outcomes</option>
            <option value="1">Winners</option>
            <option value="-1">Losers</option>
            <option value="0">Flat</option>
          </select>
          <label>
            From{" "}
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setSelection(null);
                setFrom(e.target.value);
              }}
            />
          </label>
          <label>
            To{" "}
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setSelection(null);
                setTo(e.target.value);
              }}
            />
          </label>
          {(symbol || from || to || outcome || drill) && (
            <button className="btn" onClick={reset}>
              Reset filters
            </button>
          )}
          <button className="btn export" onClick={download}>
            Export report
          </button>
        </div>
      </div>
      {drill && (
        <div className="row">
          <strong>
            {drill.name} · {trades.length} trades
          </strong>
          <button className="btn" onClick={() => setSelection(null)}>
            Clear selection
          </button>
        </div>
      )}
      {estimate && (
        <details className="estimate">
          <summary>
            Estimated gross P&L ·{" "}
            {trades.reduce((n, t) => n + (t.fills ?? 0), 0)} fills ·{" "}
            {trades.reduce((n, t) => n + (t.liquidations ?? 0), 0)} liquidation
            fills · Before fees and funding
          </summary>
          <p>
            Each trade runs from flat to flat. Assumes one account starting
            flat, one net position per market, linear contracts with multiplier
            1 and a shared quote currency. Fees and funding are excluded. Use
            closed trades with net P&L for exact results.
          </p>
        </details>
      )}
      <section aria-label="Performance summary" className="balance-line">
        <div className="balance-total">
          <span>
            {labelPnl} · {currency}
          </span>
          <strong className={"kpi-value " + tone(m.total)}>
            {fmt(m.total)}
          </strong>
          <small>
            {estimate
              ? "Before fees and funding"
              : m.count
                ? day(trades[0]) + " – " + day(trades[m.count - 1])
                : "No matching trades"}
          </small>
        </div>
        <div>
          <span>Closed trades</span>
          <strong className="kpi-value">
            {m.count.toLocaleString("en-US")}
          </strong>
          <small>{m.count - m.decided} flat</small>
        </div>
        <div className="balance-wins">
          <span>Win rate</span>
          <strong className="kpi-value">{pct(m.wins, m.decided)}</strong>
          <small>
            <b className="tone-profit">{m.wins} wins</b> ·{" "}
            <b className="tone-loss">{m.decided - m.wins} losses</b>
          </small>
          {!!m.decided && (
            <div className="win-bar" aria-hidden="true">
              <i style={{ width: (100 * m.wins) / m.decided + "%" }} />
            </div>
          )}
        </div>
        <div>
          <span>Max drawdown</span>
          <strong className={"kpi-value " + tone(-m.dd)}>{fmt(m.dd)}</strong>
          <small>Peak to trough</small>
        </div>
      </section>
      {simulated && outcome && (
        <p className="estimate">
          Outcome filters use information only available after closing. Reset
          filters to replay the full history.
        </p>
      )}
      {simulated && simulation && selected.length > 0 && (
        <Simulator
          rows={selected}
          rules={rules}
          setRules={setRules}
          result={simulation}
        />
      )}
      {!trades.length ? (
        <p className="glass panel">
          No matching trades. Adjust the filters or reset the rules.
        </p>
      ) : tab === "Trades" ? (
        <Trades key={reportKey} rows={trades} />
      ) : tab === "Behavior" ? (
        <Behavior key={reportKey} rows={trades} inspect={inspect} />
      ) : tab === "Analytics" ? (
        <Analytics key={reportKey} rows={trades} inspect={inspect} />
      ) : null}
    </>
  );
}
function App() {
  const [connection, connect] = useState({ index: 0, keyText: "" });
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCoach(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);

  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [manual, setManual] = useState(false);
  const [route, setRoute] = useState<Route>("dashboard");
  const [coach, setCoach] = useState(false);
  function navigate(next: Route) {
    setCoach(false);
    setMapping(null);
    setError("");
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
  const [imported, setImported] = useState<{
    id: number;
    count: number;
    positions: boolean;
  } | null>(null);
  useEffect(() => {
    if (!imported) return;
    const timer = window.setTimeout(() => setImported(null), 6500);
    return () => window.clearTimeout(timer);
  }, [imported]);
  const [auth, setAuth] = useState({ enabled: false, signed: false });
  const job = useRef<Worker | null>(null),
    serial = useRef(0),
    input = useRef<HTMLInputElement>(null);
  function clear() {
    serial.current++;
    job.current?.terminate();
    job.current = null;
    connect({ index: 0, keyText: "" });
    setManual(false);
    setData(null);
    setImported(null);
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
  async function load(
    files: File[],
    sample = false,
    destination: Route | "coach" = "analytics",
    maps: string[][] = [],
  ) {
    setMapping(null);
    const id = ++serial.current;
    job.current?.terminate();
    setImported(null);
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
        if (reply.headers) {
          fail(
            reply.error.startsWith("Missing ")
              ? "We couldn’t identify every column. Match the fields below to continue."
              : reply.error,
          );
          setMapping({ ...reply, files, maps });
          return;
        }
        if (reply.error) return fail(reply.error);
        w.terminate();
        job.current = null;
        setBusy(false);
        setData({ rows: reply.result, sample, id });
        if (!sample)
          setImported({
            id,
            count: reply.result.length,
            positions: !!reply.result[0]?.fills,
          });
        navigate(destination === "coach" ? "analytics" : destination);
        if (destination === "coach") setCoach(true);
      };
      w.postMessage({
        files,
        maps,
        manual: !sample && route === "import" && manual,
      });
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
      <IconImport />
      {busy ? "Analyzing…" : data ? "Replace trades" : "Import trades"}
    </button>
  );
  const report = ["analytics", "behavior", "simulator", "trades"].includes(
    route,
  );
  const sampleButton = (
    <button className="btn" disabled={busy} onClick={() => load([], true)}>
      Explore 1,000 sample trades <IconArrow />
    </button>
  );
  return (
    <Preferences.Provider
      value={{
        ...connection,
        change: (index, keyText) => connect({ index, keyText }),
        settings: () => navigate("settings"),
      }}
    >
      <Shell
        route={route}
        onNavigate={navigate}
        busy={busy}
        coachOpen={coach}
        showCoach={true}
        onToggleCoach={() => {
          setCoach((open) => !open);
        }}
        filters={
          <div
            className="notification-slot"
            aria-live="polite"
            aria-atomic="true"
          >
            {imported && (
              <div key={imported.id} className="import-success" role="status">
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="m7.5 12 3 3 6-6" />
                </svg>
                <span>
                  Import successful <span aria-hidden="true">·</span>{" "}
                  {imported.count.toLocaleString("en-US")}{" "}
                  {imported.positions ? "position" : "trade"}
                  {imported.count === 1 ? "" : "s"}
                </span>
                <button
                  type="button"
                  aria-label="Dismiss import notification"
                  onClick={() => setImported(null)}
                >
                  ×
                </button>
              </div>
            )}
          </div>
        }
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
            {error && !mapping && (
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
        {mapping && (
          <Match
            source={mapping}
            apply={(maps) => load(mapping.files, false, "analytics", maps)}
            cancel={() => {
              setMapping(null);
              setError("");
            }}
          />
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
              navigate={navigate}
              rows={data.rows}
              tab={ROUTE_LABELS[route]}
              coach={coach}
              close={() => setCoach(false)}
            />
          </div>
        ) : route === "dashboard" ? (
          <Introduction
            rows={data?.rows}
            busy={busy}
            open={(next) => {
              if (next === "import") navigate("import");
              else if (!data) void load([], true, next);
              else if (next === "coach") {
                window.scrollTo(0, 0);
                setCoach(true);
              } else navigate(next);
            }}
            actions={
              data ? (
                <>
                  <button
                    className="btn btn-primary"
                    onClick={() => navigate("analytics")}
                  >
                    Open Analytics
                  </button>
                  <button className="btn" onClick={() => navigate("trades")}>
                    View trades
                  </button>
                </>
              ) : (
                <>
                  {pick}
                  {sampleButton}
                  {busy && (
                    <button className="btn" onClick={clear}>
                      Cancel
                    </button>
                  )}
                </>
              )
            }
          />
        ) : route === "settings" ? (
          <Settings rows={data?.rows ?? []} open={() => setCoach(true)} />
        ) : (
          <Guide
            manual={manual}
            setManual={setManual}
            route={route}
            data={!!data}
            busy={busy}
            pick={() => input.current?.click()}
            load={(files) => void load(files)}
            actions={
              <>
                {sampleButton}
                {busy && (
                  <button className="btn" onClick={clear}>
                    Cancel
                  </button>
                )}
              </>
            }
          />
        )}
      </Shell>
    </Preferences.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
