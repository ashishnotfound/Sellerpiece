import { z } from "zod";
const id = z.string().trim().min(1).max(120);
const text = z.string().trim().min(1).max(150);
const money = z.number().int().min(0).max(100000000000);
const market = {
  marketplace: z.enum(["IN", "US"]),
  currency: z.enum(["INR", "USD"]),
};
const product = z
  .object({
    id,
    sku: text,
    asin: z.string().regex(/^[A-Z0-9]{10}$/),
    name: text,
    category: text,
    color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
    ...market,
    price: money,
    cost: money,
    stock: z.number().int().min(0),
    inbound: z.number().int().min(0),
    leadDays: z.number().int().min(0).max(365),
    safetyDays: z.number().int().min(0).max(365),
    tags: z.array(text).max(20),
    group: text,
  })
  .strict();
const order = z
  .object({
    id,
    productId: id,
    date: z.iso.date(),
    ...market,
    units: z.number().int().positive().max(1000000),
    sales: money,
    status: z.enum(["Shipped", "Pending", "Refunded", "Cancelled"]),
    fulfillment: z.enum(["FBA", "Easy Ship", "FBM"]),
    payment: z.enum(["Prepaid", "COD"]),
  })
  .strict();
const event = z
  .object({
    id,
    ...market,
    date: z.iso.date(),
    kind: z.enum([
      "sale",
      "discount",
      "refund",
      "fees",
      "cogs",
      "advertising",
      "shipping",
      "tax",
      "expense",
      "reimbursement",
    ]),
    amount: z.number().int().min(-100000000000).max(100000000000),
    productId: id.optional(),
    orderId: id.optional(),
    status: z.enum(["estimated", "actual"]),
    componentKey: id,
  })
  .strict();
const campaign = z
  .object({
    id,
    name: text,
    ...market,
    status: z.enum(["Active", "Paused"]),
    type: text,
    productId: id,
    daily: z
      .array(
        z
          .object({
            date: z.iso.date(),
            spend: money,
            sales: money,
            clicks: z.number().int().min(0),
            impressions: z.number().int().min(0),
            orders: z.number().int().min(0),
          })
          .strict(),
      )
      .max(366),
  })
  .strict();
export const importSchema = z
  .object({
    products: z.array(product).max(1000).default([]),
    orders: z.array(order).max(1000).default([]),
    events: z.array(event).max(1000).default([]),
    campaigns: z.array(campaign).max(100).default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    const rows = [
      ...data.products,
      ...data.orders,
      ...data.events,
      ...data.campaigns,
    ];
    if (rows.length === 0 || rows.length > 1000)
      ctx.addIssue({
        code: "custom",
        message: "Import between 1 and 1000 records per batch",
      });
    if (rows.some((r) => (r.marketplace === "IN") !== (r.currency === "INR")))
      ctx.addIssue({
        code: "custom",
        message: "Currency must match the marketplace",
      });
    for (const [kind, items] of Object.entries(data)) {
      const keys = items.map((r) => `${r.marketplace}:${r.id}`);
      if (new Set(keys).size !== keys.length)
        ctx.addIssue({
          code: "custom",
          message: `Duplicate ${kind} identifiers in this batch`,
        });
    }
  });
