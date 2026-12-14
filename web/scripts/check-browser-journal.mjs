import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
(async () => {
  const b = await chromium.launch({
    ...(process.env.E2E_CHROMIUM_PATH
      ? { executablePath: process.env.E2E_CHROMIUM_PATH }
      : { channel: "msedge" }),
  });
  try {
    const ctx = await b.newContext(),
      p = await ctx.newPage(),
      requests = [],
      url = process.env.PREVIEW || "http://127.0.0.1:4179";
    ctx.on(
      "request",
      (r) =>
        /^https?:/.test(r.url()) &&
        requests.push([r.method(), r.url(), r.postData()]),
    );
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 220));
    });
    p.on("pageerror", (e) => console.log(e.message));
    const text = async (t) =>
      p.getByText(t, { exact: true }).first().waitFor({ timeout: 30000 });
    const click = (t) =>
      p.getByRole("button", { name: t, exact: true }).click({ timeout: 7000 });
    const input = p.locator("input[type=file]");
    await p.goto(url);
    await text("Import trades");
    await input.setInputFiles("../browser/test/trades.xlsx");
    await text("33.75");
    console.log("xlsx passed");
    await input.setInputFiles({
      name: "bad.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("abc,def\n1,2"),
    });
    await p.getByRole("alert").waitFor();
    await text("33.75");
    console.log("rejected invalid replacement");
    await input.setInputFiles("../browser/public/template.csv");
    await text("10.90");
    assert(!(await p.locator("body").innerText()).includes("TESTXLS"));
    await click("Trades");
    await p.getByRole("cell", { name: "AAPL" }).waitFor();
    await click("Behavior");
    await text("Plan followed");
    await click("Simulator");
    await p.getByLabel("Direction", { exact: true }).selectOption("Long");
    await text("14.90");
    await click("Coach");
    await text("Review your results");
    const dl = p.waitForEvent("download");
    await click("Export report");
    assert((await dl).suggestedFilename().endsWith(".json"));
    const other = await ctx.newPage();
    await other.goto(url);
    await other.getByText("Import trades", { exact: true }).waitFor();
    assert.deepEqual(
      await p.evaluate(async () => [
        localStorage.length,
        sessionStorage.length,
        (await globalThis.indexedDB.databases()).length,
        (await globalThis.caches.keys()).length,
      ]),
      [0, 0, 0, 0],
    );
    await click("Clear workspace");
    await text("Import trades");
    await input.setInputFiles([
      "../browser/public/template.csv",
      "../browser/test/trades.xlsx",
    ]);
    await text("44.65");
    await p.reload();
    await text("Import trades");
    await p.setViewportSize({ width: 390, height: 844 });
    await click("Explore 1,000 sample trades");
    await text("5,083.08");
    assert(
      await p.evaluate(
        () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
      ),
    );
    console.log(
      "requests",
      requests.length,
      "unexpected",
      requests
        .filter(
          ([m, u, d]) =>
            m !== "GET" ||
            d ||
            !u.startsWith(url) ||
            /TESTXLS|bad.csv|template.csv/.test(u),
        )
        .map((x) => x[1].split("?")[0]),
    );
    assert(
      !requests.some(
        ([m, u, d]) =>
          m !== "GET" ||
          d ||
          !u.startsWith(url) ||
          /TESTXLS|bad.csv|template.csv/.test(u),
      ),
    );
    console.log(
      "PASS replacement, filters, export, clear, storage, isolation, refresh, combined files and mobile",
    );
  } finally {
    await b.close();
  }
})();
