import { expect, test } from "@playwright/test";

import { importSample } from "./helpers";

test("calendar and weekday-hour cells show their details on hover and keyboard focus", async ({ page, request }) => {
  await importSample(request);
  await page.goto("/");
  await page.getByRole("button", { name: "Analytics", exact: true }).click();

  for (const [heading, chart, populatedCell] of [
    ["P&L calendar", ".calendar", ".calendar-cell.has-trades"],
    ["Weekday and hour", ".weekday-hour", ".wh-cell:not(.is-empty)"],
  ]) {
    const panel = page.getByRole("region", { name: heading, exact: true });
    const grid = panel.locator(chart);
    const readout = panel.locator(".chart-cell-readout");
    const cell = grid.locator(populatedCell).first();
    const label = await cell.getAttribute("aria-label");
    await cell.hover();
    await expect(readout).toHaveText(label!, { timeout: 250 });
    await expect(cell).toHaveCSS("outline-width", "2px");

    await panel.getByRole("heading", { name: heading, exact: true }).hover();
    await grid.focus();
    await grid.press("ArrowRight");
    const focused = grid.locator("[data-chart-cell]:focus");
    await expect(focused).toHaveCSS("outline-width", "2px");
    await expect(readout).toHaveText((await focused.getAttribute("aria-label"))!);
  }
});

test.describe("touch chart readout", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 760 } });

  test("tapping a weekday-hour cell shows its trade summary", async ({ page, request }) => {
    await importSample(request);
    await page.goto("/");
    await page.getByRole("button", { name: "Analytics", exact: true }).click();

    const panel = page.getByRole("region", { name: "Weekday and hour", exact: true });
    const cell = panel.locator(".wh-cell:not(.is-empty)").first();
    const label = await cell.getAttribute("aria-label");
    await cell.tap();
    await expect(panel.locator(".chart-cell-readout")).toHaveText(label!, { timeout: 250 });
  });
});
