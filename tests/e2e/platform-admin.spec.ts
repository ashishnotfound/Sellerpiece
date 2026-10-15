import { test, expect } from "@playwright/test";
test("MFA-approved control center renders operational views on desktop and mobile", async ({
  page,
}, info) => {
  await page.route("**/api/admin/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    const snapshot = {
      asOf: "2026-10-15T12:00:00Z",
      observedFrom: null,
      timezone: "UTC",
      users: { total: 2 },
      platform: { organizations: 2 },
      traffic: { pageViews: 0 },
      api: { requests: 0 },
      database: { connected: true },
      worker: null,
      providerUsage: { costMinor: null },
      lastSuccessfulProcessing: null,
      requestLatencyMs: 1,
      deployment: "synthetic-browser-test",
      telemetry: "Synthetic browser fixture",
      amazonAuthorizationVerified: false,
      visitorTrend: [],
      registrationTrend: [],
      activeTrend: [],
      conversionTrend: [],
    };
    return r.fulfill({
      json: path.endsWith("/ai/usage")
        ? {
            policy: {
              enabled: false,
              daily_cost_micro: 10000,
              test_cost_micro: 10000,
              test_requests: 3,
            },
            workspaceLimits: [],
            requests: [],
            summary: [],
            total: 0,
          }
        : path.endsWith("/session")
          ? {
              userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              aal: "aal2",
              mfaRequired: false,
              deployment: "test",
            }
          : path.endsWith("/overview")
            ? snapshot
            : path.endsWith("/retention")
              ? { dryRun: true, automaticDeletionEnabled: false }
              : { items: [], total: 0, pageSize: 50 },
    });
  });
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "SellerPiece Control Center" }),
  ).toBeVisible();
  for (const name of [
    "User Management",
    "Visitors",
    "AI Providers",
    "Amazon API Health",
    "API Usage",
    "Background Jobs",
    "System Health",
    "Operational Reports",
    "Export History",
    "Security & Audit",
    "Retention Policy",
  ]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
  await page.screenshot({
    path: info.outputPath("admin-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("admin-mobile.png"),
    fullPage: true,
  });
});
test("platform administration denies a normal fixture seller without disclosing data", async ({
  page,
}) => {
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Owner sign-in required" }),
  ).toBeVisible();
  await expect(page.getByText("User Management", { exact: true })).toHaveCount(
    0,
  );
});
test("owner must complete authenticator verification before any platform metrics load", async ({
  page,
}) => {
  const reads: string[] = [];
  page.on("request", (r) => {
    if (
      r.url().includes("/api/admin/overview") ||
      r.url().includes("/api/admin/data/")
    )
      reads.push(r.url());
  });
  await page.route("**/api/admin/session", (r) =>
    r.fulfill({
      json: {
        userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        aal: "aal1",
        mfaRequired: true,
        deployment: "browser-test",
      },
    }),
  );
  await page.route("**/api/admin/mfa", (r) =>
    r.fulfill({ json: { factors: [] } }),
  );
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Protect platform administration" }),
  ).toBeVisible();
  expect(reads).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
