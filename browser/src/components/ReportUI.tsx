import type { ReactNode } from "react";
import { summary, type Trade } from "../analysis";
import { usePhoneLayout } from "./usePhoneLayout";
const format = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const fmt = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) ? format.format(v) : "—";
export const pct = (v: number, n = 1) =>
  n ? ((100 * v) / n).toFixed(1) + "%" : "—";
export const tone = (v: number) =>
  v < 0 ? "tone-loss" : v > 0 ? "tone-profit" : "";
export type Inspect = (label: string, rows: Trade[]) => void;
export type ReportProps = { rows: Trade[]; inspect: Inspect };
export function Figures({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="figures">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Panel({
  title,
  tools,
  children,
  className = "",
}: {
  title: string;
  tools?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel sheet " + className}>
      <div className="row sheet-title">
        <h2 className="panel-title">{title}</h2>
        {tools}
      </div>
      {children}
    </section>
  );
}
// Keep labels alongside their values on small screens, including when a
// measure wraps. The desktop version retains its row and column headers.
export function Comparison({
  labels,
  rows,
  countLabel,
}: {
  labels: string[];
  rows: { name: string; cells: ReactNode[] }[];
  countLabel?: string;
}) {
  const phone = usePhoneLayout();
  if (phone) {
    const start = countLabel ? 2 : 1;
    return (
      <div className="comparison-list">
        {rows.map(({ name, cells }) => (
          <div key={name}>
            <header className="row">
              {cells[0]}
              {countLabel && (
                <small>
                  {cells[1]} {countLabel}
                </small>
              )}
            </header>
            <dl>
              {cells.slice(start).map((cell, i) => (
                <div key={i}>
                  <dt>{labels[start + i]}</dt>
                  <dd>{cell}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {labels.map((label, i) => (
              <th key={i}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, cells }) => (
            <tr key={name}>
              {cells.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Breakdown({
  groups,
  inspect,
}: {
  groups: Map<string, Trade[]>;
  inspect: Inspect;
}) {
  return (
    <Comparison
      labels={["Group", "Trades", "Win rate", "Per trade", "P&L"]}
      countLabel="trades"
      rows={Array.from(groups, ([name, items]) => {
        const s = summary(items);
        return {
          name,
          cells: [
            <button
              className="drill"
              disabled={!s.count}
              onClick={() => inspect(name, items)}
            >
              {name}
            </button>,
            s.count,
            pct(s.wins, s.decided),
            <span className={tone(s.total)}>{fmt(s.total / s.count)}</span>,
            <span className={tone(s.total)}>
              {s.count ? fmt(s.total) : "—"}
            </span>,
          ],
        };
      })}
    />
  );
}

export function Chapter({
  id,
  number,
  title,
}: {
  id: string;
  number: string;
  title: string;
}) {
  return (
    <header className="chapter" id={id} tabIndex={-1}>
      <span>{number}</span>
      <h2>{title}</h2>
    </header>
  );
}
