import { it, expect } from "vitest";
import {
  inventoryPageSchema,
  orderPageSchema,
  adReportSchema,
  limitedResponseBody,
} from "../server/amazon-schemas";
it("rejects invalid Amazon quantities instead of accepting typed casts", () => {
  expect(() =>
    inventoryPageSchema.parse({
      payload: {
        inventorySummaries: [
          { sellerSku: "sku", inventoryDetails: { fulfillableQuantity: -2 } },
        ],
      },
    }),
  ).toThrow();
  expect(() =>
    orderPageSchema.parse({
      orders: [{ orderId: "o", createdTime: "bad", orderItems: [] }],
    }),
  ).toThrow();
});
it("normalizes numeric campaign IDs and rejects invalid report rows", () => {
  const row = {
    date: "2026-10-01",
    campaignId: 123,
    campaignName: "c",
    cost: 1,
    sales14d: 2,
    clicks: 1,
    impressions: 5,
    purchases14d: 1,
  };
  expect(adReportSchema.parse([row])[0].campaignId).toBe("123");
  expect(() => adReportSchema.parse([{ ...row, clicks: -1 }])).toThrow();
});
it("bounds downloads while consuming the stream", async () => {
  expect((await limitedResponseBody(new Response("test"), 4)).toString()).toBe(
    "test",
  );
  await expect(
    limitedResponseBody(new Response("too long"), 3),
  ).rejects.toThrow("limit");
});
