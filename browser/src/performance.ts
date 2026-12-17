import stats from "jstat";
import { summary, type Trade } from "./analysis.ts";

export function bucket(rows: Trade[], key: (t: Trade) => string) {
  const map = new Map<string, Trade[]>();
  for (const t of rows) {
    const k = key(t);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(t);
  }
  return map;
}
export function moments(v: number[]) {
  const n = v.length,
    mean = n ? v.reduce((s, x) => s + x, 0) / n : 0;
  const variance =
    n > 1 ? v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0;
  return { n, mean, variance, sd: Math.sqrt(variance) };
}
export const day = (t: Trade) => t.date.slice(0, 10);
export const holding = (t: Trade) =>
  t.entry ? (Date.parse(t.date) - Date.parse(t.entry)) / 60000 : null;
export function performance(rows: Trade[], capital = 0) {
  const s = summary(rows);
  let peak = 0,
    high = 0,
    trough = 0,
    duration = 0,
    losses = 0,
    signed = 0,
    maxWin = 0,
    maxLoss = 0;
  const runs: { start: number; end: number; sign: number; total: number }[] =
    [];
  const underwater = s.curve.map((value, i) => {
    if (value >= peak) {
      peak = value;
      high = i;
    }
    if (peak - value === s.dd && !trough && s.dd > 0) {
      trough = i;
      duration = i - high;
    }
    return value - peak;
  });
  const recovery = s.dd
    ? s.curve.findIndex((v, i) => i > trough && v >= s.curve[trough - duration])
    : 0;
  rows.forEach((t, i) => {
    const sign = Math.sign(t.pnl);
    if (sign < 0) losses++;
    if (!sign) {
      signed = 0;
      return;
    }
    if (Math.sign(signed) !== sign) {
      signed = 0;
      runs.push({ start: i, end: i, sign, total: 0 });
    }
    signed += sign;
    const run = runs.at(-1)!;
    run.end = i;
    run.total += t.pnl;
    maxWin = Math.max(maxWin, signed);
    maxLoss = Math.max(maxLoss, -signed);
  });
  const days = bucket(rows, day);
  const daily = [...days.values()].map((list) => summary(list).total);
  const r = moments(rows.flatMap((t) => t.r ?? []));
  const fees = rows.flatMap((t) => t.fees ?? []);
  let balance = capital;
  const returns = daily.map((v) => {
    const ret = balance > 0 ? v / balance : NaN;
    balance += v;
    return ret;
  });
  const valid = returns.length > 1 && returns.every(Number.isFinite);
  const d = moments(returns);
  const downside = Math.sqrt(
    returns.reduce((a, x) => a + Math.min(0, x) ** 2, 0) / d.n,
  );
  const growth =
    valid && balance > 0 ? (balance / capital) ** (252 / d.n) - 1 : null;
  const depth =
    capital > 0 ? s.dd / (capital + s.curve[trough - duration]) : null;
  return {
    ...s,
    losses,
    r,
    fees,
    days,
    underwater,
    duration,
    trough,
    depth,
    recovery: recovery < 0 ? null : recovery - trough,
    sharpe: valid && d.sd ? (d.mean * Math.sqrt(252)) / d.sd : null,
    sortino: valid && downside ? (d.mean * Math.sqrt(252)) / downside : null,
    calmar: growth !== null && depth ? growth / depth : null,
    runs,
    maxWin,
    maxLoss,
    signed,
    average: s.count ? s.total / s.count : null,
    averageWin: s.wins ? s.profit / s.wins : null,
    averageLoss: losses ? -s.loss / losses : null,
    factor: s.loss ? s.profit / s.loss : null,
    payoff: s.wins && losses ? s.profit / s.wins / (s.loss / losses) : null,
    best: rows.reduce<Trade | undefined>(
      (a, b) => (!a || a.pnl < b.pnl ? b : a),
      undefined,
    ),
    worst: rows.reduce<Trade | undefined>(
      (a, b) => (!a || a.pnl > b.pnl ? b : a),
      undefined,
    ),
  };
}

export const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const weekday = (stamp: string) => (new Date(stamp).getUTCDay() + 6) % 7;
export function dimensions(rows: Trade[]) {
  const sizes = rows.flatMap((t) => t.qty ?? []).sort((a, b) => a - b);
  const limits = [
    sizes[Math.floor(sizes.length / 3)],
    sizes[Math.floor((2 * sizes.length) / 3)],
  ];
  const keys: Record<string, (t: Trade) => string> = {
    Symbol: (t) => t.symbol,
    Direction: (t) => t.side,
    Setup: (t) => t.setup,
    "Close weekday": (t) => week[weekday(t.date)],
    "Close month": (t) => t.date.slice(0, 7),
    "Close hour": (t) =>
      t.dateOnly ? "Unknown" : t.date.slice(11, 13) + ":00",
    "Entry hour": (t) => (t.entry ? t.entry.slice(11, 13) + ":00" : "Unknown"),
    "Holding time": (t) => {
      const m = holding(t);
      return m === null
        ? "Unknown"
        : m < 5
          ? "Under 5m"
          : m < 30
            ? "5 to 30 min"
            : m < 120
              ? "30 min to 2 hr"
              : m < 480
                ? "2 to 8 hr"
                : "8h or more";
    },
    "Position size": (t) =>
      !t.qty
        ? "Unknown"
        : t.qty <= limits[0]
          ? "Small"
          : t.qty <= limits[1]
            ? "Medium"
            : "Large",
    Session: (t) => t.session ?? "Unknown",
    Account: (t) => t.account ?? "Unknown",
    Emotion: (t) => t.emotion ?? "Unknown",
    "Plan followed": (t) =>
      ["yes", "true", "1"].includes(t.plan)
        ? "Followed"
        : ["no", "false", "0"].includes(t.plan)
          ? "Off plan"
          : "Unknown",
  };
  if (rows[0]?.fills)
    keys["Exit type"] = (t) => (t.liquidations ? "Liquidation" : "Regular");
  return keys;
}

// Compare disjoint samples using Welch's test. Adjust across all eligible groups.
export function segments(rows: Trade[], key: (t: Trade) => string) {
  const all = moments(rows.map((t) => t.pnl));
  const slices = Array.from(bucket(rows, key), ([name, items]) => {
    const { n, variance, mean, sd } = moments(items.map((t) => t.pnl));
    const { total, wins, decided, profit, loss } = summary(items);
    const rest = all.n - n;
    let p: number | null = null;
    if (n >= 30 && rest >= 30) {
      const other = (all.mean * all.n - total) / rest;
      const residual = Math.max(
        0,
        (all.n - 1) * all.variance -
          (n - 1) * variance -
          ((n * rest) / all.n) * (mean - other) ** 2,
      );
      const a = variance / n,
        b = residual / (rest - 1) / rest;
      const df = (a + b) ** 2 / ((a * a) / (n - 1) + (b * b) / (rest - 1));
      if (a + b > 0)
        p =
          2 *
          stats.studentt.cdf(-Math.abs(mean - other) / Math.sqrt(a + b), df);
    }
    const r = moments(items.flatMap((t) => t.r ?? []));
    return {
      name,
      items,
      n,
      wins,
      total,
      mean,
      rate: decided ? wins / decided : null,
      factor: loss ? profit / loss : null,
      r: r.n ? r.mean : null,
      margin:
        n >= 30 ? (stats.studentt.inv(0.975, n - 1) * sd) / Math.sqrt(n) : null,
      p,
      q: null as number | null,
    };
  });
  const tested = slices.filter((s) => s.p !== null).sort((a, b) => a.p! - b.p!);
  let q = 1;
  for (let i = tested.length - 1; i >= 0; i--)
    tested[i].q = q = Math.min(q, tested[i].p! * (tested.length / (i + 1)));
  return slices;
}

export function fan(rows: Trade[], horizon: number, paths = 1000) {
  let seed = 31;
  const values = new Array<number>(paths).fill(0),
    peaks = values.slice(),
    depths = values.slice();
  const quantiles = (v: number[]) => {
    const a = [...v].sort((x, y) => x - y);
    return [0.05, 0.25, 0.5, 0.75, 0.95].map(
      (p) => a[Math.round(p * (paths - 1))],
    );
  };
  const bands = [quantiles(values)];
  for (let i = 1; i <= horizon; i++) {
    for (let j = 0; j < paths; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      values[j] += rows[Math.floor((seed / 4294967296) * rows.length)].pnl;
      peaks[j] = Math.max(peaks[j], values[j]);
      depths[j] = Math.max(depths[j], peaks[j] - values[j]);
    }
    if (i % Math.max(1, Math.ceil(horizon / 50)) === 0 || i === horizon)
      bands.push(quantiles(values));
  }
  const low = Math.min(...values),
    high = Math.max(...values);
  const histogram = new Array<number>(20).fill(0);
  for (const value of values)
    histogram[
      Math.min(19, Math.floor((20 * (value - low)) / (high - low || 1)))
    ]++;
  return {
    bands,
    low,
    high,
    histogram,
    depths: quantiles(depths),
    chance: values.filter((v) => v > 0).length / paths,
    ends: bands.at(-1)!,
  };
}
