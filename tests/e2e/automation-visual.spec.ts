import { test, expect } from "@playwright/test";
import { createFixture } from "../../src/domain/fixtures";
import { mkdir } from "node:fs/promises";
test("repricer and PPC workflows remain usable during the SellerPiece shell redesign", async ({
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
    // Brand and navigation changed intentionally; capture fresh review images
    // without comparing to obsolete Sellerboard-inspired pixel baselines.
    await mkdir("artifacts/screenshots", { recursive: true });
    await page.screenshot({
      path: "artifacts/screenshots/precision-shell-" + route.toLowerCase().replaceAll(" ", "-") + ".png",
      fullPage: true,
    });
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
