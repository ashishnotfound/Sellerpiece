import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

test("signup opens the branded inbox screen and resend observes cooldown", async ({
  page,
}) => {
  await page.clock.install();
  await page.route("**/api/auth/signup", (route) =>
    route.fulfill({ status: 202, json: { message: "Check your inbox" } }),
  );
  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Email tester");
  await page.getByLabel("Email address").fill("test@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("a-long-test-password");
  await page.getByLabel("Confirm password").fill("a-long-test-password");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your inbox" }),
  ).toBeVisible();
  await expect(page.getByLabel("Email address")).toHaveValue(
    "test@example.com",
  );
  await expect(
    page.getByRole("button", { name: /Resend available/ }),
  ).toBeDisabled();
  await page.clock.fastForward(61000);
  await page.route("**/api/auth/resend-verification", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      email: "test@example.com",
    });
    await route.fulfill({
      status: 202,
      json: {
        message:
          "If this address needs verification, a new link has been requested.",
        retryAfter: 60,
      },
    });
  });
  await page.getByRole("button", { name: "Resend Verification Email" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If this address needs verification",
  );
  await expect(
    page.getByRole("button", { name: /Resend available/ }),
  ).toBeDisabled();
  expect(
    (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
      .violations,
  ).toEqual([]);
});

test("verification waits for user action and handles an expired or previously used link", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/auth/confirm", (route) => {
    calls++;
    return route.fulfill({
      status: 400,
      json: {
        error:
          "This link is invalid, expired or already used. Request a new link, or log in if your email is already verified.",
      },
    });
  });
  await page.goto(
    "/verify-email?token_hash=synthetic-browser-only-hash&type=email",
  );
  await expect(page).toHaveURL(/\/verify-email$/);
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "invalid, expired or already used",
  );
  expect(calls).toBe(1);
  await expect(
    page.getByRole("link", { name: "Already verified? Log in" }),
  ).toBeVisible();
  await page.goto(
    "/reset-password?error=access_denied&error_description=untrusted",
  );
  await expect(page.getByRole("alert")).toContainText(
    "Request a new password reset email",
  );
  await expect(page).toHaveURL(/\/reset-password$/);
});

test("verification follows the server-selected onboarding destination", async ({
  page,
}) => {
  await page.route("**/api/auth/confirm", (route) =>
    route.fulfill({ status: 200, json: { next: "/onboarding" } }),
  );
  await page.route("**/api/account/session", (route) =>
    route.fulfill({
      status: 200,
      json: {
        email: "test@example.com",
        userId: "test",
        full_name: "Tester",
        approval: "approved",
        onboarding_completed: false,
        default_workspace: "test",
        workspaces: [],
      },
    }),
  );
  await page.goto(
    "/verify-email?token_hash=synthetic-browser-only-hash&type=email",
  );
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Make this workspace yours" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("all SellerLayer email templates fit mobile and desktop with accessible contrast", async ({
  page,
}, testInfo) => {
  for (const file of [
    "confirmation",
    "recovery",
    "email_change",
    "magic_link",
    "password_changed",
  ]) {
    const source = await readFile(`supabase/templates/${file}.html`, "utf8");
    const preview = source
      .replaceAll("{{ .SiteURL }}", "https://example.com")
      .replaceAll("{{ .Email }}", "preview@example.com")
      .replace(/{{\s*\.TokenHash\s*}}/g, "synthetic-rendering-placeholder")
      .replaceAll("{{ .NewEmail }}", "new-preview@example.com")
      .replaceAll(
        "{{ .ConfirmationURL }}",
        "https://example.com/verify-email?preview=true",
      );
    for (const width of [320, 600]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.setContent(preview);
      await expect(page.locator("h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      if (file === "confirmation" && width === 320)
        await page.screenshot({
          path: testInfo.outputPath("sellerlayer-confirmation-mobile.png"),
          fullPage: true,
        });
    }
  }
});
