import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { createFixture } from "../src/domain/fixtures";
import { defaultAutomation } from "../src/domain/automation";
import type { RepricingRule } from "../src/domain/automation-types";
const browser = await chromium.launch();
const results = [];
for (const count of [100, 500, 1000]) {
  const w = createFixture(),
    original = w.products[0],
    orders = w.orders.filter((o) => o.productId === original.id).slice(-10),
    events = w.events.filter(
      (e) =>
        e.productId === original.id && orders.some((o) => o.id === e.orderId),
    ),
    now = new Date().toISOString();
  w.products = Array.from({ length: count }, (_, i) => ({
    ...original,
    id: `synthetic-${i}`,
    sku: `SYNTHETIC-${i}`,
    asin: "B0SYNTHETC",
    name: `Synthetic catalog product ${i}`,
  }));
  w.orders = w.products.flatMap((p) =>
    orders.map((o) => ({ ...o, id: p.id + o.id, productId: p.id })),
  );
  w.events = w.products.flatMap((p) =>
    events.map((e) => ({
      ...e,
      id: p.id + e.id,
      productId: p.id,
      orderId: e.orderId ? p.id + e.orderId : undefined,
      componentKey: p.id + e.componentKey,
    })),
  );
  w.expenses = [];
  w.costPeriods = [];
  w.automation = defaultAutomation();
  const s = w.automation;
  const rule: RepricingRule = {
    id: "synthetic",
    name: "Synthetic benchmark profile",
    currency: "INR",
    strategy: "Maximize profit",
    enabled: true,
    priority: 10,
    scope: { kind: "All", value: "" },
    minPrice: 40000,
    maxPrice: 150000,
    minProfit: 5000,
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
    deadbandBps: 1,
  };
  s.rules = [rule];
  s.repricer.enabled = true;
  s.repricer.mode = "Recommendations";
  s.assignments = w.products.map((p) => ({
    productId: p.id,
    ruleIds: [rule.id],
    enabled: true,
    protected: false,
    initialPrice: p.price,
  }));
  s.models = w.products.map((p) => ({
    productId: p.id,
    currency: p.currency,
    feeBps: 1700,
    taxBps: 0,
    fixedFee: 0,
    shipping: 1000,
    packaging: 500,
    returns: 500,
    advertising: 0,
    confirmedAt: now,
    source: "Simulation",
  }));
  s.observations = w.products.map((p) => ({
    productId: p.id,
    id: p.id,
    observedAt: now,
    source: "Simulation",
    ownPrice: p.price,
    ownLanded: p.price,
    ownFeatured: false,
    ownFulfillment: "FBA",
    offers: [
      {
        sellerId: "synthetic",
        price: p.price - 100,
        shipping: 0,
        fulfillment: "FBA",
        featured: true,
        condition: "New",
      },
    ],
  }));
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/fixture/workspace", (route) =>
    route.fulfill({ json: w }),
  );
  const start = performance.now();
  await page.goto("http://127.0.0.1:3001/#Repricer");
  await page
    .getByRole("button", { name: "Synthetic catalog product 0", exact: true })
    .waitFor();
  const renderMs = Math.round(performance.now() - start),
    searchStart = performance.now();
  await page
    .getByPlaceholder("Search by product, SKU, ASIN or tag")
    .fill(`SYNTHETIC-${count - 1}`);
  await page
    .getByPlaceholder("Search by product, SKU, ASIN or tag")
    .press("Enter");
  await page
    .getByRole("button", {
      name: `Synthetic catalog product ${count - 1}`,
      exact: true,
    })
    .waitFor();
  results.push({
    products: count,
    orders: w.orders.length,
    financialEvents: w.events.length,
    renderMs,
    searchMs: Math.round(performance.now() - searchStart),
    errors,
  });
  await page.close();
}
await browser.close();
await mkdir("artifacts/repricer-reference", { recursive: true });
const report = {
  measuredAt: new Date().toISOString(),
  method:
    "Single local Chromium run per catalog using production assets and intercepted synthetic fixture data bounded to 10 orders per SKU. No persisted changes, live requests, concurrency or statistical performance guarantee.",
  results,
};
await writeFile(
  "artifacts/repricer-reference/catalog-performance.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report));
if (results.some((r) => r.errors.length))
  throw new Error("Synthetic catalog browser errors");
