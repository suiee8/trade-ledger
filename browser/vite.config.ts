import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { csv, parse } from "./src/analysis.ts";

// Only the public tour needs these fields. The full sample stays on demand.
const preview = parse(csv(readFileSync("public/examples/sample.csv", "utf8")))
  .sort((a, b) => a.date.localeCompare(b.date))
  .map(({ date, pnl, side, plan, symbol, currency }) =>
    [date.slice(0, 10), pnl, side, plan, symbol, currency]);

export default defineConfig({
  define: { __TOUR_ROWS__: JSON.stringify(preview) },
});
