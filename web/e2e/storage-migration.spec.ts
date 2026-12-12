import { expect, test } from "@playwright/test";

test("moves legacy preferences before rendering the journal", async ({ page }) => {
  const legacy = ["obsidian", "ledger.colorBlind"].join("-");
  await page.addInitScript((key) => localStorage.setItem(key, "true"), legacy);

  await page.goto("/");
  await expect(page).toHaveTitle("Dashboard · Trade Ledger");
  await expect(page.getByRole("img", { name: "Trade Ledger" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-cb", "true");
  expect(await page.evaluate(() => localStorage.getItem("ledger.colorBlind"))).toBe("true");
  expect(await page.evaluate((key) => localStorage.getItem(key), legacy)).toBeNull();
});
