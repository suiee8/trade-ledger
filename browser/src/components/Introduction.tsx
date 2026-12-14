import { PhoneWave } from "./PhoneWave";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { csv, parse, summary, group, type Trade } from "../analysis";
import type { Route } from "../routes";
import {
  IconArrow,
  IconAnalytics,
  IconBehavior,
  IconSimulator,
  IconTrades,
} from "./icons";
import { tone } from "./ReportUI";
import { Curve } from "./Curve";

export const chapters = [
  {
    route: "analytics",
    title: "Analytics",
    icon: IconAnalytics,
    heading: "Where did your returns come from?",
    copy: "Follow your P&L from the first close to the last. Select a day to see the trades behind it, or compare returns by market, setup and holding time.",
  },
  {
    route: "behavior",
    title: "Behavior",
    icon: IconBehavior,
    heading: "Did you stick to your plan?",
    copy: "Compare trades on and off plan. Review entries after a loss, changes in position size and days with more than ten trades.",
  },
  {
    route: "simulator",
    title: "Simulator",
    icon: IconSimulator,
    heading: "What if you only took longs?",
    copy: "Replay the journal with a daily loss cap or a limit on entries. Compare the result with the original trades.",
  },
  {
    route: "trades",
    title: "Trades",
    icon: IconTrades,
    heading: "A closer look at each trade.",
    copy: "Check entry and exit prices, fees, time held and planned risk. For futures, review the fills and liquidations behind each position.",
  },
] as const;
const format = (v: number) =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function Snapshot({
  rows,
  chapter,
}: {
  rows: Trade[];
  chapter: (typeof chapters)[number]["route"];
}) {
  const [side, setSide] = useState("Long");
  const selected = useMemo(
    () =>
      chapter === "simulator" ? rows.filter((r) => r.side === side) : rows,
    [chapter, rows, side],
  );
  const stats = useMemo(() => summary(selected), [selected]);
  const plan = rows.some((t) => t.plan);
  const breakdown = useMemo(
    () =>
      chapter === "behavior"
        ? group(rows, plan ? "plan" : "side").slice(0, 5)
        : [],
    [chapter, rows, plan],
  );
  const label = rows[0].fills ? "Est. gross P&L" : "Net P&L";
  if (chapter === "trades")
    return (
      <div className="mini-trades">
        <strong>Latest closes · UTC</strong>
        {rows
          .slice(-5)
          .reverse()
          .map((r, i) => (
            <div key={i}>
              <span>{r.date.slice(0, 10)}</span>
              <b>{r.symbol}</b>
              <span>{r.side}</span>
              <span className={tone(r.pnl)}>{format(r.pnl)}</span>
            </div>
          ))}
      </div>
    );
  if (chapter === "behavior")
    return (
      <div className="mini-bars">
        <strong>Win rate by {plan ? "plan adherence" : "direction"}</strong>
        {breakdown.map((g) => (
          <div key={g.name}>
            <div className="row">
              <span>
                {plan ? planLabel(g.name) : g.name} · {g.count} trades
              </span>
              <b>
                {g.decided
                  ? ((g.wins / g.decided) * 100).toFixed(1) + "%"
                  : "—"}
              </b>
            </div>
            <meter
              min={0}
              max={g.decided || 1}
              value={g.wins}
              aria-label={g.name}
            />
          </div>
        ))}
      </div>
    );
  return (
    <>
      {chapter === "simulator" && (
        <div className="row-actions">
          {["Long", "Short"].map((s) => (
            <button
              key={s}
              aria-pressed={side === s}
              onClick={() => setSide(s)}
              className="btn"
            >
              {s} only
            </button>
          ))}
        </div>
      )}
      <div className="tour-stats">
        {[
          [
            label + " · " + rows[0].currency,
            (stats.total > 0 ? "+" : "") + format(stats.total),
          ],
          [
            "Win rate",
            stats.decided
              ? ((100 * stats.wins) / stats.decided).toFixed(1) + "%"
              : "—",
          ],
          ["Max drawdown", format(stats.dd)],
        ].map(([label, n], i) => (
          <div key={label}>
            <small>{label}</small>
            <strong
              className={
                i === 0 ? tone(stats.total) : i === 2 ? tone(-stats.dd) : ""
              }
            >
              {n}
            </strong>
          </div>
        ))}
      </div>
      <Curve rows={selected} values={stats.curve} />
      {selected.length > 0 && (
        <small className="row">
          <span>{selected[0].date.slice(0, 10)}</span>
          <span>{selected.length.toLocaleString("en-US")} trades</span>
          <span>{selected.at(-1)!.date.slice(0, 10)}</span>
        </small>
      )}
    </>
  );
}
export function planLabel(value: string) {
  if (["yes", "true", "1"].includes(value)) return "Followed";
  if (["no", "false", "0"].includes(value)) return "Off plan";
  return value;
}
export function Introduction({
  rows,
  actions,
  open,
  busy,
}: {
  rows?: Trade[];
  actions: ReactNode;
  open: (route: Route | "coach") => void;
  busy: boolean;
}) {
  const [section, setSection] = useState<(typeof chapters)[number]>(
    chapters[0],
  );
  const [sample, setSample] = useState<Trade[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (rows) return;
    const controller = new AbortController();
    fetch("/examples/sample.csv", { signal: controller.signal })
      .then((res) => res.text())
      .then((text) =>
        setSample(
          parse(csv(text)).sort((a, b) => a.date.localeCompare(b.date)),
        ),
      )
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [rows]);
  const trades = rows ?? sample;
  return (
    <div className="journal-home">
      <header className="intro">
        <p className="overline">Private trading journal</p>
        <h1>
          Your trades,
          <br />
          <em>in perspective.</em>
        </h1>
        <PhoneWave />
        <p className="intro-copy">
          See which trades shaped your returns. Trade Ledger brings performance,
          risk and trading habits together in one private journal.
        </p>
        <div className="row-actions">{actions}</div>
        <p className="privacy-line">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            stroke="currentColor"
            fill="none"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <rect x="5" y="10" width="14" height="11" rx="3" />
            <path d="M8 10V7a4 4 0 018 0v3M12 14v3" />
          </svg>
          Files stay in your browser. Refreshing clears your journal.
        </p>
      </header>
      <section className="tour" aria-labelledby="tour-title">
        <div className="tour-head">
          <h2 id="tour-title">Explore the journal</h2>
          <div className="tour-tabs">
            {chapters.map((item) => (
              <button
                key={item.route}
                aria-pressed={item.route === section.route}
                onClick={() => setSection(item)}
              >
                <item.icon />
                {item.title}
              </button>
            ))}
          </div>
        </div>
        <div className="tour-body">
          <div className="tour-copy">
            <p className="overline">
              {rows ? "Your journal" : "Sample data · 1,000 trades"}
            </p>
            <h3>{section.heading}</h3>
            <p>{section.copy}</p>
            <button
              className="text-link"
              disabled={busy}
              onClick={() => open(section.route)}
            >
              {rows ? "Open" : "Try"} {section.title}
              <IconArrow />
            </button>
          </div>
          <div className="tour-demo">
            {trades ? (
              <Snapshot rows={trades} chapter={section.route} />
            ) : (
              <p role="status">
                {failed
                  ? "Sample unavailable. Import your file to explore the journal."
                  : "Loading sample…"}
              </p>
            )}
          </div>
        </div>
      </section>
      <section className="walkthrough">
        <div>
          <p className="overline">Getting started</p>
          <h2>From export to review</h2>
          <p>
            Start with a file from your broker, or use the template to build a
            journal from scratch.
          </p>
          <a className="text-link" href="/template.csv" download>
            Download template <span aria-hidden="true">↓</span>
          </a>
        </div>
        <ol>
          {[
            [
              "Import your history",
              "Choose CSV or XLSX files in one currency. Select multiple files together if your history is split across exports.",
            ],
            [
              "Review trades with Coach",
              "Open Coach to inspect losses, strengths and streaks. Ask how your drawdown would change without short trades, then check the supporting results.",
            ],
            [
              "Export reports",
              "Download your Coach review and seven-day plan, or export your filtered report with the underlying trades. Keep the original files to reopen your journal.",
            ],
          ].map(([title, copy], i) => (
            <li key={title}>
              <b>0{i + 1}</b>
              <div>
                <h3>{title}</h3>
                <p>{copy}</p>
                {i === 1 && (
                  <button
                    className="text-link"
                    disabled={busy}
                    onClick={() => open("coach")}
                  >
                    {rows ? "Open Coach" : "Try Coach with sample trades"}{" "}
                    <IconArrow />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="guide home-help">
        <header>
          <p className="overline">Common questions</p>
          <h2>
            Before you <em>import.</em>
          </h2>
        </header>
        <div>
          <details>
            <summary>Which broker export should I choose?</summary>
            <p>
              Choose closed trades or realized P&L. Each row needs a symbol, a
              closing date such as 2026-04-30, and the result after costs. For
              simple stocks, you can supply entry and exit prices, side and
              quantity instead. Add a setup and whether you followed your plan
              for a more detailed review.
            </p>
            <button className="text-link" onClick={() => open("import")}>
              View import guide <IconArrow />
            </button>
          </details>
          <details>
            <summary>
              My broker uses different column names. Can I still import?
            </summary>
            <p>
              Open Import and check “Review CSV columns before import”. Match
              each heading using the first trade as a guide. For example, assign
              Product to Symbol, Closed at to Exit time and Realized result to
              Net P&amp;L. Ignore unrelated columns. Put headers on the first
              line and remove any totals at the bottom.
            </p>
          </details>
          <details>
            <summary>Why does my total differ from my statement?</summary>
            <p>
              Compare the same closing dates in UTC and use one currency per
              batch. A net result already includes costs. A gross profit of 100
              with fees of 4 becomes 96. If the file already shows 96, map it to
              Net P&amp;L to avoid deducting fees twice.
            </p>
          </details>
          <details>
            <summary>Can I combine monthly exports?</summary>
            <p>
              Select non-overlapping files together, up to 20 MB total. Repeated
              closed trades count twice. A successful import replaces your
              current journal, so include every month you want to compare. A
              failed import leaves your existing report intact.
            </p>
          </details>
          <details>
            <summary>How are perpetual futures handled?</summary>
            <p>
              Use confirmed executions for one account with complete opening and
              closing fills. Each position starts and ends flat. Gross estimates
              assume linear contracts with a multiplier of one and a common
              quote currency. They exclude fees and funding.
            </p>
          </details>
          <details>
            <summary>How does Coach find patterns?</summary>
            <p>
              Coach compares groups of at least 30 trades against at least 30
              other trades, adjusts for multiple comparisons and shows examples
              behind its findings. Smaller journals still get a risk review.
              These historical comparisons cannot predict future returns.
            </p>
          </details>
          <details>
            <summary>Where is my data stored?</summary>
            <p>
              Files and trade rows stay in this tab. Coach runs locally unless
              you choose Send summary. That action sends performance totals and
              your API key through our server to your selected provider. Signing
              in doesn’t sync your journal. Closing or refreshing clears it, so
              download any results you want to keep first.
            </p>
          </details>
        </div>
      </section>
      <PhoneWave footer />
    </div>
  );
}
