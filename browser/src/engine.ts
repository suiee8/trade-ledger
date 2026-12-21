import stats from "jstat";
import { summary, type Trade } from "./analysis.ts";
import { review } from "./coach.ts";

const fmt = (v: number) => v.toFixed(2);
function moments(values: number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const se2 =
    values.reduce((a, b) => a + (b - mean) ** 2, 0) /
    (values.length - 1) /
    values.length;
  return { mean, se2 };
}
function compare(name: string, indices: number[], rows: Trade[]) {
  const ids = new Set(indices);
  const inside: number[] = [],
    outside: number[] = [];
  rows.forEach((r, i) => (ids.has(i) ? inside : outside).push(r.pnl));
  const a = moments(inside),
    b = moments(outside);
  const delta = a.mean - b.mean;
  const variance = a.se2 + b.se2;
  const df =
    variance ** 2 /
    (a.se2 ** 2 / (inside.length - 1) + b.se2 ** 2 / (outside.length - 1));
  const p =
    variance > 0
      ? 2 * stats.studentt.cdf(-Math.abs(delta) / Math.sqrt(variance), df)
      : 1;
  return { name, indices, delta, mean: a.mean, rest: b.mean, p, q: 1 };
}
function interval(rows: Trade[], indices: number[]) {
  const ids = new Set(indices);
  let seed = 42;
  const differences: number[] = [];
  for (let i = 0; i < 1000; i++) {
    let sum = 0,
      other = 0,
      n = 0;
    for (let j = 0; j < rows.length; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const k = Math.floor((seed / 4294967296) * rows.length);
      if (ids.has(k)) {
        sum += rows[k].pnl;
        n++;
      } else other += rows[k].pnl;
    }
    if (n && n < rows.length)
      differences.push(sum / n - other / (rows.length - n));
  }
  differences.sort((a, b) => a - b);
  return [
    differences[Math.floor(0.025 * differences.length)],
    differences[Math.floor(0.975 * differences.length)],
  ];
}
export function analyze(rows: Trade[], progress = (s: string) => {}) {
  if (!rows.length) throw Error("No matching trades");
  progress("Checking results and risk");
  const m = summary(rows),
    r = review(rows);
  const groups = new Map<string, number[]>();
  const add = (name: string, i: number) => {
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(i);
  };
  const days = new Map<string, number>();
  for (const t of rows) {
    const d = t.date.slice(0, 10);
    days.set(d, (days.get(d) ?? 0) + 1);
  }
  const counts = [...days.values()].sort((a, b) => a - b);
  const limit = Math.max(
    10,
    counts[Math.floor(counts.length / 2)] +
      counts[Math.floor((counts.length - 1) / 2)],
  );
  rows.forEach((t, i) => {
    add("Market · " + t.symbol, i);
    if (t.setup !== "Unlabeled") add("Setup · " + t.setup, i);
    if (t.side !== "Other") add("Direction · " + t.side, i);
    if (t.plan) add("Plan followed · " + t.plan, i);
    if (!t.dateOnly) add("Close hour · " + t.date.slice(11, 13) + ":00 UTC", i);
    if (days.get(t.date.slice(0, 10))! > limit) add("High activity days", i);
    if (i && rows[i - 1].pnl < 0) add("Following a loss", i);
  });
  progress("Comparing groups and adjusting for multiple tests");
  // Bound the comparison count for high-cardinality journals.
  const tested = [...groups]
    .filter(([, ids]) => ids.length >= 30 && rows.length - ids.length >= 30)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 100)
    .map(([name, ids]) => compare(name, ids, rows))
    .filter((x) => Number.isFinite(x.p))
    .sort((a, b) => a.p - b.p);
  let q = 1;
  for (let i = tested.length - 1; i >= 0; i--)
    tested[i].q = q = Math.min(q, (tested[i].p * tested.length) / (i + 1));
  progress("Checking confidence intervals");
  const findings = tested
    .filter((x) => x.q < 0.05)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 6)
    .map((x) => {
      const [lo, hi] = interval(rows, x.indices);
      return {
        ...x,
        lo,
        hi,
        confidence:
          lo <= 0 && hi >= 0
            ? "Low"
            : x.indices.length >= 100 && x.q < 0.01
              ? "High"
              : "Medium",
      };
    });
  const describe = (x: (typeof findings)[number]) =>
    x.name +
    " averaged " +
    fmt(x.mean) +
    " over " +
    x.indices.length +
    " trades versus " +
    fmt(x.rest) +
    " for the rest. Difference " +
    fmt(x.delta) +
    ". 95% bootstrap interval [" +
    fmt(x.lo) +
    ", " +
    fmt(x.hi) +
    "]. " +
    x.confidence +
    " confidence.";
  const leak = findings.find((x) => x.delta < 0),
    strength = findings.find((x) => x.delta > 0);
  const after = groups.get("Following a loss") ?? [];
  const behavior = after.length
    ? "After a loss, the next " +
      after.length +
      " observed results averaged " +
      fmt(after.reduce((a, i) => a + rows[i].pnl, 0) / after.length) +
      ". This is close order, not evidence of intent."
    : "No follow-up trades after a loss.";
  const basis = rows[0].fills
    ? "Estimated gross in quote units, before fees and funding. Assumes flat starts and unit multipliers."
    : "Net results in " + rows[0].currency + ".";
  const verdict =
    rows.length +
    " trades · " +
    fmt(m.total) +
    " total · " +
    (m.decided
      ? fmt((m.wins * 100) / m.decided) + "% wins excluding flats"
      : "All flat") +
    " · " +
    fmt(m.total / m.count) +
    " average per trade.";
  const risk =
    "Maximum drawdown " +
    fmt(m.dd) +
    ". Longest losing streak " +
    r.longest +
    "." +
    (r.worst
      ? " Largest loss " +
        fmt(r.worst.pnl) +
        " on " +
        r.worst.symbol +
        " at " +
        r.worst.date +
        "."
      : " No losses recorded.") +
    (rows[0].fills
      ? " " +
        r.liquidations +
        " liquidation fills across " +
        r.affected +
        " positions."
      : "");
  const caveat =
    tested.length +
    " comparisons. Up to 100 largest groups with 30+ trades on each side. Welch tests with Benjamini-Hochberg q < 0.05. Up to six results ranked by absolute mean difference. Historical associations can overlap and do not establish cause.";
  const plan = [
    "Days 1 and 2 · " +
      (r.worst
        ? "Review the exit and risk limit for " +
          r.worst.symbol +
          " on " +
          r.worst.date.slice(0, 10) +
          "."
        : "Check that the journal includes losses."),
    "Days 3 to 5 · " +
      (leak
        ? "Audit the trades in " + leak.name + " for deviations from your plan."
        : "Record a setup and planned exit for every trade."),
    "Days 6 and 7 · " +
      (strength
        ? "Check whether " + strength.name + " holds across a different period."
        : "Compare plan adherence across two sessions."),
  ];
  const checklist = [
    "Record the setup and exit criteria.",
    "Check position size against the planned loss limit.",
    r.affected
      ? "Check margin and liquidation distance."
      : "Check whether the previous result influenced the decision.",
  ];
  return {
    basis,
    verdict,
    risk,
    behavior,
    plan,
    checklist,
    caveat,
    findings: findings.map((x) => ({
      name: x.name,
      delta: x.delta,
      text: describe(x),
      ids: x.indices.slice(0, 20),
    })),
  };
}
export type Analysis = ReturnType<typeof analyze>;
export function answer(question: string, rows: Trade[], a: Analysis) {
  const q = question.toLowerCase();
  if (/what if|without|exclude|skip/.test(q)) {
    const side = /\blongs?\b/.test(q)
      ? "Long"
      : /\bshorts?\b/.test(q)
        ? "Short"
        : "";
    if (!side)
      return "Try “What if I excluded shorts?” or “What if I excluded longs?”";
    const kept = rows.filter((t) => t.side !== side);
    if (!kept.length) return "No trades would remain.";
    const m = summary(kept);
    return (
      "Without " +
      side +
      " trades, " +
      m.count +
      " remain. Total " +
      fmt(m.total) +
      ", drawdown " +
      fmt(m.dd) +
      ". Original total " +
      fmt(summary(rows).total) +
      ". Historical replay only."
    );
  }
  if (/risk|drawdown|streak|liquidat|largest loss|worst trade/.test(q))
    return a.risk;
  if (/behavior|after (a )?loss(es)?|following a loss|revenge/.test(q))
    return a.behavior;
  if (/leak|weak|strength|best|worst/.test(q)) {
    const positive = /strength|best/.test(q);
    return (
      a.findings
        .filter((x) => (positive ? x.delta > 0 : x.delta < 0))
        .map((x) => x.text)
        .join(" ") ||
      "No qualifying " +
        (positive ? "strength" : "leak") +
        " in this selection. " +
        a.caveat
    );
  }
  if (/checklist/.test(q)) return a.checklist.join(" ");
  if (/action|improve|plan/.test(q)) return a.plan.join(" ");
  if (/performance|win rate|average|profit|p&l|summary/.test(q))
    return a.verdict;
  return "I can review performance, leaks, strengths, risk, behavior and your plan, or replay results without longs or shorts. Choose a prompt to get started.";
}
