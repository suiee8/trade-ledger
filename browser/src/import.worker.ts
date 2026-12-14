import { isFills, positions } from "./fills.ts";
import { parse, csv, type Trade } from "./analysis.ts";

self.onmessage = async ({
  data,
}: {
  data: { files: File[]; maps: string[][]; manual: boolean };
}) => {
  const { files, maps, manual } = data;
  try {
    const trades: Trade[] = [];
    const executions: unknown[][][] = [];
    for (const [fileIndex, file] of files.entries()) {
      const rows = /\.xlsx$/i.test(file.name)
        ? await (
            await import("read-excel-file/web-worker")
          ).readSheet(await file.arrayBuffer())
        : csv(await file.text());
      if (isFills(rows)) executions.push(rows);
      else {
        const match = maps[fileIndex];
        const headers = rows[0]?.slice();
        const offer = (error: string) =>
          postMessage({
            error,
            file: fileIndex,
            headers: headers.map((v) => String(v ?? "").slice(0, 120)),
            example: rows[1].map((v) => String(v ?? "").slice(0, 100)),
          });
        const canMap =
          /[.]csv$/i.test(file.name) &&
          rows.length > 1 &&
          rows[0].length <= 200;
        if (manual && canMap && !match) return offer("");
        if (match) rows[0] = match;
        try {
          for (const t of parse(rows)) trades.push(t);
        } catch (e) {
          if (
            canMap &&
            e instanceof Error &&
            /^(Missing |Check row)/.test(e.message)
          )
            return offer(e.message);
          throw e;
        }
      }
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
    // Both parsers emit UTC ISO timestamps. Stable sort preserves file order on ties.
    trades.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    postMessage({ result: trades });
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
  }
};
