import { z } from "zod";
import { reportMetrics } from "../src/domain/reports";
const money = z.number().int().min(0).max(100000000000);
const marketCurrency = {
  currency: z.enum(["INR", "USD"]),
  marketplace: z.enum(["IN", "US"]),
};
export const cashSchema = z
  .object({
    requestId: z.uuid().optional(),
    ...marketCurrency,
    name: z.string().trim().min(1).max(150),
    date: z.iso.date(),
    amount: money.positive(),
    direction: z.enum(["In", "Out"]),
    category: z.enum([
      "Amazon payout",
      "Investment",
      "Expense",
      "Goods purchase",
      "Dividend",
      "Opening balance",
      "Adjustment",
    ]),
  })
  .strict()
  .refine((e) => (e.currency === "INR") === (e.marketplace === "IN"), {
    message: "Currency does not match marketplace",
  });
export const settlementSchema = z
  .object({
    ...marketCurrency,
    reference: z.string().trim().min(1).max(100),
    periodStart: z.iso.date(),
    periodEnd: z.iso.date(),
    expectedDate: z.iso.date(),
    expectedAmount: z.number().int().min(-100000000000).max(100000000000),
  })
  .strict()
  .refine((s) => s.periodStart <= s.periodEnd, {
    message: "Settlement end must follow start",
  })
  .refine((s) => (s.currency === "INR") === (s.marketplace === "IN"), {
    message: "Currency does not match marketplace",
  });
export const receiptSchema = z
  .object({
    date: z.iso.date(),
    amount: z.number().int().min(-100000000000).max(100000000000),
  })
  .strict();
export const reportSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    kind: z.enum([
      "products",
      "daily",
      "ledger",
      "orders",
      "inventory",
      "advertising",
      "refunds",
      "settlements",
      "profit",
      "cashflow",
      "repricing",
      "ppc-audit",
    ]),
    metrics: z
      .array(
        z
          .string()
          .refine(
            (m) => reportMetrics.some((d) => d.key === m),
            "Unknown report metric",
          ),
      )
      .min(1)
      .max(17)
      .refine((m) => new Set(m).size === m.length, "Duplicate metrics"),
    filter: z
      .object({
        start: z.iso.date(),
        end: z.iso.date(),
        currency: z.enum(["INR", "USD"]),
        marketplace: z.enum(["all", "IN", "US"]),
        search: z.string().max(200),
      })
      .strict()
      .refine((f) => {
        const days = (+new Date(f.end) - +new Date(f.start)) / 86400000;
        return days >= 0 && days < 3650;
      }, "Report range must be between 1 day and 10 years"),
  })
  .strict();
export const productPatch = z
  .object({
    effectiveDate: z.iso.date().optional(),
    cost: money.optional(),
    zeroCostConfirmed: z.boolean().optional(),
    stock: z.number().int().min(0).optional(),
    inbound: z.number().int().min(0).optional(),
    leadDays: z.number().int().min(1).max(365).optional(),
    safetyDays: z.number().int().min(0).max(365).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    group: z.string().trim().max(80).optional(),
  })
  .strict()
  .refine((p) => p.cost !== 0 || p.zeroCostConfirmed === true, {
    message: "A zero cost must be explicitly reviewed",
    path: ["zeroCostConfirmed"],
  })
  .refine((p) => !p.zeroCostConfirmed || p.cost === 0, {
    message: "Zero-cost confirmation requires a zero cost",
    path: ["zeroCostConfirmed"],
  });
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
