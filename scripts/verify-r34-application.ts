/** Real managed services through complete application HTTP/browser; no identity mocks. */
import { readFile, writeFile, mkdtemp } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import express from "express";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createApp } from "../server/app";
import { FixtureStore } from "../server/store";
import { createFixture } from "../src/domain/fixtures";
import { blankListing } from "../server/bulk-import";
import type { Workspace } from "../src/domain/types";
import { parse } from "dotenv";
const env = JSON.parse(
  await readFile(".testdata/r34-secrets/staging-env.json", "utf8"),
) as Record<string, string>;
const users = JSON.parse(
  await readFile(".testdata/r34-secrets/managed-identities.json", "utf8"),
) as { id: string; tenant: string; email: string; password: string }[];
const hosted = process.env.R34_HOSTED_BASE;
const report = hosted ? "r34-hosted-application" : "r34-managed-application";
const checks: string[] = [],
  timings: { path: string; ms: number; status: number }[] = [];
const service = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
for (let i = 0; i < users.length; i++) {
  const product = {
    ...createFixture().products[0],
    id: "r34-synthetic",
    sku: "R34-" + i,
    asin: "B00000000" + i,
    name: "R34 synthetic tenant " + i,
  };
  const result = await service
    .from("products")
    .update({ data: product })
    .eq("tenant_id", users[i].tenant)
    .eq("id", product.id);
  if (result.error) throw Error(result.error.message);
}
let server: ReturnType<express.Express["listen"]> | undefined;
let base = hosted ?? "";
if (!hosted) {
  Object.assign(process.env, env);
  const directory = await mkdtemp(path.resolve(".testdata/r34-app-"));
  const app = createApp(
    new FixtureStore(path.join(directory, "workspace.json")),
  );
  app.use(express.static(path.resolve("dist")));
  app.get(/^(?!\/api\/).*/, (_req, res) =>
    res.sendFile(path.resolve("dist/index.html")),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server!.once("listening", r));
  base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  process.env.APP_URL = base;
}
const extra: Record<string, string> = {};
if (hosted) {
  const development = parse(await readFile(".env.local", "utf8"));
  assert.ok(
    development.VERCEL_OIDC_TOKEN,
    "Refresh this project's local Vercel OIDC credential",
  );
  extra["x-vercel-trusted-oidc-idp-token"] = development.VERCEL_OIDC_TOKEN;
}
const browser = await chromium.launch();
try {
  const cookies: string[] = [];
  async function request(
    route: string,
    body?: unknown,
    which = 0,
    method = body === undefined ? "GET" : "POST",
    headers: Record<string, string> = {},
  ) {
    const started = performance.now();
    const response = await fetch(base + route, {
      method,
      headers: {
        ...extra,
        ...(cookies[which] ? { Cookie: cookies[which] } : {}),
        Origin: base,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    timings.push({
      path: route,
      ms: performance.now() - started,
      status: response.status,
    });
    return response;
  }
  for (let i = 0; i < users.length; i++) {
    const login = await request(
      "/api/auth/login",
      { email: users[i].email, password: users[i].password },
      i,
    );
    assert.equal(login.status, 200, await login.text());
    const setCookie = login.headers.get("set-cookie")!;
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    if (hosted) assert.match(setCookie, /; Secure/i);
    cookies[i] = setCookie.split(";")[0];
    const account = await request("/api/account/session", undefined, i);
    assert.equal(account.status, 200);
    assert.equal((await account.json()).default_workspace, users[i].tenant);
    const onboarding = await request(
      "/api/account/onboarding",
      {
        businessName: "R34 synthetic tenant " + i,
        currency: "INR",
        country: "IN",
        timezone: "Asia/Calcutta",
      },
      i,
    );
    assert.equal(onboarding.status, 200, await onboarding.text());
    const workspace = await request("/api/live/workspace", undefined, i);
    assert.equal(workspace.status, 200, await workspace.clone().text());
    const w = (await workspace.json()) as Workspace;
    assert.equal(w.products.length, 1);
    assert.equal(w.tenantId, users[i].tenant);
    assert.equal(
      (
        await request("/api/live/workspace", undefined, i, "GET", {
          "X-Tenant-ID": users[1 - i].tenant,
        })
      ).status,
      403,
    );
  }
  checks.push(
    "Real application password login, encrypted HttpOnly cookies, account/onboarding persistence, two independent populated workspaces and forged workspace denial",
  );
  const update = await request(
    "/api/live/products/r34-synthetic",
    { cost: 3200, effectiveDate: "2026-10-01", stock: 45 },
    0,
    "PATCH",
  );
  assert.equal(update.status, 200, await update.clone().text());
  const updated = (await update.json()) as Workspace;
  assert.equal(updated.products[0].cost, 3200);
  assert.equal(updated.products[0].stock, 45);
  const cash = {
    requestId: randomUUID(),
    name: "R34 synthetic opening",
    date: "2026-10-28",
    amount: 12345,
    currency: "INR",
    marketplace: "IN",
    direction: "In",
    category: "Opening balance",
  };
  const first = await request("/api/live/cash-entries", cash);
  assert.equal(first.status, 201, await first.clone().text());
  const again = await request("/api/live/cash-entries", cash);
  assert.equal(again.status, 200, await again.clone().text());
  assert.equal(
    (((await again.json()) as Workspace).cashEntries ?? []).filter(
      (x) => x.id === cash.requestId,
    ).length,
    1,
  );
  assert.equal(
    (
      await request("/api/live/cash-entries", {
        ...cash,
        requestId: randomUUID(),
        currency: "USD",
      })
    ).status,
    400,
  );
  const saved = await request("/api/live/saved-reports", {
    name: "R34 synthetic profitability",
    kind: "products",
    metrics: ["sales", "netProfit"],
    filter: {
      start: "2026-10-01",
      end: "2026-10-28",
      currency: "INR",
      marketplace: "IN",
      search: "",
    },
  });
  assert.equal(saved.status, 201, await saved.clone().text());
  const workspace = await request("/api/live/workspace");
  const persisted = (await workspace.json()) as Workspace;
  assert.ok(
    (persisted.savedReports ?? []).some(
      (r) => r.name === "R34 synthetic profitability",
    ),
  );
  checks.push(
    "Persistent product COGS/effective date/stock edit, integer-minor-unit cash receipt idempotency, mismatched currency rejection and saved profitability report",
  );
  const data = blankListing("IN");
  data.sku = "R34-DRAFT-" + randomUUID().slice(0, 8);
  const draftResponse = await request("/api/listings", {
    data,
    revision: 0,
    definitionId: null,
  });
  assert.equal(draftResponse.status, 201, await draftResponse.clone().text());
  const draft = (await draftResponse.json()) as {
    id: string;
    revision: number;
  };
  assert.equal((await request("/api/listings/" + draft.id)).status, 200);
  assert.equal(
    (
      await request("/api/listings/" + draft.id + "/publish", {
        revision: draft.revision,
        requestId: randomUUID(),
        confirmSku: data.sku,
      })
    ).status,
    423,
  );
  assert.equal((await request("/api/admin/status")).status, 403);
  assert.equal((await request("/api/internal/dispatch", {})).status, 503);
  assert.equal(
    (await request("/api/bulk-listings/" + randomUUID() + "/run", {})).status,
    503,
  );
  checks.push(
    "Managed listing draft save/reload; publishing, administration and both worker paths blocked",
  );
  const context = await browser.newContext({ extraHTTPHeaders: extra });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === base
      ? route.continue()
      : route.abort(),
  );
  const page = await context.newPage(),
    errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/login");
  await page.getByLabel("Email address").fill(users[0].email);
  await page.getByLabel("Password", { exact: true }).fill(users[0].password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).waitFor();
  await page
    .getByRole("status")
    .filter({ hasText: "Private staging" })
    .waitFor();
  for (const module of [
    "Products",
    "Inventory",
    "Reports",
    "Cashflow",
    "Listing Manager",
    "Local Bulk Builder",
    "Repricer",
  ]) {
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: module, exact: true })
      .click();
    await page.waitForFunction(
      () =>
        !document
          .querySelector("#main")
          ?.textContent?.includes("Loading workspace"),
    );
    assert.ok((await page.locator("#main").innerText()).length > 40);
  }
  await page.reload();
  await page.getByRole("navigation", { name: "Main navigation" }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
  checks.push(
    "Built Chromium UI signs in against real managed Auth and survives navigation/reload across seven modules without browser runtime errors",
  );
  const before = cookies[0];
  assert.equal((await request("/api/auth/logout", {})).status, 200);
  cookies[0] = before;
  assert.equal((await request("/api/account/session")).status, 401);
  checks.push("Application logout invalidates replayed encrypted cookie");
  await writeFile(
    "reports/" + report + ".json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed: true,
        scope: hosted
          ? "Actual protected hosted application and managed services"
          : "Local worker-free createApp/built Chromium through real managed Dev B services; not hosted Vercel",
        base: hosted ?? "isolated-loopback",
        checks,
        timings,
        ownerSignupEmailProven: false,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(report + " passed: " + checks.length + " groups");
} catch (error) {
  await writeFile(
    "reports/" + report + "-failed.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        checks,
        timings,
        error: error instanceof Error ? error.message : "failure",
      },
      null,
      2,
    ) + "\n",
  );
  throw error;
} finally {
  await browser.close();
  if (server) await new Promise<void>((r) => server!.close(() => r()));
}
