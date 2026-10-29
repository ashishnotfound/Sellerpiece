/** Fresh, signed-out hosted browser smoke. No signup, secrets or Amazon calls. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
const base = "https://sellerpiece-r34-private-reyostore9.vercel.app";
const output = process.argv[2] ?? "reports/r40a-hosted-browser.json";
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const checks: string[] = [];
try {
  await page.goto(base + "/signup");
  await expect(
    page.getByRole("heading", { name: "Create your account", exact: true }),
  ).toBeVisible();
  assert.equal(new URL(page.url()).origin, base);
  checks.push("Signup renders without Vercel login");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Create account", exact: true }),
  ).toBeVisible();
  checks.push("Signup survives browser reload");
  for (const path of ["/onboarding", "/connect-amazon", "/app"]) {
    await page.goto(base + path);
    await expect(
      page.getByRole("heading", { name: "Sign in to continue", exact: true }),
    ).toBeVisible();
    checks.push(path + " denies signed-out entry");
  }
  assert.deepEqual(errors, []);
  await writeFile(
    output,
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed: true,
        base,
        checks,
        uncaughtPageErrors: errors,
        ownerAcceptanceVerified: false,
        liveAmazonVerified: false,
        scope:
          "Fresh signed-out browser only. No real account, inbox, session persistence/expiry or populated hosted-tenant acceptance. Native in-app browser unavailable; Playwright fallback.",
      },
      null,
      2,
    ) + "\n",
  );
  console.log("R4.0A hosted signed-out browser checks passed");
} finally {
  await context.close();
  await browser.close();
}
