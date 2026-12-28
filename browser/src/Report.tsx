import { useEffect, useMemo, useState } from "react";
import type { Route } from "./routes";
import { summary, type Trade } from "./analysis.ts";
import { CoachPanel } from "./CoachPanel";
import { review } from "./coach.ts";
import { Analytics } from "./components/Analytics";
import { Behavior } from "./components/Behavior";
import { Simulator } from "./components/Simulator";
import { Trades } from "./components/Trades";
import { defaults, replay } from "./replay";
import { day } from "./performance";
import { tone } from "./components/ReportUI";

const fmt = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const pct = (n: number, d: number) =>
  d ? ((100 * n) / d).toFixed(1) + "%" : "N/A";

function Coach({ trades, currency }: { trades: Trade[]; currency: string }) {
  const r = useMemo(() => review(trades), [trades]);
  const [focus, setFocus] = useState("Performance");
  const money = (n: number | null) =>
    n === null ? "N/A" : fmt(n) + " " + currency;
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

export default function Report({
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
  const [filtersOpen, setFiltersOpen] = useState(false);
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
            drawdown: m.dd, // Magnitude retained for existing report readers.
            drawdownFromPeak: -m.dd,
            drawdownTrades: m.drawdownEnd - m.drawdownStart,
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
        <button className="btn filter-toggle" aria-expanded={filtersOpen} aria-controls="report-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}>
          Filters{[symbol, from, to, outcome].filter(Boolean).length ? " · " + [symbol, from, to, outcome].filter(Boolean).length : ""}
        </button>
        <div id="report-filters" className="row-actions report-filters" data-open={filtersOpen}>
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
          {drill.name === "Maximum drawdown" && (
            <button className="btn" onClick={() => navigate("analytics")}>Back to analytics</button>
          )}
          <button className="btn" onClick={() => setSelection(null)}>
            Clear selection
          </button>
        </div>
      )}
      {!filtersOpen && (symbol || from || to || outcome) && (
        <div className="mobile-scope">{scope} <button className="btn" onClick={reset}>Reset filters</button></div>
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
                ? day(trades[0]) + " to " + day(trades[m.count - 1])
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
          <strong className={"kpi-value " + tone(-m.dd)}>{fmt(m.dd ? -m.dd : 0)}</strong>
          {m.dd > 0 && tab === "Analytics" ? (
            <button className="inspect-drop" onClick={() => inspect("Maximum drawdown",
              trades.slice(m.drawdownStart, m.drawdownEnd))}>
              Inspect {m.drawdownEnd - m.drawdownStart} {m.drawdownEnd - m.drawdownStart === 1 ? "trade" : "trades"} ↗
            </button>
          ) : <small>From previous peak</small>}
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
export function JournalCoach({
  rows,
  close,
}: {
  rows: Trade[];
  close: () => void;
}) {
  return (
    <CoachPanel rows={rows} scope="All markets" close={close}>
      {rows.length > 0 && <Coach trades={rows} currency={rows[0].currency} />}
    </CoachPanel>
  );
}
