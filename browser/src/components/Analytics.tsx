import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { summary, type Trade } from "../analysis";
import {
  bucket,
  day,
  dimensions,
  performance,
  segments,
  week,
  weekday,
} from "../performance";
import { Curve } from "./Curve";
import {
  Chapter,
  Comparison,
  Panel,
  Figures,
  fmt,
  pct,
  tone,
  type ReportProps,
} from "./ReportUI";
import { Distribution, MonteCarlo } from "./Distribution";
import { IconChevron } from "./icons";
import { usePhoneLayout } from "./usePhoneLayout";

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumSignificantDigits: 3,
});
function Calendar({ rows, inspect }: ReportProps) {
  const phone = usePhoneLayout();
  const days = useMemo(() => bucket(rows, day), [rows]);
  const months = [...new Set([...days.keys()].map((d) => d.slice(0, 7)))];
  const [month, setMonth] = useState(months.at(-1)!);
  const start = weekday(month + "-01");
  const [year, m] = month.split("-").map(Number);
  const length = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const weeks = Array.from(
    { length },
    (_, i) => month + "-" + String(i + 1).padStart(2, "0"),
  );
  const list = weeks.flatMap((d) => days.get(d) ?? []);
  return (
    <Panel
      title="P&L calendar"
      tools={
        <select
          value={month}
          aria-label="Calendar month"
          onChange={(e) => setMonth(e.target.value)}
        >
          {months.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      }
    >
      <div className="pnl-month">
        {week.map((w) => (
          <small key={w}>{w}</small>
        ))}
        {Array.from({ length: start }, (_, i) => (
          <span key={i} />
        ))}
        {weeks.map((d, i) => {
          const items = days.get(d),
            total = items ? summary(items).total : 0;
          return (
            <button
              key={d}
              disabled={!items}
              className={tone(total)}
              aria-label={d + " · " + (items ? fmt(total) : "No trades")}
              onClick={() => items && inspect(d, items)}
            >
              {i + 1}
              {items && (
                <b>
                  {phone && fmt(total).length > 7
                    ? compact.format(total)
                    : fmt(total)}
                </b>
              )}
            </button>
          );
        })}
      </div>
      <div className="row chart-foot">
        <span>{list.length} closes</span>
        {phone && <span>Tap a day for details</span>}
        <strong className={tone(summary(list).total)}>
          {fmt(summary(list).total)} {rows[0].currency}
        </strong>
      </div>
    </Panel>
  );
}

function Hours({ rows, inspect }: ReportProps) {
  const phone = usePhoneLayout();
  const entry = rows.every((t) => t.entry);
  const [value, setValue] = useState("");
  const [windowIndex, setWindowIndex] = useState<number>();
  const cells = useMemo(
    () =>
      bucket(
        rows.filter((t) => !t.dateOnly),
        (t) => {
          const stamp = entry ? t.entry! : t.date;
          return week[weekday(stamp)] + " " + stamp.slice(11, 13) + ":00";
        },
      ),
    [rows, entry],
  );
  if (!cells.size)
    return (
      <Panel title="Weekday and hour">
        <p>
          Include timestamps to compare hourly results. Date-only records are
          excluded.
        </p>
      </Panel>
    );
  const sums = new Map(Array.from(cells, ([k, v]) => [k, summary(v).total]));
  const high = Math.max(...Array.from(sums.values(), Math.abs), 0.00001);
  const hours = Array.from({ length: 24 }, (_, i) =>
    String(i).padStart(2, "0"),
  );
  const counts = [0, 0, 0, 0];
  for (const [key, trades] of cells) {
    counts[Math.floor(Number(key.slice(-5, -3)) / 6)] += trades.length;
  }
  const index = windowIndex ?? counts.indexOf(Math.max(...counts));
  const visible = phone ? hours.slice(index * 6, index * 6 + 6) : hours;
  return (
    <Panel
      title="Weekday and hour"
      tools={
        <small>
          {entry ? "Entry" : "Close"} time · UTC
          {rows.some((t) => t.dateOnly) ? " · Timed trades only" : ""}
        </small>
      }
    >
      {phone && (
        <div role="group" aria-label="Hours in UTC" className="hour-windows">
          {counts.map((count, i) => (
            <button
              key={i}
              aria-pressed={index === i}
              onClick={() => {
                setWindowIndex(i);
                setValue("");
              }}
            >
              {hours[i * 6]}–{hours[i * 6 + 5]}
              <small>{count.toLocaleString("en-US")} trades</small>
            </button>
          ))}
        </div>
      )}
      <div className="table-wrap">
        <div className="heat">
          <div>
            <span />
            {visible.map((h) => (
              <small key={h}>{phone || +h % 3 === 0 ? h : ""}</small>
            ))}
          </div>
          {week.map((w) => (
            <div key={w}>
              <small>{w}</small>
              {visible.map((h) => {
                const k = w + " " + h + ":00",
                  n = sums.get(k),
                  items = cells.get(k);
                const label = k + " · " + items?.length + " trades · " + fmt(n);
                return (
                  <button
                    key={h}
                    disabled={!items}
                    aria-label={items ? label : k + " no trades"}
                    onFocus={() => setValue(label)}
                    onMouseEnter={() => items && setValue(label)}
                    onClick={() => items && inspect(k, items)}
                    style={
                      n === undefined
                        ? {}
                        : {
                            background:
                              "rgba(" +
                              (n < 0 ? "245,117,112," : "46,205,167,") +
                              (0.22 + 0.78 * Math.sqrt(Math.abs(n) / high)) +
                              ")",
                          }
                    }
                  >
                    {phone &&
                      n !== undefined &&
                      (n < 0 ? "−" : n === 0 ? "0" : "+")}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="row chart-foot">
        <span className="tone-loss">Loss</span>
        <span>{value || "Select a cell to see trades"}</span>
        <span className="tone-profit">Profit</span>
      </div>
    </Panel>
  );
}

const measures = {
  mean: "Per trade",
  total: "P&L",
  rate: "Win rate",
  n: "Trades",
  r: "Average R",
};
type Segment = ReturnType<typeof segments>[number];
const segmentFields: [string, (s: Segment) => ReactNode][] = [
  ["Trades", (s) => s.n],
  ["Win rate", (s) => (s.rate === null ? "—" : pct(s.rate))],
  ["P&L", (s) => <span className={tone(s.total)}>{fmt(s.total)}</span>],
  ["Per trade", (s) => <span className={tone(s.mean)}>{fmt(s.mean)}</span>],
  ["Profit factor", (s) => fmt(s.factor)],
  ["Avg R", (s) => <span className={tone(s.r ?? 0)}>{fmt(s.r)}</span>],
  [
    "95% CI per trade",
    (s) =>
      s.margin === null
        ? "—"
        : fmt(s.mean - s.margin) + " to " + fmt(s.mean + s.margin),
  ],
  [
    "q-value",
    (s) => (s.q === null ? "—" : s.q < 0.001 ? "<0.001" : s.q.toFixed(3)),
  ],
];

function Segments({ rows, inspect }: ReportProps) {
  const phone = usePhoneLayout();
  const [key, setKey] = useState("Symbol"),
    [metric, setMetric] = useState<keyof typeof measures>("mean"),
    [page, setPage] = useState(0);
  const keys = useMemo(() => dimensions(rows), [rows]);
  const slices = useMemo(() => segments(rows, keys[key]), [rows, key, keys]);
  const sorted = useMemo(
    () =>
      [...slices].sort(
        (a, b) => (b[metric] ?? -Infinity) - (a[metric] ?? -Infinity),
      ),
    [slices, metric],
  );
  const max =
    slices.reduce((v, s) => Math.max(v, Math.abs(s[metric] ?? 0)), 0) || 1;
  const visible = sorted.slice(page * 15, page * 15 + 15);
  function rank(s: Segment) {
    const v = s[metric] ?? 0;
    return (
      <div className="rank" aria-hidden="true">
        <i
          style={{
            width: (Math.abs(v) / max) * 50 + "%",
            left: v >= 0 ? "50%" : undefined,
            right: v < 0 ? "50%" : undefined,
            background:
              metric === "n" || metric === "rate"
                ? "#86afff"
                : v < 0
                  ? "var(--pnl-loss)"
                  : "var(--pnl-profit)",
          }}
        />
      </div>
    );
  }
  return (
    <Panel
      title="Segment explorer"
      className="segment-explorer"
      tools={
        <div className="row-actions">
          <select
            aria-label="Group trades by"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setPage(0);
            }}
          >
            {Object.keys(keys).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label="Measure"
            value={metric}
            onChange={(e) => {
              setMetric(e.target.value as keyof typeof measures);
              setPage(0);
            }}
          >
            {Object.entries(measures).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {phone ? (
        <div className="segment-list trade-list" key={key + metric + page}>
          <div className="row">
            <small>{key}</small>
            <small>{measures[metric]}</small>
          </div>
          {visible.map((s) => (
            <details key={s.name}>
              <summary>
                <strong>{s.name}</strong>
                {rank(s)}
                <b
                  className={
                    metric === "n" || metric === "rate"
                      ? ""
                      : tone(s[metric] ?? 0)
                  }
                >
                  {metric === "n"
                    ? s.n
                    : metric === "rate" && s.rate !== null
                      ? pct(s.rate)
                      : fmt(s[metric])}
                </b>
                <IconChevron />
              </summary>
              <dl className="trade-fields">
                {segmentFields.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value(s)}</dd>
                  </div>
                ))}
              </dl>
              <button
                className="btn"
                onClick={() => inspect(key + " · " + s.name, s.items)}
              >
                View {s.n} {s.n === 1 ? "trade" : "trades"}
              </button>
            </details>
          ))}
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{key}</th>
                <th>{measures[metric]} rank</th>
                {segmentFields.map(([label]) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => (
                <tr key={s.name}>
                  <td>
                    <button
                      className="drill"
                      onClick={() => inspect(key + " · " + s.name, s.items)}
                    >
                      {s.name}
                    </button>
                  </td>
                  <td>{rank(s)}</td>
                  {segmentFields.map(([label, value]) => (
                    <td key={label}>{value(s)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {slices.length > 15 && (
        <div className="row">
          <button
            className="btn"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          {page + 1} / {Math.ceil(slices.length / 15)}
          <button
            className="btn"
            disabled={(page + 1) * 15 >= slices.length}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
      <details>
        <summary>
          {phone ? "About these measures" : "Reading the table"}
        </summary>
        <p>
          Select a group to see its trades. Position size uses quantity thirds.
          R measures P&L per unit of planned risk. A dash means the data or
          denominator is missing. The 95% t interval estimates mean P&L for
          groups of at least 30 trades. Welch’s test compares each group with at
          least 30 other trades. The q-value adjusts across groups using
          Benjamini–Hochberg. Related trades can make intervals too narrow.
        </p>
      </details>
    </Panel>
  );
}

const chapters = ["Performance", "Timing", "Breakdowns", "Risk"];

function AnalyticsIndex() {
  const phone = usePhoneLayout();
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!phone) return;
    const headings = chapters.map(
      (_, i) => document.getElementById("chapter-" + i)!,
    );
    let frame = 0;
    function update() {
      frame = 0;
      const edge = nav.current!.getBoundingClientRect().bottom + 24;
      let current = 0;
      headings.forEach((el, i) => {
        if (el.getBoundingClientRect().top <= edge) current = i;
      });
      setActive(current);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [phone]);
  return (
    <nav className="report-index" aria-label="Analytics sections" ref={nav}>
      {chapters.map((label, i) => (
        <button
          key={label}
          aria-current={phone && active === i ? "location" : undefined}
          onClick={() => {
            const el = document.getElementById("chapter-" + i);
            el?.focus({ preventScroll: true });
            el?.scrollIntoView({
              behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                ? "instant"
                : "smooth",
            });
          }}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

export function Analytics({ rows, inspect }: ReportProps) {
  const [capital, setCapital] = useState(""),
    [dd, setDD] = useState(false);
  const s = useMemo(() => performance(rows, +capital), [rows, capital]);
  const longest = useMemo(
    () =>
      [...s.runs]
        .sort((a, b) => b.end - b.start - (a.end - a.start))
        .slice(0, 6),
    [s],
  );
  const sizes = useMemo(() => bucketRuns(s.runs), [s]);
  const props = { rows, inspect };
  return (
    <>
      <AnalyticsIndex />
      <div
        id="chapter-0"
        tabIndex={-1}
        className="report-pair primary-chart report-surface"
      >
        <Panel
          title={dd ? "Drawdown" : "Cumulative P&L"}
          tools={
            <div className="switch">
              {["P&L", "Drawdown"].map((name, i) => (
                <button
                  key={name}
                  aria-pressed={dd === !!i}
                  onClick={() => setDD(!!i)}
                >
                  {!i && <span className="phone-copy">Cumulative </span>}
                  {name}
                </button>
              ))}
            </div>
          }
        >
          <div className="axis-pad">
            <Curve
              key={String(dd)}
              axis
              drawdown={dd}
              label={dd ? "Drawdown" : "Cumulative P&L"}
              values={dd ? s.underwater : s.curve}
              rows={rows}
            />
          </div>
          <div className="row chart-foot">
            <span>{day(rows[0])}</span>
            <span>{s.days.size} trading days</span>
            <span>{day(rows.at(-1)!)}</span>
          </div>
        </Panel>
        <Panel
          title="Trade statistics"
          tools={<small>{rows[0].currency}</small>}
        >
          <Figures
            items={[
              ["Profit factor", fmt(s.factor)],
              [
                "Expectancy",
                <span className={tone(s.average ?? 0)}>{fmt(s.average)}</span>,
              ],
              [
                "Average win",
                <span className="tone-profit">{fmt(s.averageWin)}</span>,
              ],
              [
                "Average loss",
                <span className="tone-loss">{fmt(s.averageLoss)}</span>,
              ],
              ["Win / loss size", fmt(s.payoff)],
              [
                "Best trade",
                <button
                  className={"drill " + tone(s.best!.pnl)}
                  onClick={() => inspect("Best trade", [s.best!])}
                >
                  {fmt(s.best!.pnl)}
                </button>,
              ],
              [
                "Worst trade",
                <button
                  className={"drill " + tone(s.worst!.pnl)}
                  onClick={() => inspect("Worst trade", [s.worst!])}
                >
                  {fmt(s.worst!.pnl)}
                </button>,
              ],
              [
                "Wins / losses / flat",
                [s.wins, s.losses, s.count - s.wins - s.losses].join(" / "),
              ],
            ]}
          />
        </Panel>
      </div>
      <Chapter id="chapter-1" number="01" title="When you trade" />
      <div className="report-surface">
        <div className="report-pair timing">
          <Calendar {...props} />
          <Hours {...props} />
        </div>
        <PeriodResults {...props} />
      </div>
      <Chapter id="chapter-2" number="02" title="What drove your results" />
      <div className="report-surface">
        <Segments {...props} />
        <Distribution {...props} />
        <Panel
          title="Streaks"
          tools={
            <small>
              Current run · {Math.abs(s.signed)}{" "}
              {s.signed > 0 ? "wins" : s.signed < 0 ? "losses" : "flat"}
            </small>
          }
        >
          <div className="report-pair">
            <div>
              <p>
                Longest winning run <strong>{s.maxWin}</strong> · Longest losing
                run <strong>{s.maxLoss}</strong>
              </p>
              <div
                className="run-list"
                tabIndex={0}
                role="region"
                aria-label="Winning and losing runs"
              >
                {sizes.map(([n, [w, l]]) => (
                  <div key={n}>
                    <span>{n} in a row</span>
                    <b className="tone-profit">{w} winning</b>
                    <b className="tone-loss">{l} losing</b>
                  </div>
                ))}
              </div>
            </div>
            <div className="table-wrap">
              <table className="longest-runs">
                <thead>
                  <tr>
                    <th>Longest runs</th>
                    <th>Closes</th>
                    <th>P&L</th>
                  </tr>
                </thead>
                <tbody>
                  {longest.map((r) => {
                    const text = day(rows[r.start]) + " – " + day(rows[r.end]);
                    return (
                      <tr key={r.start}>
                        <td>
                          <button
                            className="drill"
                            onClick={() =>
                              inspect(text, rows.slice(r.start, r.end + 1))
                            }
                          >
                            {text}
                          </button>
                        </td>
                        <td>{r.end - r.start + 1}</td>
                        <td className={tone(r.total)}>{fmt(r.total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {!s.runs.length && <p>No winning or losing closes.</p>}
        </Panel>
      </div>
      <Chapter id="chapter-3" number="03" title="Risk and resilience" />
      <div className="report-surface">
        <Panel
          title="Risk and recovery"
          tools={
            <label className="capital">
              Starting equity{" "}
              <input
                type="number"
                min="0"
                step="any"
                placeholder={rows[0].currency}
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
              />
            </label>
          }
        >
          <Figures
            items={[
              ["Peak to trough", s.duration + " trades"],
              [
                "Recovery",
                s.recovery === null ? "Unrecovered" : s.recovery + " trades",
              ],
              [
                "Current drawdown",
                <span className={tone(s.underwater.at(-1) ?? 0)}>
                  {fmt(s.underwater.at(-1))}
                </span>,
              ],
              ["Average R", s.r.n ? fmt(s.r.mean) : "—"],
              [
                "SQN",
                s.r.sd ? fmt((Math.sqrt(s.r.n) * s.r.mean) / s.r.sd) : "—",
              ],
              [
                "Recorded fees",
                s.fees.length ? fmt(s.fees.reduce((x, y) => x + y, 0)) : "—",
              ],
              ["Drawdown %", s.depth !== null ? pct(s.depth) : "—"],
              ["Sharpe", fmt(s.sharpe)],
              ["Sortino", fmt(s.sortino)],
              ["Calmar", fmt(s.calmar)],
            ]}
          />
          <p>
            {s.r.n} trades with R multiples. {s.fees.length} with fees. Enter
            positive starting equity for return ratios. These use daily closes,
            252 trading days per year and a zero risk-free rate. Short histories
            can distort annualized results.
          </p>
        </Panel>
        <MonteCarlo rows={rows} />
      </div>
      <button
        className="text-link back-up"
        onClick={() => window.scrollTo(0, 0)}
      >
        Back to performance ↑
      </button>
    </>
  );
}
function bucketRuns(runs: ReturnType<typeof performance>["runs"]) {
  const map = new Map<number, number[]>();
  for (const r of runs) {
    const n = r.end - r.start + 1;
    const counts = map.get(n) ?? [0, 0];
    counts[r.sign > 0 ? 0 : 1]++;
    map.set(n, counts);
  }
  return [...map].sort((a, b) => a[0] - b[0]);
}

function PeriodResults({ rows, inspect }: ReportProps) {
  const extremes = useMemo(() => {
    const names: Record<string, (t: Trade) => string> = {
      Day: day,
      "Week starting": (t) => {
        const d = new Date(t.date);
        d.setUTCDate(d.getUTCDate() - weekday(t.date));
        return d.toISOString().slice(0, 10);
      },
      Month: (t) => t.date.slice(0, 7),
    };
    return Object.entries(names).map(([label, key]) => {
      const list = Array.from(bucket(rows, key), ([name, items]) => ({
        name,
        items,
        total: summary(items).total,
      })).sort((a, b) => b.total - a.total);
      return { label, count: list.length, best: list[0], worst: list.at(-1)! };
    });
  }, [rows]);
  return (
    <Panel
      title="Best and worst periods"
      tools={<small>UTC close dates · Monday start</small>}
    >
      <Comparison
        labels={["Period", "Active periods", "Best", "P&L", "Worst", "P&L"]}
        countLabel="active periods"
        rows={extremes.map(({ label, count, best, worst }) => ({
          name: label,
          cells: [
            label,
            count,
            ...[best, worst].flatMap((v) => [
              <button
                className="drill"
                onClick={() => inspect(label + " · " + v.name, v.items)}
              >
                {v.name}
              </button>,
              <span className={tone(v.total)}>{fmt(v.total)}</span>,
            ]),
          ],
        }))}
      />
    </Panel>
  );
}
