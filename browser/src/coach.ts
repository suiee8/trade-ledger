import { group, summary, type Trade } from "./analysis.ts";
export function review(rows: Trade[]) {
  const m = summary(rows);
  let streak = 0,
    longest = 0,
    losses = 0,
    liquidations = 0,
    affected = 0;
  let worst: Trade | undefined;
  for (const t of rows) {
    if (t.pnl < 0) {
      losses++;
      longest = Math.max(longest, ++streak);
      if (!worst || t.pnl < worst.pnl) worst = t;
    } else streak = 0;
    if (t.liquidations) {
      liquidations += t.liquidations;
      affected++;
    }
  }
  const by = rows.some((t) => t.setup !== "Unlabeled")
    ? "setup"
    : new Set(rows.map((t) => t.symbol)).size > 1
      ? "symbol"
      : "side";
  const comparisons = group(rows, by)
    .filter((g) => g.count >= 5 && g.name !== "Unlabeled" && g.name !== "Other")
    .map((g) => ({ name: g.name, count: g.count, average: g.total / g.count }))
    .sort((a, b) => b.average - a.average);
  return {
    average: m.count ? m.total / m.count : null,
    averageWin: m.wins ? m.profit / m.wins : null,
    averageLoss: losses ? m.loss / losses : null,
    longest,
    worst,
    liquidations,
    affected,
    by,
    comparisons,
  };
}
