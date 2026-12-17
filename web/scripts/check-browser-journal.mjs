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
    // The production response must render the real homepage before JS arrives.
    const initial = await b.newPage({ javaScriptEnabled: false });
    await initial.goto(url);
    for (const width of [390, 1440]) {
      await initial.setViewportSize({ width, height: 844 });
      assert(await initial.locator(".intro h1").isVisible());
      assert(await initial.getByRole("button", { name: "Import trades", exact: true }).isVisible());
    }
    await initial.close();
    // Hold back hydration to catch late waves, font swaps and missing charts.
    for (const width of [390, 1440]) {
      const page = await b.newPage({
        viewport: { width, height: 844 }, hasTouch: width < 800, reducedMotion: "reduce",
      });
      let resume;
      const gate = new Promise(resolve => { resume = resolve; });
      await page.route("**/assets/index-*.js", async route => {
        await gate;
        await route.continue();
      });
      const snapshot = () => page.evaluate(async () => {
        const { document } = globalThis;
        await document.fonts.ready;
        const wave = document.querySelector(".tidal-field canvas");
        return {
          size: wave.width,
          heading: document.querySelector(".intro h1").getBoundingClientRect().toJSON(),
          fonts: [...document.fonts].filter(f => f.status === "loaded").map(f => f.family).sort(),
        };
      });
      await page.goto(url, { waitUntil: "commit" });
      await page.locator(".tour-stats").waitFor();
      const first = await snapshot();
      resume();
      assert(first.size > 300);
      assert(first.fonts.includes("DM Sans") && first.fonts.includes("Source Serif 4"));
      await page.waitForLoadState("networkidle");
      assert.deepEqual(await snapshot(), first);
      assert.equal(await page.locator(".intro-art").isVisible(), width === 390);
      assert.equal(await page.locator(".motion-toggle").isVisible(), false);
      const artwork = await page.evaluate(() =>
        globalThis.performance.getEntriesByType("resource").some(r => r.name.endsWith("/glass-candles.webp")),
      );
      assert.equal(artwork, width === 390);
      await page.close();
    }
    // Use a real touch event stream for the mobile controls and inspect the
    // existing sign-in destination without leaving the journal.
    const phone = await b.newPage({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "no-preference",
    });
    await phone.route("**/api/auth/status", r => r.fulfill({json: {enabled: true, signed: false}}));
    await phone.goto(url);
    await phone.locator("a.sign-in").waitFor();
    assert.equal(await phone.locator("a.sign-in").getAttribute("href"), "/api/auth/login");
    await phone.getByRole("button", {name: "Pause animation"}).tap();
    assert(await phone.locator(".market-depth").evaluate(el => {
      const motion = el.getAnimations({subtree:true});
      return motion.length > 0 && motion.every(a => a.playState === "paused");
    }));
    await phone.getByRole("button", {name: "Play animation"}).tap();
    await phone.setViewportSize({width:844, height:390});
    assert(await phone.locator(".mobile-dock").isVisible());
    await phone.locator(".mobile-dock").getByText("Trades").tap();
    await phone.getByText("Explore 1,000 sample trades", {exact:true}).tap();
    await phone.locator(".trade-list").waitFor();
    await phone.setViewportSize({width:390,height:844});
    await phone.locator(".mobile-dock").getByText("Analytics").tap();
    const chart = phone.locator(".primary-chart input[type=range]");
    await chart.scrollIntoViewIfNeeded();
    await chart.tap();
    await phone.locator(".primary-chart .probe output").waitFor();
    assert(Math.abs(Number(await chart.inputValue()) - 500) < 10);
    await phone.getByRole("button", { name: "Filters", exact: true }).tap();
    await phone.getByLabel("Market", {exact:true}).selectOption("AAPL");
    await phone.locator(".report-filter-toggle").tap();
    assert.match(await phone.locator(".active-filters").innerText(), /AAPL/);
    const filteredDownload = phone.waitForEvent("download");
    await phone.getByRole("button", { name: "Export report" }).tap();
    assert.equal((await filteredDownload).suggestedFilename(), "trade-ledger-report.json");
    await phone.getByRole("button", { name: "Reset filters" }).tap();
    await phone.close();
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
    const success = p.getByRole("status").filter({ hasText: "Import successful" });
    await success.waitFor();
    console.log("xlsx passed");
    await input.setInputFiles({
      name: "bad.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("abc,def\n1,2"),
    });
    await p.getByRole("alert").waitFor();
    assert.equal(await success.count(), 0);
    await text("33.75");
    console.log("rejected invalid replacement");
    await input.setInputFiles({
      name: "custom.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("Product,Closed at,Result\nTEST,2026-03-02,42.12"),
    });
    for (const [name, field] of [["Product","symbol"],["Closed at","exit_time"],["Result","net_pnl"]]) {
      await p.getByLabel("Match " + name, {exact:true}).selectOption(field);
    }
    await click("Apply and analyze");
    await text("42.12");
    await input.setInputFiles("../browser/public/template.csv");
    await text("10.90");
    assert.match(await success.innerText(), /3 trades/);
    await click("Dismiss import notification");
    assert.equal(await success.count(), 0);
    assert(!(await p.locator("body").innerText()).includes("TESTXLS"));
    await click("Trades");
    await p.getByRole("cell", { name: "AAPL" }).waitFor();
    await p.locator(".trade-strip button").first().click();
    assert(
      await p.locator("#close-0").evaluate((row) => row === row.ownerDocument.activeElement),
    );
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
    assert.equal(await success.count(), 0);
    await text("Monte Carlo fan");
    for (const escape of [false,true]) {
      await click("Coach");
      await text("Review your results");
      if (escape) await p.keyboard.press("Escape");
      else await click("Close");
      await p.locator(".agent-panel").waitFor({state:"detached",timeout:3000});
    }
    await click("Drawdown");
    await click("Timing");
    await p.locator(".report-index [aria-current]").filter({ hasText: "Timing" }).waitFor();
    assert.equal(await p.locator(".heat button").count(), 42);
    await click("Breakdowns");
    await p.locator(".report-index [aria-current]").filter({ hasText: "Breakdowns" }).waitFor();
    await p.getByLabel("Group trades by").selectOption({ label: "Holding time" });
    await p.locator(".segment-list summary").first().click();
    assert(await p.locator(".segment-list details[open] .trade-fields").isVisible());
    await p.getByLabel("Min P&L", { exact: true }).fill("0.01");
    await click("View 485 trades");
    await text("P&L selection · 485 trades");
    await click("Clear selection");
    await p.locator(".trade-strip button").first().click();
    assert(await p.locator(".trade-list details[open]").getByText("Quantity").isVisible());
    await click("Next");
    assert.equal(await p.locator(".trade-list details[open]").count(), 0);
    await click("More");
    await click("Behavior");
    await text("Discipline score");
    await click("After a loss");
    await text("After a loss · 514 trades");
    await click("Clear selection");
    await click("More");
    await click("Simulator");
    await p.getByLabel("Most trades per day").fill("1");
    await text("3,393.07");
    await p.getByText(/1,000 paired bootstrap samples/).waitFor();
    await click("Reset rules");
    await text("5,083.08");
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
