import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) {
  test("owner sign-in at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let authenticated = false;
    await page.route("**/api/auth/status", route => route.fulfill({
      json: { public: true, authenticated, read_only: false },
    }));
    await page.route("**/api/auth/login", route => {
      authenticated = true;
      return route.fulfill({ status: 302, headers: { location: "http://127.0.0.1:5173/" } });
    });
    await page.goto("/?signin=denied");
    await expect(page.getByRole("alert")).toHaveText("This Google account is not allowed");
    await expect(page.getByText("Import trades", { exact: true })).toHaveCount(0);
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations.map(v => v.id)).toEqual([]);
    await page.getByRole("link", { name: "Sign in with Google" }).click();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });
}
