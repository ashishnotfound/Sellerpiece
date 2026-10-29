import { expect, it } from "vitest";
import { createFixture } from "../src/domain/fixtures";
import { inventoryObservation } from "../src/domain/inventory-observations";
it("accepts explicit zero snapshots and rejects missing or mismatched inventory bindings", () => {
  const p = createFixture().products[0];
  const account = {
    sellerId: "OWNERSELLER",
    marketplace: p.marketplace,
    revision: "1",
  };
  const observation = {
    quantity: 0,
    source: "listings-fulfillmentAvailability" as const,
    channel: "DEFAULT" as const,
    sellerId: "OWNERSELLER",
    marketplace: p.marketplace,
    marketplaceId: "A21TJRUUN4KGV",
    sku: p.sku,
    asin: p.asin,
    endpoint: "/listings/2021-08-01/items/OWNERSELLER",
    observedAt: "2026-10-29T00:00:00Z",
    requestId: "req",
  };
  expect(
    inventoryObservation({ ...p, amazonFbm: observation }, "amazonFbm", account)
      ?.quantity,
  ).toBe(0);
  expect(inventoryObservation(p, "amazonFbm", account)).toBeUndefined();
  expect(
    inventoryObservation(
      { ...p, amazonFbm: observation },
      "amazonFbm",
      undefined,
    ),
  ).toBeUndefined();
  for (const patch of [
    { sku: "foreign" },
    { marketplace: "foreign" },
    { sellerId: "OTHERSELLER" },
    { marketplaceId: "ATVPDKIKX0DER" },
    { asin: "foreign" },
    { quantity: -1 },
    { quantity: Number.NaN },
    { observedAt: "invalid" },
    { source: "fba-inventory" as const },
    { channel: "AMAZON" as const },
  ])
    expect(
      inventoryObservation(
        { ...p, amazonFbm: { ...observation, ...patch } },
        "amazonFbm",
        account,
      ),
    ).toBeUndefined();
});
