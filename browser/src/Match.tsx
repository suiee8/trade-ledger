import { useState } from "react";
export type Mapping = {
  file: number;
  headers: string[];
  example: string[];
  maps: string[][];
  files: File[];
};
const fields =
  "symbol exit_time net_pnl currency side entry_time qty entry_price exit_price fees profit swap taxes asset_class setup planned_risk r_multiple stop_loss plan_followed session emotion account".split(
    " ",
  );
const aliases: Record<string, string> = {
  ticker: "symbol",
  instrument: "symbol",
  market: "symbol",
  contract: "symbol",
  item: "symbol",
  date: "exit_time",
  time: "exit_time",
  closed: "exit_time",
  closedtime: "exit_time",
  closetime: "exit_time",
  exitdate: "exit_time",
  direction: "side",
  quantity: "qty",
  size: "qty",
  commission: "fees",
  fee: "fees",
  opentime: "entry_time",
  openprice: "entry_price",
  closeprice: "exit_price",
  pnl: "net_pnl",
  netpl: "net_pnl",
  netprofit: "net_pnl",
  closedpnl: "net_pnl",
  realizedpnl: "net_pnl",
  strategy: "setup",
  grosspnl: "profit",
  grossprofit: "profit",
};
const normalize = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
export function Match({
  source,
  apply,
  cancel,
}: {
  source: Mapping;
  apply: (maps: string[][]) => void;
  cancel: () => void;
}) {
  const { file, files, maps, headers, example } = source;
  const [cols, set] = useState(
    () =>
      maps[file] ??
      headers.map(
        (h) =>
          fields.find((f) => normalize(f) === normalize(h)) ??
          (Object.hasOwn(aliases, normalize(h)) ? aliases[normalize(h)] : ""),
      ),
  );
  const has = (f: string) => cols.includes(f);
  const ready =
    has("symbol") &&
    has("exit_time") &&
    (has("net_pnl") ||
      has("profit") ||
      ["entry_price", "exit_price", "side", "qty"].every(has));
  return (
    <section className="guide matching">
      <h2>Match columns</h2>
      <p>
        {files[file].name} · Choose a field for each column to include. Check
        the first trade below.
      </p>
      <p>
        Match symbol, exit time and net P&amp;L. For gross profit, choose Profit
        and include fees. Simple stocks can use entry price, exit price, side
        and quantity instead. Dates use YYYY-MM-DD. Currency defaults to USD.
      </p>
      {headers.map((h, i) => (
        <label key={i}>
          <span>
            {h || "Column " + (i + 1)}
            <small>{example[i] || "N/A"}</small>
          </span>
          <select
            aria-label={"Match " + (h || i + 1)}
            value={cols[i]}
            onChange={(e) =>
              set(cols.map((c, j) => (i === j ? e.target.value : c)))
            }
          >
            <option value="">Ignore</option>
            {fields.map((f) => (
              <option key={f} value={f} disabled={has(f) && cols[i] !== f}>
                {f === "net_pnl"
                  ? "Net P&L"
                  : f
                      .replaceAll("_", " ")
                      .replace(/^./, (s) => s.toUpperCase())}
              </option>
            ))}
          </select>
        </label>
      ))}
      {new Set(cols.filter(Boolean)).size !== cols.filter(Boolean).length && (
        <p role="alert">Two columns use the same field. Set one to Ignore.</p>
      )}
      <div className="row-actions">
        <button
          className="btn btn-primary"
          disabled={
            !ready ||
            new Set(cols.filter(Boolean)).size !== cols.filter(Boolean).length
          }
          onClick={() => {
            const next = maps.slice();
            next[file] = cols;
            apply(next);
          }}
        >
          Apply and analyze
        </button>
        <button className="btn" onClick={cancel}>
          Cancel matching
        </button>
      </div>
    </section>
  );
}
