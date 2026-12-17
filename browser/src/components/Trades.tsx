import { useMemo, useState } from "react";
import type { Trade } from "../analysis";
import { holding } from "../performance";
import { Panel, fmt, tone } from "./ReportUI";
import { planLabel } from "./Introduction";

const price = (v?: number) =>
  v === undefined
    ? "N/A"
    : v.toLocaleString("en-US", { maximumFractionDigits: 12 });
const date = (s?: string) => s?.slice(0, 19).replace("T", " ") ?? "N/A";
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
  const visible = sorted.slice(page * 25, page * 25 + 25);
  const maxResult = Math.max(...visible.map((t) => Math.abs(t.pnl))) || 1;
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
      className="ledger-sheet"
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
      <div className="trade-strip" aria-label="P&L for visible trades">
        {visible.map((t, i) => (
          <button
            key={i}
            className={tone(t.pnl)}
            title={t.symbol + " · " + fmt(t.pnl)}
            aria-label={
              "Go to trade " +
              (page * 25 + i + 1) +
              ", " +
              t.symbol +
              ", " +
              fmt(t.pnl)
            }
            onClick={() => {
              const row = document.getElementById("close-" + i);
              row?.focus({ preventScroll: true });
              row?.scrollIntoView({ block: "center" });
            }}
          >
            <i
              style={{
                height: Math.max(3, (Math.abs(t.pnl) * 49) / maxResult) + "%",
              }}
            />
          </button>
        ))}
      </div>
      <div className="row strip-label">
        <small>Trade {page * 25 + 1}</small>
        <small>Select a bar to find its trade</small>
        <small>{page * 25 + visible.length}</small>
      </div>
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
            {visible.map((t, i) => (
              <tr key={i} tabIndex={-1} id={"close-" + i}>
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
                        planLabel(t.plan) || "N/A",
                        t.session,
                        t.emotion,
                        t.account,
                      ]),
                ].map((v, j) => (
                  <td key={j} className={j === 3 ? tone(t.pnl) : ""}>
                    {v ?? "N/A"}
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
