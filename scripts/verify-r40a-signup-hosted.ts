/** Signed-out staging checks only: no real signup, inbox, provider call or account mutation. */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
const base =
  process.argv[2] ?? "https://sellerpiece-r34-private-reyostore9.vercel.app";
assert.match(
  base,
  /^https:\/\/sellerpiece-(?:r34-private-reyostore9|staging-[a-z0-9]+-reyostore9-9227s-projects)\.vercel\.app$/,
);
const output = process.argv[3] ?? "reports/r40a-signup-hosted.json";
const official = "https://sellerpiece-r34-private-reyostore9.vercel.app";
const checks: { path: string; status: number; code?: string }[] = [];
async function post(path: string, body: unknown, origin = official) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const value = await response.json();
  assert.equal(response.headers.get("cache-control"), "no-store");
  return { response, value };
}
const denied = {
  email: "r40a-denied@example.invalid",
  password: "synthetic-denied-only-password",
};
// Establish denial before attempting signup: never accidentally create a synthetic account.
const login = await post("/api/auth/login", denied);
assert.equal(login.response.status, 403);
assert.equal(login.value.code, "STAGING_EMAIL_NOT_ADMITTED");
const signup = await post("/api/auth/signup", {
  ...denied,
  fullName: "Denied admission",
});
assert.equal(signup.response.status, 403);
assert.equal(signup.value.code, "STAGING_EMAIL_NOT_ADMITTED");
assert.match(signup.value.error, /invitation-only/);
assert.equal(signup.response.headers.get("set-cookie"), null);
checks.push({ path: "/api/auth/signup", status: 403, code: signup.value.code });
const wrong = await post(
  "/api/auth/signup",
  {},
  "https://foreign.example.invalid",
);
assert.equal(wrong.response.status, 403);
assert.equal(wrong.value.code, "ORIGIN_NOT_ALLOWED");
checks.push({
  path: "/api/auth/signup (incorrect origin)",
  status: 403,
  code: wrong.value.code,
});
const health = await fetch(base + "/api/health");
assert.equal(health.status, 200);
assert.equal((await health.json()).mode, "live");
const config = await (await fetch(base + "/api/config")).json();
assert.equal(config.staging, true);
assert.equal(config.supabaseUrl, "https://cmveqcqjfhwlpcgwqhks.supabase.co");
for (const path of [
  "/api/live/workspace",
  "/api/account/session",
  "/api/live/amazon/private/status",
]) {
  const r = await fetch(base + path);
  assert.equal(r.status, 401);
  checks.push({ path, status: r.status });
}
const browser = await chromium.launch();
const context = await browser.newContext();
const errors: string[] = [];
const page = await context.newPage();
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(base + "/signup");
  await expect(page.getByRole("note")).toContainText(
    "Invitation-only staging.",
  );
  await expect(page.getByRole("note")).toContainText("exact email address");
  await page.reload();
  await expect(page.getByRole("note")).toContainText(
    "Invitation-only staging.",
  );
  await mkdir("reports/r40a-signup", { recursive: true });
  await page.screenshot({
    path: "reports/r40a-signup/hosted-signup.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("note")).toBeVisible();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await context.close();
  await browser.close();
}
await writeFile(
  output,
  JSON.stringify(
    {
      at: new Date().toISOString(),
      base,
      checks,
      invitationVisibleAfterReload: true,
      mobileFits: true,
      uncaughtPageErrors: errors,
      ownerAcceptanceVerified: false,
      realInboxSignupVerified: false,
      scope:
        "Signed-out UI and explicit denied requests only. No real account creation or email dispatch.",
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Hosted signup invitation, distinct denials and signed-out access checks passed",
);
