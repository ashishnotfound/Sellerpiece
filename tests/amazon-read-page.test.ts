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
