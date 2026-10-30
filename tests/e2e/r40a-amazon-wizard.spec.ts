import { test, expect, type Page } from "@playwright/test";
// Credential workflows never produce traces, videos or screenshots, including failures.
test.use({ trace: "off", screenshot: "off", video: "off" });
const account = {
  email: "owner@example.test",
  userId: "owner",
  full_name: "Owner",
  approval: "approved",
  onboarding_completed: true,
  default_workspace: "owner-workspace",
  workspaces: [],
};
const base = "**/api/live/amazon/private";
async function session(page: Page) {
  await page.route("**/api/account/session", (route) =>
    route.fulfill({ json: account }),
  );
}
async function fill(page: Page) {
  await page
    .getByLabel("LWA Client ID", { exact: true })
    .fill("amzn1.application-oa2-client.synthetic");
  await page
    .getByLabel("LWA Client Secret", { exact: true })
    .fill("synthetic-secret-only");
  await page
    .getByLabel("Self-authorized LWA Refresh Token", { exact: true })
    .fill("synthetic-refresh-only");
  await page
    .getByLabel("Amazon Seller ID / Merchant Token", { exact: true })
    .fill("OWNERSELLER");
}
test("owner can enter masked credentials, verify, refresh and return to a persisted connection", async ({
  page,
}) => {
  await session(page);
  let connected = false;
  await page.route(base + "/status", (route) =>
    route.fulfill({
      json: {
        eligible: true,
        configured: true,
        connected,
        marketplace: "IN",
        seller: "••••LLER",
      },
    }),
  );
  await page.route("**/api/live/amazon/status", (route) =>
    route.fulfill({ json: { jobs: [] } }),
  );
  await page.route(base + "/credentials", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(Object.keys(route.request().postDataJSON()).sort()).toEqual([
      "clientId",
      "clientSecret",
      "marketplace",
      "refreshToken",
      "sellerId",
    ]);
    connected = true;
    await route.fulfill({ json: { connected: true, readVerified: true } });
  });
  await page.goto("/connect-amazon");
  await page
    .getByRole("button", { name: "Connect Account", exact: true })
    .click();
  await fill(page);
  await expect(
    page.getByLabel("LWA Client Secret", { exact: true }),
  ).toHaveAttribute("type", "password");
  await page
    .getByRole("button", { name: "Show LWA Client Secret", exact: true })
    .click();
  await expect(
    page.getByLabel("LWA Client Secret", { exact: true }),
  ).toHaveAttribute("type", "text");
  await page
    .getByRole("button", { name: "Verify & Connect", exact: true })
    .click();
  await expect(page.getByText(/Amazon account connected · IN/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start initial sync" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Amazon account connected · IN/)).toBeVisible();
  await page.getByRole("button", { name: "Update Credentials" }).click();
  await expect(
    page.getByLabel("LWA Client Secret", { exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByLabel("Confirm your SellerPiece password"),
  ).toBeVisible();
  await expect(
    page.getByLabel(/Replace the saved connection/),
  ).not.toBeChecked();
  const storage = await page.evaluate(() => ({
    local: JSON.stringify(localStorage),
    session: JSON.stringify(sessionStorage),
  }));
  expect(JSON.stringify(storage)).not.toContain("synthetic-secret-only");
  expect(JSON.stringify(storage)).not.toContain("synthetic-refresh-only");
});
test("other users cannot open private credential setup and can skip", async ({
  page,
}) => {
  await session(page);
  await page.route(base + "/status", (route) =>
    route.fulfill({
      json: { eligible: false, configured: false, connected: false },
    }),
  );
  await page.goto("/connect-amazon");
  await expect(page.getByText(/setup is pending or restricted/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Connect Account", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: /Skip for now/ }).click();
  await expect(page).toHaveURL(/\/app$/);
});
test("verification failure is plain, clears inputs and does not show connected", async ({
  page,
}) => {
  await session(page);
  await page.route(base + "/status", (route) =>
    route.fulfill({
      json: { eligible: true, configured: true, connected: false },
    }),
  );
  await page.route("**/api/live/amazon/status", (route) =>
    route.fulfill({ json: { jobs: [] } }),
  );
  await page.route(base + "/credentials", (route) =>
    route.fulfill({
      status: 400,
      json: {
        error: "The refresh token is invalid or revoked. Self-authorize again.",
      },
    }),
  );
  await page.goto("/connect-amazon");
  await page
    .getByRole("button", { name: "Connect Account", exact: true })
    .click();
  await fill(page);
  await page
    .getByRole("button", { name: "Verify & Connect", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("invalid or revoked");
  await expect(
    page.getByLabel("LWA Client Secret", { exact: true }),
  ).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Start initial sync" }),
  ).toHaveCount(0);
});
test("browser loop saves real receipts, pauses on refresh, resumes and cancels", async ({
  page,
}) => {
  await session(page);
  let steps = 0;
  let started = false;
  const run = {
    id: "synthetic-run",
    status: "running",
    phase: "orders",
    pages: 0,
    readyAt: new Date().toISOString(),
    warnings: [],
    partial: false,
    metrics: { processed: 0, apiCalls: 0, retries: 0, throttles: 0 },
  };
  await page.route(base + "/status", (route) =>
    route.fulfill({
      json: {
        eligible: true,
        configured: true,
        connected: true,
        marketplace: "IN",
      },
    }),
  );
  await page.route("**/api/live/amazon/status", (route) =>
    route.fulfill({
      json: {
        jobs: started ? [{ id: run.id, checkpoint: { version: "r40a" } }] : [],
      },
    }),
  );
  await page.route(base + "/sync", async (route) => {
    started = true;
    await route.fulfill({ json: run });
  });
  await page.route(base + "/sync/synthetic-run", (route) =>
    route.fulfill({ json: run }),
  );
  await page.route(base + "/sync/synthetic-run/step", async (route) => {
    steps++;
    run.pages++;
    run.metrics.processed += 10;
    run.metrics.apiCalls++;
    run.readyAt = new Date(Date.now() + 60000).toISOString();
    await route.fulfill({ json: run });
  });
  await page.route(base + "/sync/synthetic-run/cancel", async (route) => {
    run.status = "failed";
    await route.fulfill({ json: run });
  });
  await page.goto("/connect-amazon");
  await page.getByRole("button", { name: "Start initial sync" }).click();
  await expect(page.getByText(/10 record operations committed/)).toBeVisible();
  await expect(page.getByText(/Amazon wait:/)).toBeVisible();
  await page.getByRole("button", { name: "Pause sync" }).click();
  await expect(page.getByRole("button", { name: "Resume sync" })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/10 record operations committed/)).toBeVisible();
  expect(steps).toBe(1);
  await page.getByRole("button", { name: "Resume sync" }).click();
  await expect(page.getByRole("button", { name: "Pause sync" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel import" }).click();
  await expect(page.getByText("Import: failed", { exact: true })).toBeVisible();
  expect(steps).toBe(1);
});
