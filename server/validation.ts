import { z } from "zod";
const money = z.number().int().min(0).max(100000000000);
export const productPatch = z
  .object({
    effectiveDate: z.iso.date().optional(),
    cost: money.optional(),
    stock: z.number().int().min(0).optional(),
    inbound: z.number().int().min(0).optional(),
    leadDays: z.number().int().min(1).max(365).optional(),
    safetyDays: z.number().int().min(0).max(365).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    group: z.string().trim().max(80).optional(),
  })
  .strict();
export const expenseSchema = z
  .object({
    name: z.string().trim().min(1).max(150),
    amount: money.positive(),
    currency: z.enum(["INR", "USD"]),
    marketplace: z.enum(["IN", "US"]),
    date: z.iso.date(),
    recurrence: z.enum(["Once", "Monthly"]),
    category: z.string().trim().min(1).max(80),
    endDate: z.iso.date().optional(),
    productId: z.string().min(1).optional(),
  })
  .strict()
  .refine(
    (e) =>
      !e.endDate ||
      (e.recurrence === "Once" &&
        e.endDate >= e.date &&
        (+new Date(e.endDate) - +new Date(e.date)) / 86400000 < 3650),
    {
      message:
        "Amortization needs a one-time expense and an end date within 10 years after the start.",
    },
  );
export const preferencesSchema = z
  .object({
    businessName: z.string().trim().min(1).max(100),
    lowStockDays: z.number().int().min(1).max(365),
    timezone: z.enum(["Asia/Calcutta", "UTC", "America/New_York"]),
  })
  .strict();
export const purchaseSchema = z
  .object({
    productId: z.string().min(1),
    quantity: z.number().int().min(1).max(100000),
    expected: z.iso.date(),
  })
  .strict();
