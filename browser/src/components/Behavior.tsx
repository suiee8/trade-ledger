import { useMemo, useState } from "react";
import { behavior } from "../replay";
import { bucket } from "../performance";
import { summary } from "../analysis";
import {
  Panel,
  Breakdown,
  Figures,
  fmt,
  pct,
  type ReportProps,
} from "./ReportUI";
export function Behavior({ rows, inspect }: ReportProps) {
  const b = useMemo(() => behavior(rows), [rows]);
  const [offset, setOffset] = useState(0);
  const days = b.timeline.slice(
    Math.max(0, b.timeline.length - offset - 42),
    b.timeline.length - offset,
  );
  const plans = b.plans;
  return (
    <>
      <div className="report-pair">
        <Panel
          title="Discipline score"
          tools={
            <strong className="score">
              {b.score === null
                ? "Unavailable"
                : Math.round(b.score) + " / 100"}
            </strong>
          }
        >
          <Figures
            items={b.components.map(([k, w, v]) => [
              k + " · " + w + "%",
              v === null ? "—" : pct(v),
            ])}
          />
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
      </div>
      {b.timed > 0 && (
        <Panel
          title="Daily behavior"
          tools={
            <div className="row-actions">
              <button
                className="btn"
                disabled={offset + 42 >= b.timeline.length}
                onClick={() => setOffset(offset + 42)}
              >
                Earlier
              </button>
              <button
                className="btn"
                disabled={!offset}
                onClick={() => setOffset(offset - 42)}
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
      <div className="report-pair">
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
      </div>
      {rows.some((t) => t.emotion) && (
        <Panel title="Recorded emotion">
          <Breakdown
            groups={bucket(rows, (t) => t.emotion ?? "Unknown")}
            inspect={inspect}
          />
        </Panel>
      )}
    </>
  );
}
