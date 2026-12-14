import { isFills, positions } from "./fills.ts";
import * as duck from "@duckdb/duckdb-wasm";
import binary from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import script from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import { readSheet } from "read-excel-file/web-worker";
import { parse, csv, type Trade } from "./analysis.ts";

self.onmessage = async ({ data: files }: { data: File[] }) => {
  let db: duck.AsyncDuckDB | undefined;
  try {
    const trades: Trade[] = [];
    const executions: unknown[][][] = [];
    for (const file of files) {
      const rows = /\.xlsx$/i.test(file.name)
        ? await readSheet(await file.arrayBuffer())
        : csv(await file.text());
      if (isFills(rows)) executions.push(rows);
      else for (const t of parse(rows)) trades.push(t);
      if (trades.length > 100000)
        throw Error("Limit each analysis to 100,000 trades.");
    }
    if (executions.length) {
      if (trades.length)
        throw Error(
          "Execution files and closed trades must be imported separately to avoid double counting.",
        );
      for (const t of positions(executions)) trades.push(t);
    }
    if (new Set(trades.map((t) => t.currency)).size !== 1)
      throw Error("Import a single currency per analysis.");
    db = new duck.AsyncDuckDB(new duck.VoidLogger(), new Worker(script));
    await db.instantiate(binary);
    const conn = await db.connect();
    // Only generated numeric indices and UTC times go into the in-memory database.
    await db.registerFileText(
      "times.csv",
      "idx,stamp\n" +
        trades.map((t, i) => i + "," + Date.parse(t.date)).join("\n"),
    );
    const ordered = await conn.query(
      "SELECT idx FROM read_csv('times.csv', header=true,columns={'idx':'INTEGER','stamp':'BIGINT'}) ORDER BY stamp, idx",
    );
    const result = Array.from(
      ordered.getChildAt(0)!.toArray() as Int32Array,
      (i) => trades[i],
    );
    await conn.close();
    postMessage({ result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    postMessage({
      error:
        /^(Execution |Check file|Check row|Missing |No closed|Limit each|Import a single|Invalid CSV)/.test(
          msg,
        )
          ? msg
          : "Unable to read this file. Check the template and try again.",
    });
  } finally {
    await db?.terminate();
  }
};
