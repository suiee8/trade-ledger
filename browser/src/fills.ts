import type { Trade } from "./analysis.ts";

const key = (v: unknown) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const fields = [
  "id",
  "createdat",
  "side",
  "instrumenttype",
  "underlying",
  "price",
  "qty",
  "tradetype",
  "status",
];
export function isFills(rows: unknown[][]) {
  const h = rows[0]?.map(key) ?? [];
  return (
    fields.every((f) => h.includes(f)) &&
    !h.some((f) =>
      ["netpnl", "netpl", "realizedpnl", "pnl", "closedpnl"].includes(f),
    )
  );
}

// Use fixed point for exact position closure across partial fills.
function units(value: string) {
  if (!/^\d{1,18}(\.\d{1,12})?$/.test(value)) return 0n;
  const [a, b = ""] = value.split(".");
  return BigInt(a + b.padEnd(12, "0"));
}

export function positions(files: unknown[][][]) {
  const seen = new Set<string>();
  const fills = files
    .flatMap((rows, file) => {
      const h = rows[0].map(key);
      if (
        fields.some((f) => h.indexOf(f) !== h.lastIndexOf(f)) ||
        h.some((f) =>
          [
            "account",
            "accountid",
            "positionid",
            "positionside",
            "multiplier",
            "currency",
            "contractsize",
          ].includes(f),
        )
      )
        throw Error(
          "Execution file has ambiguous columns or contract details. Export closed trades with net P&L instead.",
        );
      return rows.slice(1).map((row, i) => {
        const get = (name: string) => String(row[h.indexOf(name)] ?? "").trim();
        const fail = (msg: string) =>
          Error(`Check file ${file + 1}, row ${i + 2}. ${msg}`);
        const id = get("id"),
          symbol = get("underlying"),
          date = get("createdat"),
          side = get("side").toLowerCase(),
          type = get("tradetype").toLowerCase();
        if (!id || seen.has(id))
          throw fail(
            "Missing or repeated fill ID. Select non-overlapping exports.",
          );
        seen.add(id);
        if (
          !symbol ||
          get("instrumenttype").toLowerCase() !== "perpetual_future" ||
          get("status").toLowerCase() !== "confirmed" ||
          !["trade", "liquidation"].includes(type)
        )
          throw fail(
            "Use confirmed perpetual future trades and liquidations with an underlying.",
          );
        const time = Date.parse(date);
        if (
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/i.test(
            date,
          ) ||
          !Number.isFinite(time) ||
          new Date(date.slice(0, 10) + "T00:00:00Z")
            .toISOString()
            .slice(0, 10) !== date.slice(0, 10)
        )
          throw fail("Use an ISO created_at timestamp with a timezone.");
        const price = units(get("price")),
          qty = units(get("qty"));
        if (!price || !qty || !["buy", "sell"].includes(side))
          throw fail(
            "Supply buy or sell and positive price and qty with up to 12 decimal places.",
          );
        const micros = Number(
          (date.split(".")[1]?.match(/^\d+/)?.[0] ?? "")
            .padEnd(6, "0")
            .slice(3),
        );
        return {
          symbol,
          time,
          micros,
          price,
          qty: side === "buy" ? qty : -qty,
          liquidation: type === "liquidation",
          fail,
        };
      });
    })
    .sort((a, b) => a.time - b.time || a.micros - b.micros);
  if (fills.length > 100000)
    throw Error("Limit each analysis to 100,000 fills.");
  const open = new Map<
    string,
    {
      entry: string;
      unitsIn: bigint;
      valueIn: bigint;
      balance: bigint;
      cash: bigint;
      side: string;
      fills: number;
      liquidations: number;
    }
  >();
  const trades: Trade[] = [];
  for (const { symbol, time, price, qty, liquidation, fail } of fills) {
    const p = open.get(symbol) ?? {
      entry: new Date(time).toISOString(),
      unitsIn: 0n,
      valueIn: 0n,
      balance: 0n,
      cash: 0n,
      side: qty > 0n ? "Long" : "Short",
      fills: 0,
      liquidations: 0,
    };
    if (liquidation && p.balance * qty >= 0n)
      throw fail(
        "Liquidation has no matching position. Include the earlier opening fills.",
      );
    if ((p.balance + qty) * p.balance < 0n)
      throw fail(
        "Position reverses in one fill. Export closed positions with net P&L.",
      );
    if (qty * p.balance >= 0n) {
      const amount = qty < 0n ? -qty : qty;
      p.unitsIn += amount;
      p.valueIn += amount * price;
    }
    p.balance += qty;
    p.cash -= qty * price;
    p.fills++;
    if (liquidation) p.liquidations++;
    if (p.balance !== 0n) {
      open.set(symbol, p);
      continue;
    }
    open.delete(symbol);
    trades.push({
      symbol,
      side: p.side,
      entry: p.entry,
      qty: Number(p.unitsIn) / 1e12,
      openPrice: Number(p.valueIn) / Number(p.unitsIn) / 1e12,
      closePrice:
        Number(p.valueIn + (p.side === "Long" ? p.cash : -p.cash)) /
        Number(p.unitsIn) /
        1e12,
      date: new Date(time).toISOString(),
      pnl: Number(String(p.cash) + "e-24"),
      setup: "Unlabeled",
      plan: "",
      currency: "Quote units",
      fills: p.fills,
      liquidations: p.liquidations,
    });
  }
  if (open.size)
    throw Error(
      `Execution history has ${open.size} unmatched markets. Select all opening and closing files together, or export closed positions with net P&L.`,
    );
  if (!trades.length)
    throw Error("No closed positions. Include opening and closing fills.");
  return trades;
}
