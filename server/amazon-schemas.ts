import { z } from "zod";
const money = z.object({
  amount: z.string().regex(/^-?\d+(\.\d{1,2})?$/),
  currencyCode: z.enum(["INR", "USD"]),
});
const count = z.number().int().min(0).max(100000000);
export const orderPageSchema = z.object({
  orders: z
    .array(
      z.object({
        orderId: z.string().min(1),
        createdTime: z.iso.datetime({ offset: true }),
        lastUpdatedTime: z.string().optional(),
        programs: z.array(z.string()).optional(),
        fulfillment: z
          .object({ fulfillmentStatus: z.string(), fulfilledBy: z.string() })
          .optional(),
        orderItems: z
          .array(
            z.object({
              orderItemId: z.string().min(1),
              quantityOrdered: count,
              product: z.object({
                sellerSku: z.string().min(1),
                asin: z.string().min(1),
                title: z.string().optional(),
                price: z.object({ unitPrice: money }).optional(),
              }),
              proceeds: z
                .object({
                  breakdowns: z.array(
                    z.object({ type: z.string(), subtotal: money }),
                  ),
                })
                .optional(),
              fulfillment: z
                .object({
                  shipping: z
                    .object({
                      shippingConstraints: z
                        .object({ cashOnDelivery: z.string().optional() })
                        .optional(),
                    })
                    .optional(),
                })
                .optional(),
            }),
          )
          .max(1000),
      }),
    )
    .max(100),
  pagination: z.object({ nextToken: z.string().optional() }).optional(),
});
export const listingsPageSchema = z.object({
  items: z.array(
    z.object({
      sku: z.string().min(1),
      summaries: z
        .array(z.object({ asin: z.string().min(1), itemName: z.string() }))
        .optional(),
      fulfillmentAvailability: z
        .array(z.object({ quantity: count }))
        .optional(),
    }),
  ),
  pagination: z.object({ nextToken: z.string().optional() }).optional(),
});
export const inventoryPageSchema = z.object({
  payload: z.object({
    inventorySummaries: z.array(
      z.object({
        sellerSku: z.string().min(1),
        asin: z.string().optional(),
        inventoryDetails: z
          .object({
            fulfillableQuantity: count.optional(),
            inboundWorkingQuantity: count.optional(),
            inboundShippedQuantity: count.optional(),
            inboundReceivingQuantity: count.optional(),
          })
          .optional(),
      }),
    ),
  }),
  pagination: z.object({ nextToken: z.string().optional() }).optional(),
});
export const adReportSchema = z
  .array(
    z.object({
      date: z.iso.date(),
      campaignId: z.union([z.string(), z.number().int()]).transform(String),
      campaignName: z.string(),
      cost: z.number().finite().min(0),
      sales14d: z.number().finite().min(0),
      clicks: count,
      impressions: count,
      purchases14d: count,
    }),
  )
  .max(1000000);
export async function limitedResponseBody(
  response: Response,
  maxBytes: number,
) {
  const length = Number(response.headers.get("content-length"));
  if (length > maxBytes) throw new Error("Report exceeds download limit");
  if (!response.body) throw new Error("Empty report response");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("Report exceeds download limit");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    reader.releaseLock();
  }
}
