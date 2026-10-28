/** Bounded protected Preview measurement; temporary synthetic catalog, no providers. */
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { parse } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { createFixture } from "../src/domain/fixtures";
const base = "https://sellerpiece-r34-private-reyostore9.vercel.app";
const env = JSON.parse(
  await readFile(".testdata/r34-secrets/staging-env.json", "utf8"),
);
assert.equal(env.SUPABASE_URL, "https://cmveqcqjfhwlpcgwqhks.supabase.co");
const user = JSON.parse(
  await readFile(".testdata/r34-secrets/managed-identities.json", "utf8"),
)[1] as { tenant: string; email: string; password: string };
const development = parse(await readFile(".env.local", "utf8"));
assert.ok(development.VERCEL_OIDC_TOKEN);
const headers = {
  "x-vercel-trusted-oidc-idp-token": development.VERCEL_OIDC_TOKEN,
};
const service = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const prefix = "r34-profile-" + randomUUID(),
  p = createFixture().products[0];
const browser = await chromium.launch(),
  http: { ms: number; bytes: number }[] = [],
  screens: number[] = [];
try {
  const inserted = await service.from("products").insert(
    Array.from({ length: 99 }, (_, i) => ({
      tenant_id: user.tenant,
      id: prefix + "-" + i,
      marketplace: "IN",
      currency: "INR",
      data: {
        ...p,
        id: prefix + "-" + i,
        sku: "R34-PROFILE-" + i,
        name: "R34 temporary synthetic " + i,
      },
    })),
  );
  if (inserted.error) throw Error(inserted.error.message);
  const loginContext = await browser.newContext({ extraHTTPHeaders: headers });
  const login = await loginContext.request.post(base + "/api/auth/login", {
    headers: { Origin: base },
    data: { email: user.email, password: user.password },
  });
  assert.equal(login.status(), 200);
  const storageState = await loginContext.storageState();
  await loginContext.close();
  for (let trial = 0; trial < 6; trial++) {
    const context = await browser.newContext({
      extraHTTPHeaders: headers,
      storageState,
    });
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === base
        ? route.continue()
        : route.abort(),
    );
    try {
      const start = performance.now();
      const response = await context.request.get(base + "/api/live/workspace");
      assert.equal(response.status(), 200);
      const bytes = await response.body();
      assert.equal(JSON.parse(bytes.toString()).products.length, 100);
      const elapsed = performance.now() - start;
      const page = await context.newPage();
      const first = performance.now();
      await page.goto(base + "/app#Dashboard");
      await page.getByRole("navigation", { name: "Main navigation" }).waitFor();
      await page
        .locator("#main")
        .getByText("Net profit", { exact: true })
        .first()
        .waitFor();
      const ready = performance.now() - first;
      if (trial) {
        http.push({ ms: elapsed, bytes: bytes.length });
        screens.push(ready);
      }
      if (trial === 5)
        assert.equal(
          (
            await context.request.post(base + "/api/auth/logout", {
              headers: { Origin: base },
              data: {},
            })
          ).status(),
          200,
        );
    } finally {
      await context.close();
    }
  }
  const median = (x: number[]) =>
    [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)];
  await writeFile(
    "reports/r34-hosted-performance.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed: true,
        base,
        catalogSize: 100,
        otherPopulatedTenant: true,
        discardedWarmups: 1,
        samples: 5,
        http,
        firstScreenMs: screens,
        httpMedianMs: median(http.map((x) => x.ms)),
        firstScreenMedianMs: median(screens),
        scope:
          "Actual protected Vercel Preview and real managed services. Complete identity-body transfer, sequential warm HTTP and fresh browser contexts; first screen starts after login. No production throughput, long soak or memory-peak claim.",
      },
      null,
      2,
    ) + "\n",
  );
  console.log("Hosted 100-product profile passed");
} finally {
  await browser.close();
  const removed = await service
    .from("products")
    .delete()
    .eq("tenant_id", user.tenant)
    .like("id", prefix + "%");
  assert.ifError(removed.error);
}
