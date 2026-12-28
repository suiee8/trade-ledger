import Papa from "papaparse";

export type Trade = {
  dateOnly?: boolean;
  entry?: string;
  qty?: number;
  openPrice?: number;
  closePrice?: number;
  fees?: number;
  risk?: number;
  r?: number;
  stop?: number;
  account?: string;
  session?: string;
  emotion?: string;
  fills?: number;
  liquidations?: number;
  symbol: string;
  side: string;
  date: string;
  pnl: number;
  setup: string;
  plan: string;
  currency: string;
};
const key = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const num = (s: unknown) => {
  if (typeof s === "number") return s;
  const v = String(s ?? "")
    .trim()
    .replace(/^\((.+)\)$/, "-$1")
    .replace(/[$€£₹]/g, "");
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v)) return NaN;
  return Number(v.replaceAll(",", ""));
};
export function csv(text: string) {
  const result = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t", "|"],
  });
  if (result.errors.length)
    throw Error("Invalid CSV. Check its delimiter and quotation marks.");
  return result.data;
}
export function parse(rows: unknown[][]): Trade[] {
  const symbols = [
    "symbol",
    "ticker",
    "instrument",
    "item",
    "contract",
    "market",
  ];
  const start = rows
    .slice(0, 30)
    .findIndex((row) => row.some((x) => symbols.includes(key(x))));
  if (start < 0)
    throw Error(
      "Missing symbol or ticker. For executions include id, created_at, side, instrument_type, underlying, price, qty, trade_type and status. Otherwise download the closed-trade template.",
    );
  const h = rows[start].map(key);
  const column = (...aliases: string[]) =>
    aliases.map((a) => h.indexOf(a)).find((i) => i >= 0) ?? -1;
  const symbol = column(...symbols),
    side = column("side", "direction", "type"),
    exit = column(
      "exittime",
      "exitdate",
      "closetime",
      "closedtime",
      "date",
      "time",
    );
  const net = column(
    "netpnl",
    "netpl",
    "closedpl",
    "closedpnl",
    "realizedpnl",
    "pnl",
    "pl",
    "netprofit",
  );
  const gross = column("profit", "grossprofit", "grosspnl"),
    fees = column("fee", "fees", "commission");
  const qty = column("qty", "quantity", "size"),
    entry = column("entryprice", "openprice"),
    close = column("exitprice", "closeprice");
  const setup = column("setup", "strategy"),
    plan = column("planfollowed"),
    currency = column("currency");
  const opened = column("entrytime", "opentime", "entrydate", "opendate"),
    risk = column("plannedrisk", "riskamount"),
    multiple = column("rmultiple", "realizedr"),
    stop = column("stoploss", "stopprice", "stop"),
    account = column("account"),
    session = column("session"),
    emotion = column("emotion");
  if (exit < 0)
    throw Error(
      "Missing exit date. Add an exit_time or date column in YYYY-MM-DD format.",
    );
  if (net < 0 && gross < 0 && [qty, entry, close, side].includes(-1))
    throw Error(
      "Missing P&L. Export closed trades with net_pnl or include stock entry_price, exit_price, qty and side.",
    );
  const out: Trade[] = [];
  for (const [index, row] of rows.entries()) {
    if (index <= start || row.every((x) => x == null || x === "")) continue;
    const read = (i: number) => String(row[i] ?? "").trim();
    const fail = () =>
      Error(
        "Check row " +
          (index + 1) +
          ". Supply a symbol, valid exit date and net P&L or complete stock prices, quantity and side.",
      );
    const raw = row[exit];
    const stamp =
      raw instanceof Date
        ? raw.toISOString()
        : read(exit)
            .replace(/^(\d{4})\.(\d\d)\.(\d\d)/, "$1-$2-$3")
            .replace(" ", "T");
    if (!/^\d{4}-\d\d-\d\d/.test(stamp) || !read(symbol)) throw fail();
    const d = new Date(
      stamp.includes("T") && !/(Z|[+-]\d\d:?\d\d)$/i.test(stamp)
        ? stamp + "Z"
        : stamp,
    );
    if (
      !Number.isFinite(d.valueOf()) ||
      new Date(stamp.slice(0, 10) + "T00:00:00Z").toISOString().slice(0, 10) !==
        stamp.slice(0, 10)
    )
      throw fail();
    const dir = read(side).toLowerCase();
    const sign = ["buy", "long"].includes(dir)
      ? 1
      : ["sell", "short"].includes(dir)
        ? -1
        : NaN;
    const cost = read(fees) ? Math.abs(num(row[fees])) : 0;
    let pnl = num(row[net]);
    if (net < 0) {
      if (gross >= 0)
        pnl =
          num(row[gross]) -
          cost +
          num(row[column("swap")] ?? 0) -
          Math.abs(num(row[column("taxes")] ?? 0));
      else {
        if (
          read(column("assetclass")) &&
          !["stock", "equity"].includes(
            read(column("assetclass")).toLowerCase(),
          )
        )
          throw fail();
        // Direction comes from side. Some exports also sign short quantities.
        const shares = Math.abs(num(row[qty]));
        if (!shares || !Number.isFinite(shares))
          throw Error(`Check row ${index + 1}. Enter a nonzero share quantity.`);
        pnl = (num(row[close]) - num(row[entry])) * shares * sign - cost;
      }
    }
    if (!Number.isFinite(pnl))
      throw Error(
        "Check row " +
          (index + 1) +
          ". Enter a numeric P&L or check prices, quantity, side and charges.",
      );
    const optional = (i: number) =>
      read(i) && Number.isFinite(num(row[i])) ? num(row[i]) : undefined;
    const rawOpen = row[opened];
    const openText =
      rawOpen instanceof Date
        ? rawOpen.toISOString()
        : read(opened)
            .replace(/^(\d{4})\.(\d\d)\.(\d\d)/, "$1-$2-$3")
            .replace(" ", "T");
    const timed =
      /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(openText) && stamp.includes("T");
    const startTime = timed
      ? Date.parse(
          /(Z|[+-]\d\d:?\d\d)$/i.test(openText) ? openText : openText + "Z",
        )
      : NaN;
    const calendarDay = Date.parse(openText.slice(0, 10) + "T00:00:00Z");
    const validTime =
      startTime <= d.valueOf() &&
      Number.isFinite(calendarDay) &&
      new Date(calendarDay).toISOString().slice(0, 10) ===
        openText.slice(0, 10);
    const planned = optional(risk);
    const units = optional(qty);
    out.push({
      dateOnly: !stamp.includes("T"),
      entry: validTime ? new Date(startTime).toISOString() : undefined,
      qty: units ? Math.abs(units) : undefined,
      openPrice: optional(entry),
      closePrice: optional(close),
      fees: read(fees) && Number.isFinite(cost) ? cost : undefined,
      risk: planned && planned > 0 ? planned : undefined,
      r:
        optional(multiple) ??
        (planned && planned > 0 ? pnl / planned : undefined),
      stop: optional(stop),
      account: read(account) || undefined,
      session: read(session) || undefined,
      emotion: read(emotion) || undefined,
      symbol: read(symbol),
      date: d.toISOString(),
      side: sign === 1 ? "Long" : sign === -1 ? "Short" : "Other",
      setup: read(setup) || "Unlabeled",
      plan: read(plan).toLowerCase(),
      currency: read(currency).toUpperCase() || "USD",
      pnl,
    });
  }
  if (!out.length) throw Error("No closed trades found.");
  return out;
}
export function summary(rows: Trade[]) {
  let total = 0,
    peak = 0,
    dd = 0,
    peakEnd = 0,
    drawdownStart = 0,
    drawdownEnd = 0,
    wins = 0,
    decided = 0,
    profit = 0,
    loss = 0;
  const curve = [0];
  for (const t of rows) {
    total += t.pnl;
    // Curve indices include the starting balance. They are also the slice boundaries.
    if (total >= peak) {
      peak = total;
      peakEnd = curve.length;
    }
    if (peak - total > dd) {
      dd = peak - total;
      drawdownStart = peakEnd;
      drawdownEnd = curve.length;
    }
    if (t.pnl !== 0) decided++;
    if (t.pnl > 0) {
      wins++;
      profit += t.pnl;
    } else loss -= t.pnl;
    curve.push(total);
  }
  return { total, dd, drawdownStart, drawdownEnd, wins, decided, curve, profit, loss, count: rows.length };
}
export function group(rows: Trade[], by: "setup" | "symbol" | "side" | "plan") {
  const buckets = new Map<string, Trade[]>();
  for (const t of rows) {
    const k = t[by] || "Unknown";
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(t);
  }
  return [...buckets]
    .map(([name, items]) => ({ name, ...summary(items) }))
    .sort((a, b) => b.total - a.total);
}
