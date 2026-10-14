import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("public homepage and feature readiness are clear", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Know your numbers/ }),
  ).toBeVisible();
  await expect(
    page.getByText("Sample figures, not connected seller data."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Features", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Amazon connections are under review" }),
  ).toBeVisible();
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
});
test("signup validates matching passwords without creating an account", async ({
  page,
}) => {
  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Private tester");
  await page.getByLabel("Email address").fill("tester@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("a-long-test-password");
  await page.getByLabel("Confirm password").fill("a-different-password");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toHaveText("Passwords must match");
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
});
test("protected route and recovery pages handle signed-out visitors", async ({
  page,
}) => {
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: "Sign in to continue" }),
  ).toBeVisible();
  await page.goto("/verify-email");
  await expect(page.getByText(/Open the verification link/)).toBeVisible();
  await page.goto("/forgot-password");
  await expect(page.getByLabel("Email address")).toBeVisible();
  await page.goto("/reset-password");
  await expect(page.getByLabel("Confirm password")).toBeVisible();
});
test("public pages fit mobile viewports", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "/",
    "/features",
    "/login",
    "/signup",
    "/privacy",
    "/terms",
    "/support",
  ]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});
