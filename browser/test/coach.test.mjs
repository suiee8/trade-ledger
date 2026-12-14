import test from "node:test";
import assert from "node:assert/strict";
import { analyze, answer } from "../src/engine.ts";
const rows = Array.from({ length: 100 }, (_, i) => ({
  symbol: "TEST",
  side: i < 50 ? "Long" : "Short",
  setup: i < 50 ? "A" : "B",
  plan: "",
  date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  pnl: (i < 50 ? -10 : 10) + (i % 3),
  currency: "USD",
}));
test("Coach checks statistical evidence and direction, with repeatable intervals", () => {
  const result = analyze(rows);
  assert.deepEqual(result, analyze(rows));
  assert.match(answer("biggest leak", rows, result), /Setup · A/);
  assert.match(answer("strengths", rows, result), /Setup · B/);
  assert.match(answer("What if I excluded shorts?", rows, result), /50 remain/);
  assert.ok(result.findings.every((x) => x.ids.length === 20));
  assert.match(
    answer("how did I perform after a loss?", rows, result),
    /close order/,
  );
});
test("Coach handles missing evidence and empty filters", () => {
  const tiny = rows.slice(0, 10);
  const report = analyze(tiny);
  assert.equal(report.findings.length, 0);
  assert.match(answer("what if I excluded longs?", tiny, report), /No trades/);
  assert.match(answer("my biggest leak", tiny, report), /No qualifying/);
  assert.throws(() => analyze([]), /No matching/);
  assert.equal(analyze(rows.map((r) => ({ ...r, pnl: 0 }))).findings.length, 0);
});
