import { useMemo, useState } from "react";
import { behavior } from "../replay";
import { bucket } from "../performance";
import { summary } from "../analysis";
import { usePhoneLayout } from "./usePhoneLayout";
import {
  Panel,
  Chapter,
  Breakdown,
  fmt,
  pct,
  type ReportProps,
} from "./ReportUI";
export function Behavior({ rows, inspect }: ReportProps) {
  const b = useMemo(() => behavior(rows), [rows]);
  const phone = usePhoneLayout();
  const windowSize = phone ? 7 : 42;
  const [offset, setOffset] = useState(0);
  const start = Math.floor(offset / windowSize) * windowSize;
  const days = b.timeline.slice(
    Math.max(0, b.timeline.length - start - windowSize),
    b.timeline.length - start,
  );
  const plans = b.plans;
  return (
    <>
      <div className="report-surface">
        <Panel title="Discipline score" className="discipline">
          <div className="discipline-body">
            <div className="dial">
              <svg viewBox="0 0 160 160" aria-hidden="true">
                <circle
                  cx="80"
                  cy="80"
                  r="68"
                  fill="none"
                  stroke="#ffffff12"
                  strokeWidth="12"
                />
                {b.score !== null && b.score > 0 && (
                  <circle
                    cx="80"
                    cy="80"
                    r="68"
                    pathLength="100"
                    strokeDasharray={b.score + " 100"}
                    fill="none"
                    stroke="#8caeff"
                    strokeLinecap="round"
                    strokeWidth="12"
                    transform="rotate(-90 80 80)"
                  />
                )}
              </svg>
              <div>
                <strong>{b.score === null ? "—" : Math.round(b.score)}</strong>
                <small>out of 100</small>
              </div>
            </div>
            <div className="score-lines">
              {b.components.map(([k, w, v]) => (
                <div key={k}>
                  <span>
                    {k} <small>· {w}%</small>
                  </span>
                  <div className="score-track">
                    <i style={{ width: pct(v ?? 0) }} />
                  </div>
                  <strong>{v === null ? "—" : pct(v)}</strong>
                </div>
              ))}
            </div>
          </div>
          <details>
            <summary>How the score works</summary>
            <p>
              Weights appear beside each measure. Missing measures are excluded
              and the remaining weights are rescaled. Risk consistency is one
              minus the standard deviation of planned risk divided by its mean,
              floored at zero. Post-loss control and the daily limit measure the
              share of unflagged entries and days. Stop usage counts positive
              stop prices among recorded values.
            </p>
          </details>
        </Panel>
      </div>
      <Chapter id="entry-patterns" number="01" title="After a loss" />
      <div className="report-surface">
        <Panel title="Performance after a loss">
          {b.timed ? (
            <>
              <Breakdown
                inspect={inspect}
                groups={
                  new Map([
                    ["After a win", b.afterWin],
                    ["After a loss", b.afterLoss],
                    ["Unflagged after loss", b.calm],
                    ["Revenge rule", b.flagged],
                    ["Tilt rule", b.tilt],
                  ])
                }
              />
              <p>
                Each entry uses the last trade already closed. Revenge and tilt
                flags can overlap. Select a group to inspect its trades.
              </p>
            </>
          ) : (
            <p>
              Include entry_time and exit_time with timestamps to separate
              re-entries from overlapping positions.
            </p>
          )}
        </Panel>
        {b.timed > 0 && (
          <Panel
            title="Daily behavior"
            tools={
              <div className="row-actions">
                <button
                  className="btn"
                  disabled={start + windowSize >= b.timeline.length}
                  onClick={() => setOffset(start + windowSize)}
                >
                  Earlier
                </button>
                <button
                  className="btn"
                  disabled={!start}
                  onClick={() => setOffset(start - windowSize)}
                >
                  Later
                </button>
              </div>
            }
          >
            <p>
              {b.timed} of {rows.length} trades have entry times. Showing{" "}
              {days[0]?.date} to {days.at(-1)?.date} by UTC entry date.
            </p>
            {(
              [
                [
                  "flagged",
                  "Revenge",
                  b.flagged.length +
                    " entries within 10 minutes of a loss or at least 50% larger in quantity.",
                ],
                [
                  "tilt",
                  "Tilt",
                  b.tilt.length +
                    " entries after three or more consecutive losses on the same day.",
                ],
                [
                  "items",
                  "Overtrading",
                  b.busy.length + " days with more than 10 entries.",
                ],
              ] as const
            ).map(([k, label, desc]) => {
              const max = Math.max(1, ...days.map((d) => d[k].length));
              return (
                <div className="timeline" key={k}>
                  <div>
                    <strong>{label}</strong>
                    <small>{desc}</small>
                  </div>
                  <div className="day-bars">
                    {days.map((d) => {
                      const list = d[k],
                        text =
                          d.date +
                          " · " +
                          label +
                          " · " +
                          list.length +
                          " trades · " +
                          fmt(summary(list).total);
                      return (
                        <button
                          key={d.date}
                          title={text}
                          aria-label={text}
                          disabled={!list.length}
                          onClick={() => inspect(text, list)}
                        >
                          <i
                            style={{
                              height:
                                Math.max(3, (100 * list.length) / max) + "%",
                              background: !list.length
                                ? "#354057"
                                : k === "items" && list.length <= 10
                                  ? "#749be7"
                                  : "#ee907a",
                            }}
                          />
                          {phone && (
                            <small>{d.date.slice(5).replace("-", "/")}</small>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <p>
              These flags describe timing and quantity. They cannot establish
              intent. Quantities may use different units across markets.
            </p>
          </Panel>
        )}
      </div>
      <Chapter id="journal-tags" number="02" title="Your trading habits" />
      <div className="report-surface">
        <Panel title="Plan followed">
          {rows.some((t) => t.plan) ? (
            <Breakdown groups={plans} inspect={inspect} />
          ) : (
            <p>Add plan_followed with yes or no to compare adherence.</p>
          )}
        </Panel>
        <Panel title="Direction">
          <Breakdown groups={bucket(rows, (t) => t.side)} inspect={inspect} />
        </Panel>
        {rows.some((t) => t.emotion) && (
          <Panel title="Recorded emotion">
            <Breakdown
              groups={bucket(rows, (t) => t.emotion ?? "Unknown")}
              inspect={inspect}
            />
          </Panel>
        )}
      </div>
    </>
  );
}
