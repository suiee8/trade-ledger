import type { Trade } from "./analysis.ts";
import { bucket, day, dimensions, moments } from "./performance.ts";

export function behavior(rows: Trade[]) {
  // Rows are in close order. Advance only as far as the current entry so
  // overlapping trades cannot influence a decision before they have closed.
  // Date-only imports use midnight for grouping, not an observed close time.
  const closes = rows.filter((t) => !t.dateOnly);
  const entries = closes
    .filter((t) => t.entry)
    .sort((a, b) => a.entry!.localeCompare(b.entry!));
  const days = bucket(entries, (t) => t.entry!.slice(0, 10));
  const busy = [...days.values()].filter((ts) => ts.length > 10);
  const afterWin: Trade[] = [],
    afterLoss: Trade[] = [],
    flagged: Trade[] = [],
    calm: Trade[] = [],
    tilt: Trade[] = [];
  let cursor = 0,
    run = 0;
  for (const t of entries) {
    while (
      cursor < closes.length &&
      closes[cursor].date <= t.entry! &&
      closes[cursor] !== t
    ) {
      const prev = closes[cursor];
      if (!cursor || day(closes[cursor - 1]) !== day(prev)) run = 0;
      run = prev.pnl < 0 ? run + 1 : 0;
      cursor++;
    }
    const prev = closes[cursor - 1];
    if (!prev) continue;
    if (prev.pnl > 0) afterWin.push(t);
    if (prev.pnl >= 0) continue;
    afterLoss.push(t);
    const gap = Date.parse(t.entry!) - Date.parse(prev.date);
    if (gap <= 600000 || (t.qty && prev.qty && t.qty >= prev.qty * 1.5))
      flagged.push(t);
    else calm.push(t);
    if (run >= 3 && day(prev) === t.entry!.slice(0, 10)) tilt.push(t);
  }
  const plans = bucket(rows, dimensions(rows)["Plan followed"]);
  const followed = plans.get("Followed")?.length ?? 0,
    known = followed + (plans.get("Off plan")?.length ?? 0);
  const risks = moments(rows.flatMap((t) => t.risk ?? []));
  const stops = rows.filter((t) => t.stop !== undefined);
  const components: [string, number, number | null][] = [
    ["Plan adherence", 30, known ? followed / known : null],
    [
      "Risk consistency",
      25,
      risks.n > 1 ? Math.max(0, 1 - risks.sd / risks.mean) : null,
    ],
    [
      "Post-loss control",
      20,
      afterLoss.length ? 1 - flagged.length / afterLoss.length : null,
    ],
    ["Daily trade limit", 15, days.size ? 1 - busy.length / days.size : null],
    [
      "Stop usage",
      10,
      stops.length
        ? stops.filter((t) => t.stop! > 0).length / stops.length
        : null,
    ],
  ];
  const used = components.filter((c) => c[2] !== null);
  const score = used.length
    ? (100 * used.reduce((a, c) => a + c[1] * c[2]!, 0)) /
      used.reduce((a, c) => a + c[1], 0)
    : null;
  const f = new Set(flagged),
    l = new Set(tilt);
  const timeline = Array.from(days, ([date, items]) => ({
    date,
    items,
    flagged: items.filter((t) => f.has(t)),
    tilt: items.filter((t) => l.has(t)),
  }));
  return {
    timeline,
    afterWin,
    afterLoss,
    calm,
    flagged,
    tilt,
    busy,
    plans,
    components,
    score,
    timed: entries.length,
  };
}

export const defaults = {
  side: "",
  exclude: "",
  market: "",
  hour: "",
  limit: "",
  cap: "",
  losses: "",
  risk: "",
};
export type Rules = typeof defaults;
export function replay(rows: Trade[], rules: Rules) {
  const skipped = new Map<string, number>();
  const skip = (name: string) =>
    skipped.set(name, (skipped.get(name) ?? 0) + 1);
  const timed = rows.every((t) => t.entry);
  const entries = timed
    ? [...rows].sort((a, b) => a.entry!.localeCompare(b.entry!))
    : rows;
  const kept = new Map<Trade, Trade>();
  const days = new Map<
    string,
    { count: number; losses: number; total: number }
  >();
  let cursor = 0,
    scaled = 0;
  for (const t of entries) {
    if (rules.side && rules.side !== t.side) {
      skip("Direction");
      continue;
    }
    if (rules.exclude === t.setup) {
      skip("Setup");
      continue;
    }
    if (rules.market === t.symbol) {
      skip("Market");
      continue;
    }
    if (timed) {
      if (rules.hour === t.entry!.slice(11, 13)) {
        skip("Entry hour");
        continue;
      }
      while (
        cursor < rows.length &&
        rows[cursor].date <= t.entry! &&
        rows[cursor] !== t
      ) {
        const past = kept.get(rows[cursor++]);
        if (!past) continue;
        const state = days.get(past.entry!.slice(0, 10))!;
        state.total += past.pnl;
        if (past.pnl < 0) state.losses++;
      }
      const key = t.entry!.slice(0, 10);
      const state = days.get(key) ?? { count: 0, losses: 0, total: 0 };
      if (+rules.limit > 0 && state.count >= +rules.limit) {
        skip("Daily count");
        continue;
      }
      if (+rules.losses > 0 && state.losses >= +rules.losses) {
        skip("Loss count");
        continue;
      }
      if (+rules.cap > 0 && state.total <= -Number(rules.cap)) {
        skip("Daily loss cap");
        continue;
      }
      state.count++;
      days.set(key, state);
    }
    if (t.risk && +rules.risk > 0 && t.risk > +rules.risk) {
      const scale = +rules.risk / t.risk;
      kept.set(t, {
        ...t,
        pnl: t.pnl * scale,
        risk: +rules.risk,
        qty: t.qty ? t.qty * scale : undefined,
        fees: t.fees !== undefined ? t.fees * scale : undefined,
      });
      scaled++;
    } else kept.set(t, t);
  }
  const trades: Trade[] = [],
    curve = [0];
  for (const row of rows) {
    const t = kept.get(row);
    if (t) trades.push(t);
    curve.push(curve.at(-1)! + (t?.pnl ?? 0));
  }
  const delta = Float64Array.from(rows, (t) => (kept.get(t)?.pnl ?? 0) - t.pnl);
  return { trades, curve, skipped, scaled, timed, delta };
}
