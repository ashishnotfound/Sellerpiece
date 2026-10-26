/** Built assets + complete createApp middleware, synthetic fixture, no workers. */
import assert from "node:assert/strict";
import express from "express";
import path from "node:path";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
process.env.APP_MODE = "fixture";
process.env.SUPABASE_URL = "http://127.0.0.1:1";
process.env.SUPABASE_PUBLISHABLE_KEY = "synthetic-unused";
// No private environment file is loaded, and server fetch cannot leave loopback.
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  assert.equal(
    url.hostname,
    "127.0.0.1",
    "Smoke cannot call external services",
  );
  return originalFetch(input, init);
};
const { createApp } = await import("../server/app");
const { FixtureStore } = await import("../server/store");
await mkdir(".testdata", { recursive: true });
const directory = await mkdtemp(path.resolve(".testdata/r31-smoke-"));
const app = createApp(new FixtureStore(path.join(directory, "workspace.json")));
app.use(express.static(path.resolve("dist")));
app.get(/^(?!\/api\/).*/, (_req, res) =>
  res.sendFile(path.resolve("dist/index.html")),
);
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
process.env.APP_URL = base;
const browser = await chromium.launch();
const errors: string[] = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  await context.route("**/*", (route) => {
    assert.equal(
      new URL(route.request().url()).origin,
      base,
      "Browser cannot leave smoke server",
    );
    return route.continue();
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const routes = [
    "Dashboard",
    "Repricer",
    "PPC Manager",
    "PPC Automation",
    "Cashflow",
    "Reports",
  ];
  for (const route of routes) {
    const response = await page.goto(
      base + "/demo/#" + encodeURIComponent(route),
    );
    if (response) {
      assert.equal(response.status(), 200);
      assert.ok(response.headers()["content-security-policy"]);
    }
    await page.getByRole("heading", { name: route, exact: true }).waitFor();
  }
  const health = await (await fetch(base + "/api/health")).json();
  assert.equal(health.mode, "fixture");
  assert.deepEqual(errors, []);
  await mkdir("reports", { recursive: true });
  await writeFile(
    process.argv[2] ?? "reports/r31-built-smoke.json",
    JSON.stringify(
      {
        recordedAt: new Date().toISOString(),
        scope:
          "Built Vite assets + createApp fixture middleware; no background worker or cloud/provider call",
        routes,
        health,
        browserErrors: errors,
        limits: [
          "Does not qualify normalized managed Auth/PostgREST or cloud performance",
        ],
        passed: true,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    JSON.stringify({
      passed: true,
      routes: routes.length,
      browserErrors: errors.length,
    }),
  );
} finally {
  await browser.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
