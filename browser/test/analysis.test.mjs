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
