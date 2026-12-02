import { expect, test } from "@playwright/test";

test("wheel scrolling eases the page and leaves keyboard and reduced motion scrolling native", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 420 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Improve your analysis" })).toBeVisible();

  const root = page.locator("html");
  await expect(root).toHaveClass(/\blenis\b/);
  await page.mouse.move(450, 310);
  await page.mouse.wheel(0, 280);
  await expect(root).toHaveClass(/\blenis-smooth\b/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(root).not.toHaveClass(/\blenis-smooth\b/);

  const pageDownPrevented = page.evaluate(() => new Promise<boolean>((resolve) => {
    document.addEventListener("keydown", (event) => {
      queueMicrotask(() => resolve(event.defaultPrevented));
    }, { once: true });
  }));
  await page.keyboard.press("PageDown");
  expect(await pageDownPrevented).toBe(false);
  await expect(root).not.toHaveClass(/\blenis-smooth\b/);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(root).not.toHaveClass(/\blenis\b/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.wheel(0, 280);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});

test("the column guide scrolls independently of the page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/\blenis\b/);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByRole("button", { name: "Column guide" }).click();

  const guide = page.getByRole("dialog", { name: "Column guide" });
  const pageScroll = await page.evaluate(() => window.scrollY);
  await guide.hover();
  await page.mouse.wheel(0, 260);
  await expect.poll(() => guide.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
});
