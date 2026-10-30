import { test, expect } from "@playwright/test";

test("signup explains access requirements when public configuration is unavailable", async ({
  page,
}) => {
  await page.route("**/api/config", (route) =>
    route.fulfill({ status: 503, json: { error: "Temporarily unavailable" } }),
  );
  await page.goto("/signup");
  await expect(page.getByRole("note")).toContainText(
    "Registration access requirements could not be checked",
  );
  await expect(page.getByRole("note")).toContainText("requires an invitation");
  await expect(
    page.getByRole("button", { name: "Create account", exact: true }),
  ).toBeEnabled();
});

test("invitation-only signup explains denied access and origin failures without losing form values", async ({
  page,
}) => {
  await page.route("**/api/config", (route) =>
    route.fulfill({
      json: {
        mode: "live",
        staging: true,
        supabaseUrl: null,
        publishableKey: null,
      },
    }),
  );
  await page.goto("/signup");
  await expect(page.getByRole("note")).toContainText("Invitation-only staging");
  await expect(page.getByRole("note")).toContainText("exact email address");
  await page.getByLabel("Full name").fill("Invited tester");
  await page.getByLabel("Email address").fill("not-invited@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("a-long-test-password");
  await page.getByLabel("Confirm password").fill("a-long-test-password");
  await page.getByRole("checkbox").check();
  await page.route("**/api/auth/signup", (route) =>
    route.fulfill({
      status: 403,
      json: {
        code: "STAGING_EMAIL_NOT_ADMITTED",
        error:
          "Private staging is invitation-only. This email is not admitted. Ask the workspace owner to authorize your exact email address before registering.",
      },
    }),
  );
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "This email is not admitted",
  );
  await expect(page.getByLabel("Email address")).toHaveValue(
    "not-invited@example.test",
  );
  await expect(page).toHaveURL(/\/signup$/);
  await page.route("**/api/auth/signup", (route) =>
    route.fulfill({
      status: 403,
      json: {
        code: "ORIGIN_NOT_ALLOWED",
        error:
          "Origin not allowed. Open the official SellerPiece link and try again.",
      },
    }),
  );
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "official SellerPiece link",
  );
});
