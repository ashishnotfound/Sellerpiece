import { test, expect } from "@playwright/test";
test("private staging clearly identifies unavailable resident workers without pretending jobs run", async ({
  page,
}) => {
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: {
        mode: "fixture",
        supabaseUrl: null,
        publishableKey: null,
        staging: true,
      },
    }),
  );
  await page.goto("/#Dashboard");
  await expect(
    page.getByRole("status").filter({ hasText: "Private staging" }),
  ).toContainText("Background recommendation and bulk workers are unavailable");
});
