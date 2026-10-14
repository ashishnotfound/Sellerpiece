import { test, expect } from "@playwright/test";
import { createFixture } from "../../src/domain/fixtures";
test("reviewed repricer and PPC empty-state layouts remain stable", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-10-14T07:00:00Z"));
  await page.route("**/api/fixture/workspace", async (route) =>
    route.fulfill({ json: createFixture() }),
  );
  for (const route of ["Repricer", "PPC Manager", "PPC Automation"]) {
    await page.goto("/#" + route);
    await expect(
      page.getByRole("heading", { name: route, exact: true }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(
      route.toLowerCase().replaceAll(" ", "-") + ".png",
      { fullPage: true },
    );
    await page.setViewportSize({ width: 320, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth + 1,
        ),
      )
      .toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
  }
});
