import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { createApp } from "../server/app";
import { serviceClient } from "../server/supabase";
import { parseSession, writeSession } from "../server/sessions";
import type { Response } from "express";
import { defaultAutomation } from "../src/domain/automation";
import express from "express";
import path from "node:path";
import { chromium, expect } from "@playwright/test";
const project = "owrztiubkhgfnsyiczzi";
assert.equal(process.env.SUPABASE_URL, `https://${project}.supabase.co`);
process.env.APP_MODE = "live";
const admin = serviceClient(),
  users: string[] = [],
  checks: string[] = [];
const app = createApp();
app.use(express.static(path.resolve("dist")));
app.get("/{*path}", (_req, res) =>
  res.sendFile(path.resolve("dist/index.html")),
);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((r) => server.once("listening", r));
const address = server.address();
assert(address && typeof address !== "string");
const base = `http://127.0.0.1:${address.port}`;
process.env.APP_URL = base;
async function api(
  path: string,
  body?: unknown,
  cookie?: string,
  tenant?: string,
) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(tenant ? { "X-Tenant-ID": tenant } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}
function sealed(tokens: NonNullable<ReturnType<typeof parseSession>>) {
  let cookie = "";
  writeSession(
    {
      cookie: (name: string, value: string) => {
        cookie = `${name}=${encodeURIComponent(value)}`;
      },
    } as unknown as Response,
    tokens,
  );
  return cookie;
}
const password = randomBytes(24).toString("base64url");
async function signup() {
  const email = `ledgerboard-test-${randomUUID()}@example.com`;
  const link = await admin.auth.admin.generateLink({
    type: "signup",
    email,
    password,
    options: { data: { full_name: "Integration tester" } },
  });
  assert(!link.error, "Admin signup link generation failed");
  users.push(link.data.user.id);
  const verified = await api("/api/auth/confirm", {
    tokenHash: link.data.properties.hashed_token,
    type: "email",
  });
  assert.equal(verified.status, 200);
  assert(verified.cookie);
  return { email, user: link.data.user.id, cookie: verified.cookie };
}
try {
  const a = await signup(),
    b = await signup();
  checks.push(
    "Real Auth signup trigger and email OTP verification for two reserved test identities (no email delivered)",
  );
  const pending = await api("/api/account/session", undefined, a.cookie);
  assert.equal(pending.status, 200);
  assert.equal(pending.data.approval, "pending");
  assert.equal(
    (await api("/api/live/workspace", undefined, a.cookie)).status,
    403,
  );
  checks.push("Pending approval blocks seller data");
  const approved = await admin
    .from("account_profiles")
    .update({ approval: "approved" })
    .in("user_id", users);
  assert(!approved.error);
  const accountA = await api("/api/account/session", undefined, a.cookie),
    accountB = await api("/api/account/session", undefined, b.cookie);
  const tenantA = accountA.data.default_workspace,
    tenantB = accountB.data.default_workspace;
  assert.notEqual(tenantA, tenantB);
  const empty = await api("/api/live/workspace", undefined, a.cookie);
  assert.equal(empty.status, 200);
  assert.equal(empty.data.products.length, 0);
  assert.equal(empty.data.orders.length, 0);
  checks.push("Independent empty owned workspaces");
  assert.equal(
    (
      await api(
        "/api/account/onboarding",
        {
          businessName: "Cloud verification",
          country: "IN",
          currency: "INR",
          timezone: "Asia/Calcutta",
        },
        a.cookie,
      )
    ).status,
    200,
  );
  checks.push("Workspace onboarding persisted");
  const day = new Date().toISOString().slice(0, 10);
  const product = {
    id: "integration-product",
    sku: "TEST-SKU",
    asin: "B000TEST01",
    name: "Integration product",
    category: "Testing",
    color: "#337755",
    marketplace: "IN",
    currency: "INR",
    price: 10000,
    cost: 4000,
    stock: 10,
    inbound: 0,
    leadDays: 7,
    safetyDays: 3,
    tags: [],
    group: "Testing",
  };
  const order = {
    id: "integration-order",
    productId: product.id,
    date: day,
    marketplace: "IN",
    currency: "INR",
    units: 1,
    sales: 10000,
    status: "Shipped",
    fulfillment: "FBA",
    payment: "Prepaid",
  };
  const event = {
    id: "integration-sale",
    productId: product.id,
    orderId: order.id,
    date: day,
    marketplace: "IN",
    currency: "INR",
    kind: "sale",
    amount: 10000,
    status: "actual",
    componentKey: "sale:integration-order",
  };
  const imported = await api(
    "/api/live/imports",
    { products: [product], orders: [order], events: [event] },
    a.cookie,
  );
  assert.equal(imported.status, 201);
  assert.equal(imported.data.products.length, 1);
  assert.equal(
    (
      await api(
        "/api/live/imports",
        { products: [product], orders: [order], events: [event] },
        a.cookie,
      )
    ).status,
    201,
  );
  const persisted = await api("/api/live/workspace", undefined, a.cookie);
  assert.equal(persisted.data.orders.length, 1);
  assert.equal(persisted.data.events.length, 2);
  const rawEvents = await admin
    .from("financial_events")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantA);
  assert.equal(rawEvents.count, 3);
  checks.push(
    "Idempotent product, order, financial event and effective cost persistence",
  );
  const profile = {
    enabled: true,
    priority: 10,
    scope: { kind: "All", value: "" },
    strategy: "Maximize profit",
    minProfit: 500,
    marginBps: 1000,
    adjustment: 100,
    maxMoveBps: 1000,
    cooldownMinutes: 60,
    dailyLimit: 5,
    staleMinutes: 60,
    lookbackDays: 14,
    lowVelocity: 1,
    highVelocity: 10,
    fulfillment: "Any",
    increaseWithoutCompetition: false,
    startHour: 0,
    endHour: 24,
    currency: "INR",
    id: "cloud-profile",
    name: "Cloud profile",
    minPrice: 6000,
    maxPrice: 15000,
  };
  const profileResult = await api(
    "/api/live/automation/actions",
    { type: "rule", rule: profile },
    a.cookie,
  );
  assert.equal(
    profileResult.status,
    200,
    JSON.stringify(profileResult.data.details ?? profileResult.data.error),
  );
  assert.equal(
    (
      await api(
        "/api/live/automation/actions",
        {
          type: "assignment",
          productIds: [product.id],
          ruleIds: [profile.id],
          enabled: false,
          enrolled: true,
        },
        a.cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await api(
        "/api/live/automation/actions",
        {
          type: "listingBounds",
          productId: product.id,
          minPrice: 6500,
          maxPrice: 14000,
        },
        a.cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await api(
        "/api/live/automation/actions",
        {
          type: "protection",
          scope: { kind: "SKU", value: product.sku },
          protected: true,
        },
        a.cookie,
      )
    ).status,
    200,
  );
  const rule = {
    enabled: true,
    priority: 10,
    targetAcosBps: 2000,
    desiredMarginBps: 1000,
    minBid: 100,
    maxBid: 3000,
    changeBps: 1000,
    minClicks: 20,
    minOrders: 2,
    minSpend: 1000,
    lookbackDays: 14,
    cooldownMinutes: 60,
    dailyLimit: 5,
    staleMinutes: 60,
    budgetStepBps: 1000,
    id: "cloud-ppc-rule",
    campaignId: "",
    name: "Cloud PPC rule",
  };
  assert.equal(
    (
      await api(
        "/api/live/automation/actions",
        { type: "ppcRule", rule },
        a.cookie,
      )
    ).status,
    200,
  );
  const automation = await api("/api/live/workspace", undefined, a.cookie);
  assert.equal(automation.data.automation.rules[0].id, profile.id);
  assert.equal(automation.data.automation.assignments[0].enrolled, true);
  assert.equal(automation.data.automation.assignments[0].minPrice, 6500);
  assert.equal(automation.data.automation.protections.length, 1);
  assert.equal(automation.data.automation.ppcRules[0].id, rule.id);
  checks.push(
    "Repricer profile, enrollment, per-product boundaries, protection and PPC automation settings persist through canonical projections",
  );
  assert.equal(
    (
      await api(
        "/api/live/automation/actions",
        {
          type: "controls",
          module: "repricer",
          confirm: true,
          control: { ...defaultAutomation().repricer, mode: "Automatic" },
        },
        a.cookie,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await api(
        "/api/live/amazon/authorize",
        { provider: "sp", marketplace: "IN" },
        a.cookie,
      )
    ).status,
    503,
  );
  checks.push(
    "Autonomous execution and unverified Amazon authorization remain disabled",
  );
  const report = {
    name: "Cloud report",
    kind: "products",
    metrics: ["sales", "netProfit"],
    filter: {
      start: day,
      end: day,
      currency: "INR",
      marketplace: "all",
      search: "",
    },
  };
  assert.equal(
    (await api("/api/live/saved-reports", report, a.cookie)).status,
    201,
  );
  assert.equal(
    (await api("/api/live/workspace", undefined, a.cookie)).data.savedReports
      .length,
    1,
  );
  checks.push("Saved report configuration persists");
  const cross = await api("/api/live/workspace", undefined, b.cookie, tenantA);
  assert.equal(cross.status, 403);
  assert.equal(
    (await api("/api/live/workspace", undefined, b.cookie)).data.products
      .length,
    0,
  );
  const tokensA = parseSession(a.cookie, process.env.TOKEN_ENCRYPTION_KEY!)!;
  const direct = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${tokensA.access_token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  const rawCross = await direct
    .from("products")
    .select("*")
    .eq("tenant_id", tenantB);
  assert(!rawCross.error);
  assert.equal(rawCross.data.length, 0);
  const grantAttack = await direct
    .from("memberships")
    .insert({ tenant_id: tenantB, user_id: a.user, role: "owner" });
  assert(grantAttack.error);
  checks.push(
    "Cross-tenant API selection and direct database access denied; membership escalation denied",
  );
  const bad = await api(
    "/api/live/imports",
    {
      products: [{ ...product, id: "rolled-back" }],
      orders: [{ ...order, id: "bad-order", productId: "missing" }],
    },
    a.cookie,
  );
  assert.equal(bad.status, 400);
  assert.equal(
    (await api("/api/live/workspace", undefined, a.cookie)).data.products
      .length,
    1,
  );
  checks.push("Invalid batch rolls back all product and order writes");
  const pages = await api(
    "/api/live/records/orders?page=1&limit=1",
    undefined,
    a.cookie,
  );
  assert.equal(pages.data.count, 1);
  assert.equal(pages.data.rows.length, 1);
  checks.push("Server pagination and counts");
  const summary = await api(
    `/api/live/analytics/summary?start=${day}&end=${day}&currency=INR`,
    undefined,
    a.cookie,
  );
  assert.equal(summary.status, 200);
  assert.equal(summary.data.sales, 10000);
  assert.equal(summary.data.cogs, 4000);
  assert.equal(summary.data.netProfit, 6000);
  checks.push(
    "Server financial aggregation uses existing integer money engine",
  );
  const refreshed = await api(
    "/api/account/session",
    undefined,
    sealed({ ...tokensA, expires_at: 0 }),
  );
  assert.equal(refreshed.status, 200);
  assert(refreshed.cookie);
  a.cookie = refreshed.cookie;
  checks.push("Expired access token refresh persists encrypted cookie");
  const suspended = await admin
    .from("account_profiles")
    .update({ approval: "suspended" })
    .eq("user_id", a.user);
  assert(!suspended.error);
  assert.equal(
    (await api("/api/live/workspace", undefined, a.cookie)).status,
    403,
  );
  assert.equal((await direct.from("products").select("*")).data?.length, 0);
  checks.push("Suspension blocks existing sessions and direct RLS reads");
  await admin
    .from("account_profiles")
    .update({ approval: "approved" })
    .eq("user_id", a.user);
  const logout = await api("/api/auth/logout", {}, a.cookie);
  assert.equal(logout.status, 200);
  assert.equal(
    (await api("/api/account/session", undefined, a.cookie)).status,
    401,
  );
  checks.push("Logout revokes captured cookie and active database session");
  const login = await api("/api/auth/login", { email: a.email, password });
  assert.equal(login.status, 200);
  assert(login.cookie);
  assert.equal(
    (await api("/api/live/workspace", undefined, login.cookie)).data.products
      .length,
    1,
  );
  checks.push("Records persist across logout/login");
  assert.equal(
    (
      await api(
        "/api/auth/reset-password",
        { password: "new-invalid-reset-password" },
        login.cookie,
      )
    ).status,
    403,
  );
  const recovery = await admin.auth.admin.generateLink({
    type: "recovery",
    email: a.email,
  });
  assert(!recovery.error);
  const recoverySession = await api("/api/auth/confirm", {
    tokenHash: recovery.data.properties.hashed_token,
    type: "recovery",
  });
  assert.equal(recoverySession.status, 200);
  assert(recoverySession.cookie);
  assert.equal(
    (await api("/api/live/workspace", undefined, recoverySession.cookie))
      .status,
    403,
  );
  const newPassword = randomBytes(24).toString("base64url");
  assert.equal(
    (
      await api(
        "/api/auth/reset-password",
        { password: newPassword },
        recoverySession.cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (await api("/api/auth/login", { email: a.email, password })).status,
    401,
  );
  assert.equal(
    (await api("/api/auth/login", { email: a.email, password: newPassword }))
      .status,
    200,
  );
  checks.push(
    "Recovery requires verified OTP, prevents workspace access, changes password and revokes sessions",
  );
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      }),
      page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/login");
    await page.getByLabel("Email address").fill(a.email);
    await page.getByLabel("Password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    await page.goto(base + "/app#Repricer");
    await expect(
      page.getByRole("cell", {
        name: "Cloud profile Maximize profit",
        exact: true,
      }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base + "/account");
    await expect(page.getByLabel("Full name")).toHaveValue(
      "Integration tester",
    );
    await page.goto(base + "/app");
    await expect(
      page.getByRole("heading", { name: "Dashboard", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Log out", exact: true }).click();
    await expect(page).toHaveURL(base + "/login");
    assert.equal(errors.length, 0);
    checks.push(
      "Built browser login, refresh persistence, persisted repricer profile, mobile account/dashboard and logout",
    );
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify({ project, passed: checks.length, checks }));
} finally {
  for (const user of users) {
    const result = await admin.auth.admin.deleteUser(user);
    assert(!result.error, "Test account cleanup failed");
  }
  await new Promise<void>((resolve, reject) =>
    server.close((e) => (e ? reject(e) : resolve())),
  );
  await mkdir("reports", { recursive: true });
  await writeFile(
    "reports/cloud-saas-verification.json",
    JSON.stringify(
      {
        project,
        at: new Date().toISOString(),
        passed: checks.length,
        checks,
        testUsersRemoved: true,
        emailDeliveryVerified: false,
      },
      null,
      2,
    ),
  );
}
