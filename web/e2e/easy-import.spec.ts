import { resolve } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const template = resolve(process.cwd(), "public/templates/trade-ledger-template.csv");

async function openImport(page: Page) {
  await page.addInitScript(() => {
    const disable = () => { document.documentElement.dataset.shader = "off"; };
    if (document.documentElement) disable();
    else document.addEventListener("DOMContentLoaded", disable, { once: true });
    document.addEventListener("securitypolicyviolation", (event) => {
      document.documentElement.dataset.importCspViolation = event.violatedDirective;
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Import", exact: true }).click();
}

async function checkAndImport(page: Page) {
  await page.getByRole("button", { name: "Check import", exact: true }).click();
  await page.getByRole("button", { name: "Import records", exact: true }).click();
}

test("the keyboard file picker reviews the template before saving", async ({ page }) => {
  await openImport(page);
  const chooser = page.waitForEvent("filechooser", { timeout: 10_000 });
  await page.locator(".dropzone").press("Enter");
  await (await chooser).setFiles(template);
  await expect(page.getByRole("heading", { name: "trade-ledger-template.csv" })).toBeVisible();
  await expect(page.locator(".import-status")).toHaveCount(0);
  await checkAndImport(page);
  const notice = page.locator(".import-status");
  await expect(notice).toContainText("trade-ledger-template.csv");
  await expect(page.getByRole("heading", { name: "Trades", exact: true })).toBeVisible();
  await expect(page.locator(".selection-note")).toContainText("Showing trades from trade-ledger-template.csv.");
  await notice.getByRole("button", { name: "Details" }).click();
  const details = page.getByRole("dialog", { name: "Import details" });
  await expect(details).toContainText("0 rejected rows");
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-import-csp-violation");
});

test("perpetual fills can be reviewed with their detected or edited mapping", async ({ page }) => {
  await openImport(page);
  const futuresFile = {
    name: "export-trades.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,created_at,side,instrument_type,underlying,price,qty,trade_type,status\n"
      + "1,2026-01-06T10:00:00.123Z,buy,perpetual_future,DEMO,100,1,trade,confirmed\n"
      + "2,2026-01-06T10:00:00.456Z,sell,perpetual_future,DEMO,110,1,trade,confirmed\n"),
  };
  await page.getByLabel("Trade file", { exact: true }).setInputFiles(futuresFile);
  await page.getByRole("button", { name: "Check import" }).click();
  await expect(page.getByRole("status")).toContainText("2 rows read · 1 trade ready · 0 rejected rows");
  await page.getByText("Column mapping", { exact: true }).click();
  await page.getByRole("combobox", { name: "Role for instrument_type" }).selectOption("order_type");
  await expect(page.getByRole("button", { name: "Import records", exact: true })).toHaveCount(0);
  await checkAndImport(page);
  await expect(page.locator(".import-status")).toContainText("Imported 1 trade from export-trades.csv.");
  await expect(page.locator(".selection-note")).toContainText("Showing trades from export-trades.csv.");
  await expect(page.getByRole("table", { name: "Trades" })).toHaveAttribute("aria-rowcount", "1");

  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Trade file", { exact: true }).setInputFiles(futuresFile);
  await checkAndImport(page);
  await expect(page.locator(".import-status")).toContainText("1 already in the journal.");
  await expect(page.locator(".selection-note")).toContainText("Showing trades from export-trades.csv.");
  await expect(page.getByRole("table", { name: "Trades" })).toHaveAttribute("aria-rowcount", "1");
});

test("a file with unfamiliar headers can be mapped before saving", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openImport(page);
  await page.getByText("CSV layout options", { exact: true }).click();
  await page.getByLabel("Column separator").selectOption(";");
  await page.getByLabel("Header record (0 for no header)").fill("2");
  await page.getByLabel("Trade file", { exact: true }).setInputFiles({
    name: "broker-report.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Broker report\nA;B;C;D;E;F\nDEMO;2026-01-06T10:00:00Z;2026-01-06T11:00:00Z;long;2;15\n"),
  });
  await page.getByLabel("Each row is").selectOption("round_trip");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const first = page.getByRole("combobox", { name: "Role for A", exact: true });
  if (!(await first.isVisible())) await page.getByText("Column mapping", { exact: true }).click();
  for (const [column, role] of [
    ["A", "symbol"], ["B", "entry_time"], ["C", "exit_time"],
    ["D", "side"], ["E", "qty"], ["F", "net_pnl"],
  ]) {
    await page.getByRole("combobox", { name: `Role for ${column}`, exact: true }).selectOption(role);
  }
  await checkAndImport(page);
  await expect(page.locator(".import-status")).toContainText("Imported 1 trade from broker-report.csv.");
});

test("reviews every file in a batch before saving it", async ({ page }) => {
  await openImport(page);
  await page.getByLabel("Trade file", { exact: true }).setInputFiles(["first", "second"].map((id, i) => ({
    name: `${id}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from("trade_id,symbol,side,entry_time,exit_time,qty,net_pnl\n"
      + `${id},AAPL,long,2026-01-${10 + i}T10:00:00Z,2026-01-${10 + i}T11:00:00Z,5,10\n`),
  })));
  await checkAndImport(page);
  await expect(page.getByRole("heading", { name: "second.csv" })).toBeVisible();
  await checkAndImport(page);
  await expect(page.locator(".import-status")).toContainText("Imported 2 trades from 2 files.");
});

test("unsupported files and invalid rows give actionable feedback", async ({ page }) => {
  await openImport(page);
  const input = page.getByLabel("Trade file", { exact: true });
  await input.setInputFiles({ name: "unsupported.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a trade file") });
  await expect(page.getByRole("alert")).toContainText("Choose a supported file");
  await expect(page.getByRole("link", { name: "Download template" })).toBeVisible();
  await input.setInputFiles({ name: "bad-rows.csv", mimeType: "text/csv", buffer: Buffer.from(
    "trade_id,symbol,side,entry_time,exit_time,qty,net_pnl\n" +
    "bad,AAPL,long,2026-01-06T10:00:00Z,2026-01-06T11:00:00Z,bad,10\n",
  ) });
  await page.getByRole("button", { name: "Check import" }).click();
  await expect(page.getByText(/Nothing is ready to import/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Import records", exact: true })).toHaveCount(0);
});

for (const width of [1440, 390]) {
  test(`the import screen and column guide pass axe at ${width}px`, async ({ page }) => {
    await openImport(page);
    await page.setViewportSize({ width, height: 900 });
    const audit = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect((await audit()).violations.map((issue) => issue.id)).toEqual([]);
    await page.getByRole("button", { name: "Column guide" }).click();
    await expect(page.getByRole("dialog", { name: "Column guide" })).toBeVisible();
    expect((await audit()).violations.map((issue) => issue.id)).toEqual([]);
  });
}
