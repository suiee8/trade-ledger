import type { ReactNode } from "react";
import { summary, type Trade } from "../analysis";
const format = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const fmt = (v: number | null | undefined) =>
  v != null && Number.isFinite(v) ? format.format(v) : "N/A";
export const pct = (v: number, n = 1) =>
  n ? ((100 * v) / n).toFixed(1) + "%" : "N/A";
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
export function Breakdown({
  groups,
  inspect,
}: {
  groups: Map<string, Trade[]>;
  inspect: Inspect;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {["Group", "Trades", "Win rate", "Per trade", "P&L"].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from(groups, ([name, items]) => {
            const s = summary(items);
            return (
              <tr key={name}>
                <td>
                  <button
                    className="drill"
                    disabled={!s.count}
                    onClick={() => inspect(name, items)}
                  >
                    {name}
                  </button>
                </td>
                <td>{s.count}</td>
                <td>{pct(s.wins, s.decided)}</td>
                <td className={tone(s.total)}>{fmt(s.total / s.count)}</td>
                <td className={tone(s.total)}>
                  {s.count ? fmt(s.total) : "N/A"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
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
