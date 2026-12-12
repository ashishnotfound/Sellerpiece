import { test, expect } from "@playwright/test";
import { createFixture } from "../../src/domain/fixtures";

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
      emailFlow: "a".repeat(64),
      flowId: "b".repeat(32),
    });
    await route.fulfill({ json: { next: "/onboarding" } });
  });
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ json: { ...account, onboarding_completed: false } }),
  );
  await page.goto(
    `/verify-email?code=browser-test-confirmation-code&email_flow=${"a".repeat(64)}&sb_flow_id=${"b".repeat(32)}`,
  );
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
test("Amazon setup can be skipped and a refresh does not repeat account onboarding", async ({
  page,
}) => {
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ json: account }),
  );
  await page.route("**/api/live/amazon/private/status", (route) =>
    route.fulfill({
      json: { eligible: false, configured: false, connected: false },
    }),
  );
  await page.route("**/api/live/amazon/status", (route) =>
    route.fulfill({ json: { jobs: [] } }),
  );
  await page.goto("/connect-amazon");
  await expect(
    page.getByRole("heading", { name: "Connect your Amazon account" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toContainText("setup is pending");
  await page.getByRole("link", { name: /Skip for now/ }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.reload();
  await expect(page).toHaveURL(/\/app$/);
});
test("Settings sign out clears the selected workspace and removes dashboard access", async ({ page }) => {
  let signedOut = false;
  await page.route("**/api/account/session", (route) =>
    signedOut
      ? route.fulfill({ status: 401, json: { error: "Signed out" } })
      : route.fulfill({ json: account }),
  );
  await page.route("**/api/config", (route) =>
    route.fulfill({ json: { mode: "live", supabaseUrl: null, publishableKey: null } }),
  );
  await page.route("**/api/live/workspace*", (route) =>
    route.fulfill({ json: { ...createFixture(), mode: "live" } }),
  );
  await page.route("**/api/auth/logout", (route) => {
    signedOut = true;
    return route.fulfill({ json: { signedOut: true } });
  });
  await page.goto("/app#Settings");
  const sections = page.getByRole("navigation", { name: "Settings sections" });
  await expect(sections.getByRole("button", { name: "General" })).toBeVisible();
  await expect(page.getByPlaceholder("Search by product, SKU, ASIN or tag")).toHaveCount(0);
  await sections.getByRole("button", { name: "Data & accuracy" }).click();
  await expect(page.getByRole("heading", { name: "Data & accuracy" })).toBeVisible();
  await expect(sections.getByRole("link", { name: "Appearance" })).toHaveAttribute("href", "#Appearance");
  await sections.getByRole("button", { name: "General" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("ledgerboard_workspace", "previous-tenant"));
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => sessionStorage.getItem("ledgerboard_workspace"))).toBeNull();
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Sign in to continue" })).toBeVisible();
});
test("imported inventory exposes missing quantities without making reorder claims", async ({
  page,
}) => {
  const fixture = createFixture();
  const p = fixture.products[0];
  p.amazonObservedAt = "2026-10-29T00:00:00Z";
  p.amazonMissing = ["stock", "inbound", "cost"];
  await page.route("**/api/fixture/workspace**", (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.goto("/#Inventory");
  const row = page.getByRole("row").filter({ hasText: p.sku });
  await expect(row).toContainText("Snapshot only");
  await expect(row.getByRole("button", { name: /Plan order/ })).toBeDisabled();
});
test("finance-only imports suppress profitability even for existing manual catalog rows", async ({
  page,
}) => {
  const fixture = createFixture();
  fixture.quality = {
    amazonReadImports: true,
    unmappedComponents: 0,
    missingCosts: 0,
    lastSync: null,
  };
  await page.route("**/api/fixture/workspace**", (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.goto("/#Products");
  const row = page
    .getByRole("row")
    .filter({ hasText: fixture.products[0].sku });
  await expect(row).toContainText("Unavailable · reconcile sources");
});

test("merchant and FBA inventory remain distinct, timestamped snapshots after refresh", async ({
  page,
}) => {
  const fixture = createFixture();
  const p = fixture.products[0];
  fixture.repricerAccount = {
    sellerId: "OWNERSELLER",
    marketplace: p.marketplace,
    revision: "1",
  };
  p.amazonObservedAt = "2026-10-29T00:00:00Z";
  const binding = {
    sellerId: "OWNERSELLER",
    marketplace: p.marketplace,
    marketplaceId: "A21TJRUUN4KGV",
    sku: p.sku,
    asin: p.asin,
    endpoint: "source",
    observedAt: p.amazonObservedAt,
    requestId: "request",
  };
  p.amazonFbm = {
    ...binding,
    source: "listings-fulfillmentAvailability",
    channel: "DEFAULT",
    quantity: 17,
  };
  p.amazonFba = {
    ...binding,
    source: "fba-inventory",
    channel: "AMAZON",
    quantity: 0,
  };
  await page.route("**/api/fixture/workspace**", (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.goto("/#Inventory");
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(
      page.getByRole("columnheader", { name: "FBM available", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "FBA fulfillable", exact: true }),
    ).toBeVisible();
    const row = page.getByRole("row").filter({ hasText: p.sku });
    await expect(row.getByText("17", { exact: true })).toBeVisible();
    await expect(row.getByText("0", { exact: true })).toBeVisible();
    await expect(row).toContainText("DEFAULT");
    await expect(row).toContainText(p.amazonObservedAt);
    await expect(row).toContainText("Unavailable");
    await expect(
      page.getByText(/does not identify Easy Ship enrollment/),
    ).toBeVisible();
  }
});
