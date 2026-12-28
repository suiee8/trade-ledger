import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { csv, parse, summary } from "../src/analysis.ts";
import { positions } from "../src/fills.ts";
import { performance, holding, segments, fan } from "../src/performance.ts";
import { behavior, replay, defaults } from "../src/replay.ts";

const list = parse(
  csv(readFileSync("public/examples/sample.csv", "utf8")),
).sort((a, b) => a.date.localeCompare(b.date));
const sample = (values) =>
  values.map((pnl, i) => ({
    ...list[0],
    pnl,
    date: new Date(Date.UTC(2026, 0, 1, 10, i * 5 + 3)).toISOString(),
    entry: new Date(Date.UTC(2026, 0, 1, 10, i * 5)).toISOString(),
  }));

test("retains optional columns and normalizes UTC times without rejecting incomplete metadata", () => {
  const rows = parse(
    csv(
      "symbol,entry_time,exit_time,net_pnl,qty,fees,planned_risk,session,account,emotion\nX,2026-01-01T11:00:00+01:00,2026-01-01T10:20Z,-5,3,1,10,am,test,calm\nY,2026-02-30T11:00Z,2026-04-01T10:20Z,8,,,,,,",
    ),
  );
  assert.equal(holding(rows[0]), 20);
  assert.equal(holding(rows[1]), null);
  assert.equal(rows[0].r, -0.5);
  assert.equal(rows[0].session, "am");
  assert.equal(rows[0].fees, 1);
  assert.equal(rows[0].pnl, -5);
  assert.equal(rows[1].risk, undefined);
});
test("weighs opening and closing fills separately, including partial reductions", () => {
  const [row] = positions([
    csv(
      "id,created_at,side,instrument_type,underlying,price,qty,trade_type,status\na,2026-01-01T01:00:00Z,buy,perpetual_future,A,10,1,trade,confirmed\nb,2026-01-01T01:01:00Z,buy,perpetual_future,A,20,3,trade,confirmed\nc,2026-01-01T01:02:00Z,sell,perpetual_future,A,21,2,trade,confirmed\nd,2026-01-01T01:05:00Z,sell,perpetual_future,A,23,2,liquidation,confirmed",
    ),
  ]);
  assert.equal(row.openPrice, 17.5);
  assert.equal(row.closePrice, 22);
  assert.equal(row.qty, 4);
  assert.equal(holding(row), 5);
  assert.equal(row.pnl, 18);
});
test("drawdown duration, partial recovery, streaks, and flat trades", () => {
  const s = performance(sample([4, -1, -3, 0, 2, 2, -2]), 100);
  assert.equal(s.decided, 6);
  assert.equal(s.maxWin, 2);
  assert.equal(s.maxLoss, 2);
  assert.equal(s.signed, -1);
  assert.equal(s.dd, 4);
  assert.equal(s.duration, 2);
  assert.equal(s.recovery, 3);
  assert.equal(s.depth, 4 / 104);
  assert.equal(performance(sample([-5, 1])).recovery, null);
  assert.equal(performance(sample([0, 0])).factor, null);
  assert.equal(performance(list).sharpe, null);
  assert.ok(Number.isFinite(performance(list, 10000).sharpe));
});
test("behavior uses closed positions only, resets daily runs and excludes missing components", () => {
  const rows = sample([-1, -1, -1, 4, 3]);
  rows[2].entry = rows[0].entry;
  const b = behavior(rows);
  assert.equal(b.afterLoss.length, 2);
  assert.deepEqual(b.tilt, [rows[3]]);
  assert.equal(b.flagged.length, 2);
  assert.equal(
    behavior(parse(csv("symbol,date,net_pnl\nA,2026-01-01,0"))).score,
    null,
  );
});
test("a date-only close cannot establish what was known at entry", () => {
  const rows = parse(csv(
    "symbol,entry_time,exit_time,net_pnl\n" +
    "A,,2026-01-01,-5\n" +
    "B,2026-01-01T00:05Z,2026-01-01T00:10Z,2\n" +
    "C,2026-01-01T00:15Z,2026-01-01T00:20Z,-1",
  ));
  const result = behavior(rows);
  assert.deepEqual(result.afterLoss, []);
  assert.deepEqual(result.afterWin, [rows[2]]);
  assert.equal(result.score, 100);
  assert.equal(replay(rows, defaults).timed, false);
  assert.equal(summary(rows).total, -4);
});

test("daily rules ignore future closes, scale planned risk, and preserve the source", () => {
  const rows = sample([-30, 20, 5, 7]);
  rows[1].entry = rows[0].entry;
  rows[0].risk = 30;
  const before = structuredClone(rows);
  const r = replay(rows, { ...defaults, losses: "1" });
  assert.equal(r.trades.length, 2);
  assert.deepEqual(r.curve, [0, -30, -10, -10, -10]);
  assert.equal(replay(rows, { ...defaults, limit: "1" }).trades.length, 1);
  assert.equal(replay(rows, { ...defaults, cap: "10" }).trades.length, 2);
  const scaled = replay(rows, { ...defaults, risk: "15" });
  assert.equal(scaled.trades[0].pnl, -15);
  assert.equal(scaled.delta[0], 15);
  assert.deepEqual(before, rows);
});
test("segment and fan summaries reconcile, with stable repeated paths and sample size limits", () => {
  const groups = segments(list, (t) => t.symbol);
  assert.equal(
    groups.reduce((s, g) => s + g.n, 0),
    1000,
  );
  assert.ok(groups.every((g) => g.q >= g.p && g.q <= 1 && g.margin > 0));
  assert.equal(segments(list.slice(0, 5), (t) => t.symbol)[0].margin, null);
  const f = fan(list, 25);
  assert.deepEqual(f, fan(list, 25));
  assert.equal(
    f.histogram.reduce((a, b) => a + b),
    1000,
  );
  assert.equal(fan(sample([-1]), 25).depths[2], 25);
  assert.equal(summary(list).total.toFixed(2), "5083.08");
});
