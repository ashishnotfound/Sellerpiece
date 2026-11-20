import { expect, it } from "vitest";
import { readAmazonPage } from "../server/amazon-read-page";
import { isAmazonReadImport } from "../server/amazon-import-provenance";
const run = {
  id: "job",
  tenant_id: "tenant",
  binding: {
    sellerId: "OWNERSELLER",
    marketplace: "IN" as const,
    start: "2026-10-01",
    end: "2026-10-27",
  },
  phase: "listings" as const,
  cursor: null,
  pages: 0,
};
it("keeps merchant DEFAULT stock separate from FBA and preserves request provenance", async () => {
  const page = await readAmazonPage(
    {
      get: async (path, query) => {
        expect(path).toContain("OWNERSELLER");
        expect(query.marketplaceIds).toBe("A21TJRUUN4KGV");
        expect(query.includedData).toContain("fulfillmentAvailability");
        return {
          data: {
            items: [
              {
                sku: "easy-sku",
                summaries: [
                  {
                    marketplaceId: "A21TJRUUN4KGV",
                    asin: "B000000001",
                    itemName: "Merchant item",
                  },
                ],
                fulfillmentAvailability: [
                  { fulfillmentChannelCode: "AMAZON_IN", quantity: 99 },
                  { fulfillmentChannelCode: "DEFAULT", quantity: 7 },
                ],
              },
            ],
          },
          requestId: "fbm-request",
          intervalMs: 1234,
        };
      },
    },
    run,
  );
  expect(page.products[0]).toMatchObject({
    amazonFbm: {
      quantity: 7,
      source: "listings-fulfillmentAvailability",
      channel: "DEFAULT",
      sellerId: "OWNERSELLER",
      sku: "easy-sku",
      marketplace: "IN",
      marketplaceId: "A21TJRUUN4KGV",
      requestId: "fbm-request",
      observedAt: expect.any(String),
    },
  });
  expect(page.products[0]).not.toHaveProperty("stock");
  expect(page.products[0]).not.toHaveProperty("amazonFba");
  expect(page.intervalMs).toBeGreaterThanOrEqual(1234);
});
it.each([
  undefined,
  [],
  [{ fulfillmentChannelCode: "DEFAULT" }],
  [{ fulfillmentChannelCode: "AMAZON_IN", quantity: 12 }],
  [
    { fulfillmentChannelCode: "DEFAULT", quantity: 1 },
    { fulfillmentChannelCode: "DEFAULT", quantity: 2 },
  ],
])(
  "does not fabricate merchant quantity for missing or ambiguous availability %j",
  async (availability) => {
    const page = await readAmazonPage(
      {
        get: async () => ({
          data: {
            items: [
              {
                sku: "sku",
                summaries: [{ asin: "B000000001", itemName: "Item" }],
                fulfillmentAvailability: availability,
              },
            ],
          },
          requestId: null,
          intervalMs: 0,
        }),
      },
      run,
    );
    expect(page.products[0]).not.toHaveProperty("amazonFbm");
    expect(page.products[0]).not.toHaveProperty("stock");
    expect(page.warnings.length).toBeGreaterThan(0);
  },
);
it("accepts an explicit merchant zero but never infers it from missing data or another marketplace", async () => {
  const page = await readAmazonPage(
    {
      get: async () => ({
        data: {
          items: [
            {
              sku: "zero",
              summaries: [{ asin: "B000000001", itemName: "Item" }],
              fulfillmentAvailability: [
                { fulfillmentChannelCode: "DEFAULT", quantity: 0 },
              ],
            },
            {
              sku: "foreign",
              summaries: [
                {
                  marketplaceId: "ATVPDKIKX0DER",
                  asin: "B000000002",
                  itemName: "Other market",
                },
              ],
              fulfillmentAvailability: [
                { fulfillmentChannelCode: "DEFAULT", quantity: 8 },
              ],
            },
          ],
        },
        requestId: null,
        intervalMs: 0,
      }),
    },
    run,
  );
  expect(page.products).toHaveLength(1);
  expect(page.products[0]).toMatchObject({ amazonFbm: { quantity: 0 } });
});
it("imports independent FBA available and complete inbound observations without touching saved stock", async () => {
  const page = await readAmazonPage(
    {
      get: async () => ({
        data: {
          payload: {
            inventorySummaries: [
              {
                sellerSku: "sku",
                asin: "B000000001",
                inventoryDetails: {
                  fulfillableQuantity: 3,
                  inboundWorkingQuantity: 1,
                  inboundShippedQuantity: 2,
                  inboundReceivingQuantity: 0,
                },
              },
              {
                sellerSku: "partial",
                inventoryDetails: {
                  inboundWorkingQuantity: 0,
                  inboundShippedQuantity: 0,
                  inboundReceivingQuantity: 0,
                },
              },
              {
                sellerSku: "missing",
                inventoryDetails: {
                  fulfillableQuantity: 0,
                  inboundWorkingQuantity: 2,
                },
              },
            ],
          },
        },
        requestId: "fba-request",
        intervalMs: 0,
      }),
    },
    { ...run, phase: "inventory" },
  );
  expect(page.products[0]).toMatchObject({
    amazonFba: {
      quantity: 3,
      source: "fba-inventory",
      requestId: "fba-request",
    },
    amazonFbaInbound: { quantity: 3 },
  });
  expect(page.products[1]).toMatchObject({ amazonFbaInbound: { quantity: 0 } });
  expect(page.products[1]).not.toHaveProperty("amazonFba");
  expect(page.products[2]).toMatchObject({ amazonFba: { quantity: 0 } });
  expect(page.products[2]).not.toHaveProperty("amazonFbaInbound");
  for (const product of page.products) {
    expect(product).not.toHaveProperty("stock");
    expect(product).not.toHaveProperty("inbound");
    expect(product).not.toHaveProperty("amazonFbm");
  }
});
it("imports listings without orders and marks unsupported values missing", async () => {
  let query: Record<string, string> = {};
  const page = await readAmazonPage(
    {
      get: async (_path, q) => {
        query = q;
        return {
          data: {
            items: [
              {
                sku: "new-sku",
                summaries: [{ asin: "B000000001", itemName: "Imported title" }],
              },
            ],
            pagination: { nextToken: "next" },
          },
          intervalMs: 500,
          requestId: "req",
        };
      },
    },
    run,
  );
  expect(query.includedData).toContain("offers");
  expect(page.phase).toBe("listings");
  expect(page.nextToken).toBe("next");
  expect(page.products[0]).toMatchObject({
    id: "IN:new-sku",
    name: "Imported title",
    amazonMissing: expect.arrayContaining(["price", "stock", "cost"]),
  });
  expect(page.events).toEqual([]);
});
it("does not invent order sales when proceeds and price are absent or assume COD/prepaid", async () => {
  const data = {
    orders: [
      {
        orderId: "ORDER",
        createdTime: "2026-10-01T00:00:00Z",
        orderItems: [
          {
            orderItemId: "ITEM",
            quantityOrdered: 2,
            product: { sellerSku: "sku", asin: "B000000001" },
          },
        ],
      },
    ],
  };
  const page = await readAmazonPage(
    { get: async () => ({ data, requestId: null, intervalMs: 0 }) },
    { ...run, phase: "orders" },
  );
  expect(page.orders).toHaveLength(0);
  expect(page.events).toHaveLength(0);
  expect(page.warnings.length).toBeGreaterThan(0);
  expect(page.raw[0].provider).toBe("r40-orders");
});
it("keeps cancellation authoritative and checks currency before calculating", async () => {
  const data = {
    orders: [
      {
        orderId: "ORDER",
        createdTime: "2026-10-01T00:00:00Z",
        fulfillment: {
          fulfillmentStatus: "CANCELLED",
          fulfilledBy: "MERCHANT",
        },
        orderItems: [
          {
            orderItemId: "ITEM",
            quantityOrdered: 2,
            product: {
              sellerSku: "sku",
              asin: "B000000001",
              price: { unitPrice: { amount: "1.00", currencyCode: "USD" } },
            },
          },
        ],
      },
    ],
  };
  await expect(
    readAmazonPage(
      { get: async () => ({ data, requestId: null, intervalMs: 0 }) },
      { ...run, phase: "orders" },
    ),
  ).rejects.toThrow(/currency/);
});
it("does not overwrite current catalog prices or titles from historical orders", async () => {
  const data = {
    orders: [
      {
        orderId: "ORDER",
        createdTime: "2026-10-01T00:00:00Z",
        orderItems: [
          {
            orderItemId: "ITEM",
            quantityOrdered: 2,
            product: {
              sellerSku: "sku",
              asin: "B000000001",
              price: { unitPrice: { amount: "1.00", currencyCode: "INR" } },
            },
          },
        ],
      },
    ],
  };
  const page = await readAmazonPage(
    { get: async () => ({ data, requestId: null, intervalMs: 0 }) },
    { ...run, phase: "orders" },
  );
  expect(page.orders[0].sales).toBe(200);
  expect(page.products).toEqual([]);
});
it("uses India business dates for order cost provenance and bounded query timestamps", async () => {
  let query: Record<string, string> = {};
  const page = await readAmazonPage(
    { get: async (_path, q) => {
      query = q;
      return { data: { orders: [{
        orderId: "LATE-UTC", createdTime: "2026-10-01T19:00:00Z",
        orderItems: [{ orderItemId: "ITEM", quantityOrdered: 1,
          product: { sellerSku: "A4-SET", asin: "B000000001", price: { unitPrice: { amount: "100.00", currencyCode: "INR" } } } }],
      }] }, requestId: null, intervalMs: 0 };
    } },
    { ...run, phase: "orders", binding: { ...run.binding, start: "2026-10-01", end: "2026-10-07" } },
  );
  expect(query.createdAfter).toBe("2026-09-30T18:30:00.000Z");
  expect(query.createdBefore).toBe("2026-10-07T18:29:59.999Z");
  expect(query.lastUpdatedAfter).toBeUndefined();
  expect(page.orders[0].date).toBe("2026-10-02");
  expect(page.events[0].date).toBe("2026-10-02");
});
it("marks finance-only imports provisional even without catalog or Orders permission", async () => {
  const data = {
    payload: {
      transactions: [
        {
          transactionId: "FINANCE",
          transactionType: "Shipment",
          postedDate: "2026-10-01",
          totalAmount: { currencyAmount: 100, currencyCode: "INR" },
          breakdowns: [
            {
              breakdownType: "Principal",
              breakdownAmount: { currencyAmount: 100, currencyCode: "INR" },
            },
          ],
        },
      ],
    },
  };
  const page = await readAmazonPage(
    { get: async () => ({ data, requestId: null, intervalMs: 0 }) },
    { ...run, phase: "finances" },
  );
  expect(page.products).toEqual([]);
  expect(page.events).toHaveLength(1);
  expect(
    page.raw.some((r) =>
      isAmazonReadImport(r.provider, r.data as { importVersion?: string }),
    ),
  ).toBe(true);
});
