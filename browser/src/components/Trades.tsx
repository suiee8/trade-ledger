import { useMemo, useRef, useState } from "react";
import type { Trade } from "../analysis";
import { holding } from "../performance";
import { Panel, fmt, tone } from "./ReportUI";
import { planLabel } from "./Introduction";
import { IconChevron } from "./icons";
import { usePhoneLayout } from "./usePhoneLayout";

const price = (v?: number) =>
  v === undefined
    ? "—"
    : v.toLocaleString("en-US", { maximumFractionDigits: 12 });
const date = (s?: string) => s?.slice(0, 19).replace("T", " ") ?? "—";

type Field = [string, string | number | undefined];
function fields(t: Trade): Field[] {
  const extra: Field[] = t.fills
    ? [
        ["Fills", t.fills],
        ["Liquidations", t.liquidations],
      ]
    : [
        ["Setup", t.setup],
        ["Fees", fmt(t.fees)],
        ["Risk", fmt(t.risk)],
        ["R", fmt(t.r)],
        ["Plan", planLabel(t.plan) || "—"],
        ["Session", t.session],
        ["Emotion", t.emotion],
        ["Account", t.account],
      ];
  return [
    ["Quantity", price(t.qty)],
    ["Entry", price(t.openPrice)],
    ["Exit", price(t.closePrice)],
    ["Held (min)", fmt(holding(t))],
    ["Opened · UTC", date(t.entry)],
    ...extra,
  ];
}

export function Trades({ rows }: { rows: Trade[] }) {
  const phone = usePhoneLayout();
  const [first, setFirst] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const size = phone ? 10 : 25;
  const page = Math.floor(first / size);
  const start = page * size;
  function turnPage(next: number) {
    setFirst(next * size);
    if (phone) {
      strip.current?.focus({ preventScroll: true });
      strip.current?.scrollIntoView({ block: "start" });
    }
  }
  const [order, setOrder] = useState("Latest");
  const sorted = useMemo(() => {
    const items = [...rows];
    if (order === "Latest") return items.reverse();
    if (order === "Lowest P&L") return items.sort((a, b) => a.pnl - b.pnl);
    if (order === "Highest P&L") return items.sort((a, b) => b.pnl - a.pnl);
    return items;
  }, [rows, order]);
  const visible = sorted.slice(start, start + size);
  const maxResult = Math.max(...visible.map((t) => Math.abs(t.pnl))) || 1;
  const fills = !!rows[0]?.fills;
  const result = fills ? "Est. gross P&L" : "Net P&L";
  const closed = (t: Trade) =>
    t.dateOnly ? t.date.slice(0, 10) : date(t.date);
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
            setFirst(0);
          }}
        >
          {["Latest", "Earliest", "Highest P&L", "Lowest P&L"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      }
    >
      <div
        ref={strip}
        tabIndex={-1}
        role="group"
        className="trade-strip"
        aria-label="P&L for visible trades"
      >
        {visible.map((t, i) => (
          <button
            key={i}
            className={tone(t.pnl)}
            title={t.symbol + " · " + fmt(t.pnl)}
            aria-label={
              "Go to trade " +
              (start + i + 1) +
              ", " +
              t.symbol +
              ", " +
              fmt(t.pnl)
            }
            onClick={() => {
              const row = document.getElementById("close-" + i);
              const details = row?.closest("details");
              if (details) details.open = true;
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
        <small>Trade {start + 1}</small>
        <small>
          {phone ? "Tap a bar for details" : "Select a bar to find its trade"}
        </small>
        <small>{start + visible.length}</small>
      </div>
      {phone ? (
        <div className="trade-list" key={order + start}>
          <div className="row">
            <small>Closed · UTC</small>
            <small>
              {result} · {rows[0].currency}
            </small>
          </div>
          {visible.map((t, i) => (
            <details key={i}>
              <summary id={"close-" + i}>
                <span>
                  <strong>{t.symbol}</strong>
                  <small>{t.side}</small>
                </span>
                <time dateTime={t.date}>{closed(t)}</time>
                <strong className={"trade-result " + tone(t.pnl)}>
                  {fmt(t.pnl)}
                </strong>
                <IconChevron />
              </summary>
              <dl className="trade-fields">
                {fields(t).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value ?? "—"}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </div>
      ) : (
        <div className="table-wrap" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {[
                  "Closed · UTC",
                  "Market",
                  "Direction",
                  result,
                  ...fields(rows[0]).map(([name]) => name),
                ].map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((t, i) => (
                <tr key={i} tabIndex={-1} id={"close-" + i}>
                  {[
                    closed(t),
                    t.symbol,
                    t.side,
                    fmt(t.pnl),
                    ...fields(t).map(([, value]) => value),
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
      )}
      <div className="row">
        <button
          className="btn"
          disabled={!page}
          onClick={() => turnPage(page - 1)}
        >
          Previous
        </button>
        <span aria-live="polite">
          {page + 1} / {Math.ceil(rows.length / size)}
        </span>
        <button
          className="btn"
          disabled={start + size >= rows.length}
          onClick={() => turnPage(page + 1)}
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
