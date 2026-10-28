import { test, expect } from "@playwright/test";

const account = {
  email: "owner@example.test",
  userId: "owner",
  full_name: "Owner",
  approval: "approved",
  onboarding_completed: true,
  default_workspace: "owner-workspace",
  workspaces: [],
};
test("email callback exchanges a code automatically exactly once", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/auth/exchange", async (route) => {
    calls++;
    expect(route.request().postDataJSON()).toEqual({
      code: "browser-test-confirmation-code",
    });
    await route.fulfill({ json: { next: "/onboarding" } });
  });
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ json: { ...account, onboarding_completed: false } }),
  );
  await page.goto("/verify-email?code=browser-test-confirmation-code");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(
    page.getByRole("heading", { name: "Make this workspace yours" }),
  ).toBeVisible();
  expect(calls).toBe(1);
});
test("completed onboarding redirects returning users to their dashboard", async ({
  page,
}) => {
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ json: account }),
  );
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/app$/);
});
