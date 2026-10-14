import { test, expect } from "@playwright/test";
test("dashboard tile and chart screenshots remain stable", async ({ page }) => {
  await page.goto("/demo");
  await expect(
    page.getByRole("heading", { name: "Dashboard", exact: true }),
  ).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("dashboard-tiles.png", {
    fullPage: true,
  });
  await page.getByRole("button", { name: "Chart", exact: true }).click();
  await expect(page.getByLabel("Chart metric")).toBeVisible();
  await expect(page).toHaveScreenshot("dashboard-chart.png", {
    fullPage: true,
  });
});
