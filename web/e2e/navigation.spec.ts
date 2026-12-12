import { expect, test } from "@playwright/test";

test("deep links, keyboard navigation and history", async ({ page }) => {
  await page.goto("/not-a-screen");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Go to screen" });
  await dialog.getByRole("textbox").fill("privacy");
  await page.keyboard.press("Enter");
  await expect(page).toHaveTitle("Privacy · Trade Ledger");
  await page.goBack();
  await expect(page).toHaveTitle("Page not found · Trade Ledger");
  await page.goto("/settings");
  await page.getByRole("button", { name: "About", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Not financial advice");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Export redacted diagnostics")).toBeVisible();
});
