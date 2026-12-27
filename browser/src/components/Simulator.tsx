import {
  useEffect,
  useState,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Trade } from "../analysis";
import { performance } from "../performance";
import { defaults, type replay, type Rules } from "../replay";
import { Panel, fmt, pct, tone } from "./ReportUI";
import { Curve } from "./Curve";

function PairedInterval({ result }: { result: ReturnType<typeof replay> }) {
  const [interval, setBounds] = useState<number[]>();
  useEffect(() => {
    const worker = new Worker(
      new URL("../interval.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = ({ data }) => {
      setBounds(data);
      worker.terminate();
    };
    worker.onerror = () => setBounds([]);
    worker.postMessage(result.delta);
    return () => worker.terminate();
  }, [result]);
  if (!interval) return <p role="status">Resampling trade differences…</p>;
  if (!interval.length) return <p>Interval unavailable.</p>;
  return (
    <p>
      Change per original trade · 95% interval {fmt(interval[0])} to{" "}
      {fmt(interval[1])}.{" "}
      {interval[0] <= 0 && interval[1] >= 0 ? "This range includes zero. " : ""}
      Based on 1,000 paired bootstrap samples. Skipped trades contribute zero to
      the replay.
    </p>
  );
}
export function Simulator({
  rows,
  rules,
  setRules,
  result,
}: {
  rows: Trade[];
  rules: Rules;
  setRules: Dispatch<SetStateAction<Rules>>;
  result: ReturnType<typeof replay>;
}) {
  const a = useMemo(() => performance(rows), [rows]),
    b = useMemo(() => performance(result.trades), [result]);
  const change = (k: keyof Rules, value: string) =>
    setRules((old) => ({ ...old, [k]: value }));
  const select = (
    key: keyof Rules,
    label: string,
    all: string,
    items: string[],
    disabled = false,
  ) => (
    <label>
      {label}
      <select
        aria-label={label}
        disabled={disabled}
        value={rules[key]}
        onChange={(e) => change(key, e.target.value)}
      >
        <option value="">{all}</option>
        {[...new Set(items)].sort().map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  const fields: [keyof Rules, string, boolean][] = [
    ["cap", "Daily loss cap", !result.timed],
    ["limit", "Most trades per day", !result.timed],
    ["losses", "Stop after losses", !result.timed],
    ["risk", "Cap risk per trade", !rows.some((t) => t.risk)],
  ];
  const metrics: [string, number | null, number | null][] = [
    ["Trades", a.count, b.count],
    ["P&L", a.total, b.total],
    [
      "Win rate",
      a.decided ? a.wins / a.decided : null,
      b.decided ? b.wins / b.decided : null,
    ],
    ["Max drawdown", a.dd, b.dd],
    ["Profit factor", a.factor, b.factor],
    ["Per trade", a.average, b.average],
  ];
  return (
    <div className="report-surface simulation-workbench">
      <Panel
        title="What-if rules"
        tools={
          <button className="btn" onClick={() => setRules(defaults)}>
            Reset rules
          </button>
        }
      >
        <p role="status" aria-atomic="true">
          Replay keeps <strong>{b.count.toLocaleString("en-US")}</strong> of{" "}
          {a.count.toLocaleString("en-US")} trades. P&amp;L changes from{" "}
          {fmt(a.total)} to <strong>{fmt(b.total)}</strong>.
        </p>
        <div className="rule-grid">
          {select("side", "Direction", "All directions", ["Long", "Short"])}
          {select(
            "exclude",
            "Exclude setup",
            "Keep all setups",
            rows.map((t) => t.setup),
          )}
          {select(
            "market",
            "Exclude market",
            "Keep all markets",
            rows.map((t) => t.symbol),
          )}
          {select(
            "hour",
            "Exclude entry hour",
            "All hours",
            Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")),
            !result.timed,
          )}
          {fields.map(([k, label, disabled]) => (
            <label key={k}>
              {label}
              <input
                type="number"
                min="0"
                step={k === "limit" || k === "losses" ? 1 : "any"}
                placeholder="Off"
                disabled={disabled}
                value={rules[k]}
                onChange={(e) => change(k, e.target.value)}
              />
            </label>
          ))}
        </div>
        <p>
          {result.timed
            ? "Daily rules use UTC entry dates and losses realized before each entry."
            : "Daily rules require entry and exit timestamps for every trade."}{" "}
          Risk caps scale P&L proportionally where planned risk is recorded.
          Blank or zero limits are off.
        </p>
      </Panel>
      <Panel
        title="Before and after"
        tools={<small>Original in gold · Replay in blue</small>}
      >
        <div className="replay-comparison">
          <div className="axis-pad">
            <Curve
              axis
              rows={rows}
              values={result.curve}
              comparison={a.curve}
            />
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label="Simulation comparison">
            <table>
              <thead>
                <tr>
                  <th>Measure</th>
                  <th>Original</th>
                  <th>Replay</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map(([label, x, y]) => {
                  const show = (n: number | null) =>
                    n === null
                      ? "N/A"
                      : label === "Win rate"
                        ? pct(n)
                        : label === "Trades"
                          ? n
                          : fmt(n);
                  const diff = x === null || y === null ? null : y - x;
                  return (
                    <tr key={label}>
                      <td>{label}</td>
                      <td>{show(x)}</td>
                      <td>{show(y)}</td>
                      <td
                        className={
                          label === "Trades"
                            ? ""
                            : tone(
                                (diff ?? 0) *
                                  (label === "Max drawdown" ? -1 : 1),
                              )
                        }
                      >
                        {label === "Win rate" && diff !== null
                          ? (100 * diff).toFixed(1) + " pp"
                          : show(diff)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <p>
          {a.count - b.count} skipped · {result.scaled} resized.{" "}
          {Array.from(
            result.skipped,
            ([reason, count]) => reason + " " + count,
          ).join(" · ")}
        </p>
        {rows.length >= 30 && (result.scaled || result.skipped.size) ? (
          <PairedInterval
            key={JSON.stringify([rules, rows.length, rows[0].date])}
            result={result}
          />
        ) : null}
        <p>
          Rules chosen on this history can overstate improvement. Test them on
          another period before drawing conclusions.
        </p>
      </Panel>
    </div>
  );
}
