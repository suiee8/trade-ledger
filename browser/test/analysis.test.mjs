import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, csv, summary, group } from "../src/analysis.ts";
const file = (path) => parse(csv(readFileSync(path, "utf8")));
test("reference synthetic journal", () => {
  const rows = file("public/examples/sample.csv"),
    s = summary(rows);
  assert.equal(s.count, 1000);
  assert.equal(s.total.toFixed(2), "5083.08");
  assert.equal(s.wins, 485);
  const chronological = rows.slice().sort((a,b) => a.date.localeCompare(b.date));
  const m = summary(chronological);
  assert.equal(m.dd.toFixed(2), "2808.71");
  const drop = chronological.slice(m.drawdownStart,m.drawdownEnd);
  assert.equal(drop.length,177);
  assert.equal(summary(drop).total.toFixed(2), "-2808.71");
  assert.equal(
    group(rows, "setup").reduce((n, t) => n + t.count, 0),
    1000,
  );
});
test("template directions, prices and drawdown", () => {
  const s = summary(file("public/template.csv"));
  assert.equal(s.total.toFixed(2), "10.90");
  assert.equal(s.dd.toFixed(2), "4.00");
});
test("stock side determines direction even with signed share counts", () => {
  const stock = (qty) => parse(csv(
    "symbol,date,qty,side,entry_price,exit_price,fees\n" +
    `ABC,2026-01-01,${qty},short,12,10,1`,
  ))[0];
  assert.equal(stock(-5).pnl, 9);
  assert.deepEqual(stock(-5), stock(5));
  assert.throws(() => stock(0), /Check row 2/);
});

test("net results are already after fees", () => {
  const s = summary(
    parse(csv("symbol,date,net_pnl,fees\nABC,2026-01-01,-10,2")),
  );
  assert.equal(s.total, -10);
  assert.equal(s.dd, 10);
});
test("bad rows fail the whole batch", () => {
  for (const row of [
    "ABC,2026-01-01,",
    "ABC,2026-02-30,10",
    "ABC,2026-01-01,NA",
  ])
    assert.throws(() =>
      parse(csv("symbol,date,net_pnl\nABC,2026-01-01,2\n" + row)),
    );
});

import { positions, isFills } from "../src/fills.ts";
import { review } from "../src/coach.ts";
const fills = csv(
  "id,created_at,side,instrument_type,underlying,price,qty,trade_type,status,liquidation_trigger_price\nb,2026-01-01T00:00:00.000002Z,sell,perpetual_future,TEST,12,0.1,trade,confirmed,\na,2026-01-01T00:00:00.000001Z,buy,perpetual_future,TEST,10,0.3,trade,confirmed,\nc,2026-01-01T00:01:00.000Z,sell,perpetual_future,TEST,8,0.2,liquidation,confirmed,9",
);
test("sort split fills, match exact quantities and count liquidation fills", () => {
  assert.ok(isFills(fills));
  const rows = positions([fills.slice(0, 3), [fills[0], fills[3]]]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].pnl, -0.2);
  assert.equal(rows[0].side, "Long");
  assert.equal(rows[0].fills, 3);
  assert.equal(review(rows).affected, 1);
  assert.throws(() => positions([fills, fills]), /repeated/);
  assert.throws(() => positions([fills.slice(0, 3)]), /unmatched/);
  assert.throws(() => positions([[fills[0], fills[3]]]), /Liquidation/);
});
test("coach handles streaks, flat trades, group sample sizes and missing losses", () => {
  const row = positions([fills])[0];
  const r = review([-1, -2, 0, -4, 2].map((pnl) => ({ ...row, pnl })));
  assert.equal(r.longest, 2);
  assert.equal(r.averageWin, 2);
  assert.equal(r.averageLoss, 7 / 3);
  assert.equal(r.worst.pnl, -4);
  assert.equal(r.comparisons.length, 1);
  assert.equal(review([row]).comparisons.length, 0);
  assert.equal(review([{ ...row, pnl: 1 }]).worst, undefined);
  assert.equal(review([]).average, null);
});
test("short positions use sale proceeds minus buyback cost", () => {
  const rows = fills.map((row) => [...row]);
  rows[1][2] = rows[3][2] = "buy";
  rows[2][2] = "sell";
  const [short] = positions([rows]);
  assert.equal(short.side, "Short");
  assert.equal(short.pnl, 0.2);
  rows[1][8] = "pending";
  assert.throws(() => positions([rows]), /confirmed/);
});
