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
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const signOut = page.getByRole("button", { name: "Sign out" });
    await expect(signOut).toBeVisible();
    let attempts = 0;
    await page.route("**/api/auth/logout", route => {
      if (++attempts === 1) return route.fulfill({ status: 503 });
      authenticated = false;
      return route.fulfill({ status: width === 390 ? 401 : 204 });
    });
    await signOut.click();
    await expect(page.getByText(/Couldn’t confirm sign-out/)).toBeVisible();
    await signOut.click();
    await expect(page.getByRole("heading", { name: "Sign in to your journal" })).toBeVisible();
    await expect(signOut).toHaveCount(0);
  });
}
