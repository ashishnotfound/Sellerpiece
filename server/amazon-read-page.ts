import { z } from "zod";
import {
  decimalMinor,
  marketplaceBusinessDate,
  marketplaceDayWindow,
  marketplaces,
  normalizeTransaction,
  type Transaction,
} from "./amazon";
import { inventoryPageSchema, orderPageSchema } from "./amazon-schemas";
import type {
  AmazonInventoryObservation,
  FinancialEvent,
  Order,
  Product,
} from "../src/domain/types";
export type ReadRun = {
  id: string;
  tenant_id: string;
  phase: "listings" | "inventory" | "orders" | "finances";
  cursor: string | null;
  pages: number;
  binding: {
    sellerId: string;
    marketplace: "IN" | "US";
    start: string;
    end: string;
    through?: string;
    datasets?: string[];
  };
};
type Reader = {
  get: (
    path: string,
    query: Record<string, string>,
  ) => Promise<{ data: unknown; requestId: string | null; intervalMs: number }>;
};
type Patch = Partial<Product> & {
  id: string;
  sku: string;
  existingOnly?: boolean;
  amazonMissing?: string[];
  amazonObservedAt?: string;
};
const listings = z.object({
  items: z
    .array(
      z.object({
        sku: z.string().min(1),
        summaries: z
          .array(
            z.object({
              marketplaceId: z.string().optional(),
              asin: z.string().min(1),
              itemName: z.string(),
            }),
          )
          .optional(),
        offers: z
          .array(
            z.object({
              marketplaceId: z.string().optional(),
              offerType: z.string().optional(),
              price: z.object({
                amount: z.union([z.string(), z.number()]),
                currencyCode: z.string(),
              }),
            }),
          )
          .optional(),
        fulfillmentAvailability: z
          .array(
            z.object({
              fulfillmentChannelCode: z.string(),
              quantity: z
                .number()
                .int()
                .nonnegative()
                .max(100000000)
                .optional(),
            }),
          )
          .optional(),
      }),
    )
    .max(100),
  pagination: z.object({ nextToken: z.string().optional() }).optional(),
});
export const nextPhase = (
  phase: string,
  datasets = ["listings", "inventory", "orders", "finances"],
) => {
  const phases = ["listings", "inventory", "orders", "finances"];
  return (
    phases.slice(phases.indexOf(phase) + 1).find((p) => datasets.includes(p)) ??
    "done"
  );
};
export async function readAmazonPage(client: Reader, run: ReadRun) {
  const m = marketplaces[run.binding.marketplace],
    market = run.binding.marketplace,
    observed = new Date().toISOString();
  const products: Patch[] = [],
    orders: (Order & { amazonOrderId: string })[] = [],
    events: FinancialEvent[] = [],
    raw: { id: string; provider: string; data: unknown }[] = [],
    warnings: string[] = [];
  let query: Record<string, string>,
    path: string,
    token: string | undefined,
    baseInterval = 1000;
  if (run.phase === "listings") {
    path = `/listings/2021-08-01/items/${run.binding.sellerId}`;
    query = {
      marketplaceIds: m.id,
      includedData: "summaries,offers,fulfillmentAvailability",
      pageSize: "20",
    };
    if (run.cursor) query.pageToken = run.cursor;
  } else if (run.phase === "inventory") {
    path = "/fba/inventory/v1/summaries";
    query = {
      granularityType: "Marketplace",
      granularityId: m.id,
      marketplaceIds: m.id,
      details: "true",
    };
    if (run.cursor) query.nextToken = run.cursor;
    baseInterval = 500;
  } else {
    const window = marketplaceDayWindow(run.binding.start, run.binding.end, market);
    const before =
      run.binding.through ??
      new Date(
        Math.min(
          Date.parse(window.before),
          Date.now() - 180000,
        ),
      ).toISOString();
    const after = window.after;
    if (after >= before) throw new Error("Select a completed date range");
    if (run.phase === "orders") {
      path = "/orders/2026-01-01/orders";
      query = {
        marketplaceIds: m.id,
        createdAfter: after,
        createdBefore: before,
        includedData: "PROCEEDS,FULFILLMENT",
        maxResultsPerPage: "20",
      };
      if (run.cursor) query.paginationToken = run.cursor;
      baseInterval = 180000;
    } else {
      path = "/finances/2024-06-19/transactions";
      query = { marketplaceId: m.id, postedAfter: after, postedBefore: before };
      if (run.cursor) query.nextToken = run.cursor;
      baseInterval = 2000;
    }
  }
  const response = await client.get(path, query);
  const provenance = {
    importVersion: "r40a",
    inventoryContract: "source-specific-v1",
    source: "amazon-sp-api",
    endpoint: path,
    marketplace: market,
    observedAt: observed,
    requestId: response.requestId,
  };
  const observation = (
    quantity: number,
    sku: string,
    source: AmazonInventoryObservation["source"],
    asin?: string,
  ): AmazonInventoryObservation => ({
    quantity,
    sku,
    source,
    channel:
      source === "listings-fulfillmentAvailability" ? "DEFAULT" : "AMAZON",
    sellerId: run.binding.sellerId,
    marketplace: market,
    marketplaceId: m.id,
    ...(asin ? { asin } : {}),
    endpoint: path,
    observedAt: observed,
    requestId: response.requestId,
  });
  if (run.phase === "listings") {
    const page = listings.parse(response.data);
    token = page.pagination?.nextToken;
    for (const item of page.items) {
      const summary = item.summaries?.find(
        (s) => !s.marketplaceId || s.marketplaceId === m.id,
      );
      if (!summary) {
        warnings.push(
          "Listing without supported marketplace summary retained for review",
        );
        continue;
      }
      const offer = item.offers?.find(
        (o) =>
          (!o.marketplaceId || o.marketplaceId === m.id) &&
          (!o.offerType || o.offerType === "B2C"),
      );
      if (offer && offer.price.currencyCode !== m.currency)
        throw new Error("Listing currency mismatch");
      const merchant =
        item.fulfillmentAvailability?.filter(
          (f) => f.fulfillmentChannelCode === "DEFAULT",
        ) ?? [];
      const available = merchant.length === 1 ? merchant[0] : undefined;
      if (available?.quantity === undefined)
        warnings.push(
          "Merchant DEFAULT quantity unavailable or ambiguous; previous FBM observation retained, never inferred from FBA",
        );
      products.push({
        id: market + ":" + item.sku,
        sku: item.sku,
        asin: summary.asin,
        name: summary.itemName,
        ...(offer ? { price: decimalMinor(offer.price.amount) } : {}),
        ...(available?.quantity !== undefined
          ? {
              amazonFbm: observation(
                available.quantity,
                item.sku,
                "listings-fulfillmentAvailability",
                summary.asin,
              ),
            }
          : {}),
        amazonMissing: [
          "cost",
          "inbound",
          ...(!offer ? ["price"] : []),
          "stock",
        ],
        amazonObservedAt: observed,
      });
    }
    raw.push({
      id: `${run.id}:listings:${run.pages}`,
      provider: "r40-listings",
      data: { ...provenance, items: page.items },
    });
  } else if (run.phase === "inventory") {
    const page = inventoryPageSchema.parse(response.data);
    token = page.pagination?.nextToken;
    for (const item of page.payload.inventorySummaries) {
      const d = item.inventoryDetails;
      if (!d || d.fulfillableQuantity === undefined) {
        warnings.push(
          "Incomplete FBA inventory summary; stock was not overwritten",
        );
      }
      const inbound =
        d &&
        [
          d.inboundWorkingQuantity,
          d.inboundShippedQuantity,
          d.inboundReceivingQuantity,
        ].every((x) => x !== undefined)
          ? d.inboundWorkingQuantity! +
            d.inboundShippedQuantity! +
            d.inboundReceivingQuantity!
          : undefined;
      if (inbound === undefined)
        warnings.push(
          "Incomplete FBA inbound breakdown; previous inbound observation retained",
        );
      if (d?.fulfillableQuantity === undefined && inbound === undefined)
        continue;
      products.push({
        id: market + ":" + item.sellerSku,
        sku: item.sellerSku,
        existingOnly: true,
        ...(d?.fulfillableQuantity !== undefined
          ? {
              amazonFba: observation(
                d.fulfillableQuantity,
                item.sellerSku,
                "fba-inventory",
                item.asin,
              ),
            }
          : {}),
        ...(inbound !== undefined
          ? {
              amazonFbaInbound: observation(
                inbound,
                item.sellerSku,
                "fba-inventory",
                item.asin,
              ),
            }
          : {}),
        amazonObservedAt: observed,
      });
    }
    raw.push({
      id: `${run.id}:inventory:${run.pages}`,
      provider: "r40-inventory",
      data: { ...provenance, summaries: page.payload.inventorySummaries },
    });
  } else if (run.phase === "orders") {
    const page = orderPageSchema.parse(response.data);
    token = page.pagination?.nextToken;
    for (const order of page.orders) {
      raw.push({
        id: order.orderId,
        provider: "r40-orders",
        data: { ...provenance, order },
      });
      for (const item of order.orderItems) {
        const price = item.product.price?.unitPrice,
          charge = item.proceeds?.breakdowns.find(
            (b) => b.type === "ITEM",
          )?.subtotal;
        if (
          (price && price.currencyCode !== m.currency) ||
          (charge && charge.currencyCode !== m.currency)
        )
          throw new Error("Order currency mismatch");
        const cancelled = order.fulfillment?.fulfillmentStatus === "CANCELLED";
        if (!cancelled && !price && !charge) {
          warnings.push(
            "Order item without monetary proceeds excluded from sales totals",
          );
          continue;
        }
        const sales = cancelled
          ? 0
          : charge
            ? decimalMinor(charge.amount)
            : decimalMinor(price!.amount) * item.quantityOrdered;
        if (!Number.isSafeInteger(sales))
          throw new Error("Order money overflow");
        const productId = market + ":" + item.product.sellerSku,
          id = order.orderId + ":" + item.orderItemId;
        orders.push({
          id,
          amazonOrderId: order.orderId,
          productId,
          date: marketplaceBusinessDate(order.createdTime, market),
          marketplace: market,
          currency: m.currency,
          units: item.quantityOrdered,
          sales,
          status: cancelled
            ? "Cancelled"
            : order.fulfillment?.fulfillmentStatus === "SHIPPED"
              ? "Shipped"
              : "Pending",
          fulfillment: order.programs?.includes("AMAZON_EASY_SHIP")
            ? "Easy Ship"
            : order.fulfillment?.fulfilledBy === "AMAZON"
              ? "FBA"
              : order.fulfillment?.fulfilledBy === "MERCHANT"
                ? "FBM"
                : "Unknown",
          payment:
            item.fulfillment?.shipping?.shippingConstraints?.cashOnDelivery ===
            "MANDATORY"
              ? "COD"
              : "Unknown",
        });
        if (!cancelled)
          events.push({
            id: id + ":sale",
            tenantId: run.tenant_id,
            marketplace: market,
            currency: m.currency,
            date: marketplaceBusinessDate(order.createdTime, market),
            kind: "sale",
            amount: sales,
            productId,
            orderId: order.orderId,
            status: "estimated",
            source: "order-estimate",
            componentKey: order.orderId + ":" + productId + ":sale",
          });
      }
    }
  } else {
    const page = z
      .object({
        payload: z.object({
          transactions: z.array(z.unknown()).max(100).optional(),
          nextToken: z.string().optional(),
        }),
      })
      .parse(response.data);
    token = page.payload.nextToken;
    for (const item of page.payload.transactions ?? []) {
      const t = item as Transaction;
      if (t.totalAmount?.currencyCode !== m.currency)
        throw new Error("Financial currency mismatch");
      const n = normalizeTransaction(t, run.tenant_id, market);
      events.push(...n.events);
      if (n.unknown.length)
        warnings.push(
          `${n.unknown.length} financial components require reconciliation`,
        );
      raw.push({
        id: t.transactionId,
        provider: "finances",
        data: {
          ...provenance,
          transactionId: t.transactionId,
          transactionType: t.transactionType,
          postedDate: t.postedDate,
          totalAmount: t.totalAmount,
          components: n.events,
          unmapped: n.unknown,
        },
      });
    }
  }
  return {
    phase: token ? run.phase : nextPhase(run.phase, run.binding.datasets),
    nextToken: token ?? null,
    products,
    orders,
    events,
    raw,
    warnings: [...new Set(warnings)],
    intervalMs: Math.max(response.intervalMs, baseInterval),
  };
}
