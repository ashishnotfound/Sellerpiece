import { performance } from "node:perf_hooks";
import { createFixture } from "../src/domain/fixtures";
import { productAnalytics } from "../src/domain/finance";
import type { Workspace } from "../src/domain/types";

for (const count of [100, 500, 1000]) {
  const fixture = createFixture();
  const template = fixture.products[0];
  const workspace: Workspace = {
    ...fixture,
    products: [],
    orders: [],
    events: [],
    expenses: [],
    costPeriods: [],
  };
  for (let i = 0; i < count; i++) {
    const productId = `audit-${i}`;
    const orderId = `order-${i}:line`;
    workspace.products.push({ ...template, id: productId, sku: productId });
    workspace.orders.push({
      id: orderId,
      productId,
      date: "2026-10-05",
      marketplace: "IN",
      currency: "INR",
      units: 1,
      sales: 1000,
      status: "Shipped",
      fulfillment: "FBA",
      payment: "Prepaid",
    });
    for (const [kind, amount] of [
      ["sale", 1000],
      ["cogs", 400],
    ] as const)
      workspace.events.push({
        id: `${orderId}:${kind}`,
        tenantId: workspace.tenantId,
        marketplace: "IN",
        currency: "INR",
        date: "2026-10-05",
        kind,
        amount,
        productId,
        orderId,
        status: "actual",
        componentKey: `${orderId}:${kind}`,
        source: "audit",
      });
  }
  const filter = {
    start: "2026-10-01",
    end: "2026-10-13",
    currency: "INR" as const,
    marketplace: "IN",
    search: "",
  };
  const start = performance.now();
  const rows = productAnalytics(workspace, filter);
  console.log(
    JSON.stringify({
      count,
      rows: rows.length,
      events: workspace.events.length,
      ms: +(performance.now() - start).toFixed(2),
    }),
  );
}
