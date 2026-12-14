import * as duck from "@duckdb/duckdb-wasm";
import binary from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import script from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import { readSheet } from "read-excel-file/web-worker";
import { parse, csv, type Trade } from "./analysis.ts";

self.onmessage = async ({ data: files }: { data: File[] }) => {
  let db: duck.AsyncDuckDB | undefined;
  try {
    const trades: Trade[] = [];
    for (const file of files) {
      const rows = /\.xlsx$/i.test(file.name)
        ? await readSheet(await file.arrayBuffer())
        : csv(await file.text());
      for (const t of parse(rows)) trades.push(t);
      if (trades.length > 100000)
        throw Error("Limit each analysis to 100,000 trades.");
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
        /^(Check row|Missing symbol|No closed|Limit each|Import a single|Invalid CSV)/.test(
          msg,
        )
          ? msg
          : "Unable to read this file. Check the template and try again.",
    });
  } finally {
    await db?.terminate();
  }
};
