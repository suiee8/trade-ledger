import { useMemo, useState } from "react";
import type { Trade } from "../analysis";
import { holding } from "../performance";
import { Panel, fmt, tone } from "./ReportUI";
import { planLabel } from "./Introduction";

const price = (v?: number) =>
  v === undefined
    ? "—"
    : v.toLocaleString("en-US", { maximumFractionDigits: 12 });
const date = (s?: string) => s?.slice(0, 19).replace("T", " ") ?? "—";
export function Trades({ rows }: { rows: Trade[] }) {
  const [page, setPage] = useState(0);
  const [order, setOrder] = useState("Latest");
  const sorted = useMemo(() => {
    const items = [...rows];
    if (order === "Latest") return items.reverse();
    if (order === "Lowest P&L") return items.sort((a, b) => a.pnl - b.pnl);
    if (order === "Highest P&L") return items.sort((a, b) => b.pnl - a.pnl);
    return items;
  }, [rows, order]);
  const fills = !!rows[0]?.fills;
  const cols = [
    "Closed · UTC",
    "Market",
    "Direction",
    fills ? "Est. gross P&L" : "Net P&L",
    "Quantity",
    "Entry",
    "Exit",
    "Held (min)",
    "Opened · UTC",
    ...(fills
      ? ["Fills", "Liquidations"]
      : [
          "Setup",
          "Fees",
          "Risk",
          "R",
          "Plan",
          "Session",
          "Emotion",
          "Account",
        ]),
  ];
  return (
    <Panel
      title="Trade ledger"
      tools={
        <select
          aria-label="Sort trades"
          value={order}
          onChange={(e) => {
            setOrder(e.target.value);
            setPage(0);
          }}
        >
          {["Latest", "Earliest", "Highest P&L", "Lowest P&L"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      }
    >
      <div className="table-wrap" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(page * 25, page * 25 + 25).map((t, i) => (
              <tr key={i}>
                {[
                  t.dateOnly ? t.date.slice(0, 10) : date(t.date),
                  t.symbol,
                  t.side,
                  fmt(t.pnl),
                  price(t.qty),
                  price(t.openPrice),
                  price(t.closePrice),
                  fmt(holding(t)),
                  date(t.entry),
                  ...(fills
                    ? [t.fills, t.liquidations]
                    : [
                        t.setup,
                        fmt(t.fees),
                        fmt(t.risk),
                        fmt(t.r),
                        planLabel(t.plan) || "—",
                        t.session,
                        t.emotion,
                        t.account,
                      ]),
                ].map((v, j) => (
                  <td key={j} className={j === 3 ? tone(t.pnl) : ""}>
                    {v ?? "—"}
                  </td>
                ))}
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
        {page + 1} / {Math.ceil(rows.length / 25)}
        <button
          className="btn"
          disabled={(page + 1) * 25 >= rows.length}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
      {fills && (
        <p>
          Entry and exit prices are weighted by fill quantity. Quantity is the
          sum of opening fills.
        </p>
      )}
    </Panel>
  );
}
