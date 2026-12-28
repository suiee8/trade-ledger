import { expect, test } from "@playwright/test";
import { importSample } from "./helpers";

test("maximum drawdown opens the exact sample interval", async ({ page, request }) => {
  await importSample(request);
  await page.goto("/");
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  await page.getByRole("button", { name: /Inspect drawdown trades/ }).click();
  await expect(page.getByText(/Showing the 177 trades behind: Maximum drawdown/)).toBeVisible();
  const table = page.getByRole("table", { name: "Trades" });
  await expect(table).toHaveAttribute("aria-rowcount", "178");
  await expect(table.locator('[aria-rowindex="2"]')).toBeVisible();
  await page.getByRole("button", { name: "Show all trades" }).click();
  await expect(table).toHaveAttribute("aria-rowcount", "1001");
});
