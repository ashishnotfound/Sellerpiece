import { z } from "zod";
const money = z.number().int().min(0).max(100000000000);
const bps = z.number().int().min(0).max(9900);
const id = z.string().min(1).max(200);
const scope = z
  .object({
    kind: z.enum(["All", "SKU", "ASIN", "Group", "Category"]),
    value: z.string().trim().max(150),
  })
  .strict();
const currency = z.enum(["INR", "USD"]);
const control = z
  .object({
    currency,
    enabled: z.boolean(),
    mode: z.enum([
      "Read only",
      "Recommendations",
      "Dry run",
      "Manual approval",
      "Automatic",
    ]),
    emergencyStop: z.boolean(),
    maxDailyChanges: z.number().int().min(1).max(1000),
    maxBidChangeBps: bps.max(5000),
    maxBudgetChangeBps: bps.max(5000),
    maxDailyBudget: money.positive(),
    spendLimit: money.positive(),
  })
  .strict();
const rule = z
  .object({
    id,
    currency,
    name: z.string().trim().min(1).max(100),
    enabled: z.boolean(),
    priority: z.number().int().min(0).max(1000),
    scope,
    strategy: z.enum([
      "Match lowest",
      "Undercut lowest",
      "Featured offer",
      "Sales velocity",
    ]),
    minPrice: money.positive(),
    maxPrice: money.positive(),
    minProfit: money,
    marginBps: bps,
    adjustment: money,
    maxMoveBps: bps.max(5000),
    cooldownMinutes: z.number().int().min(1).max(10080),
    dailyLimit: z.number().int().min(1).max(100),
    staleMinutes: z.number().int().min(1).max(1440),
    lookbackDays: z.number().int().min(7).max(180),
    lowVelocity: z.number().min(0).max(100000),
    highVelocity: z.number().positive().max(100000),
    fulfillment: z.enum(["Any", "FBA", "FBM"]),
    increaseWithoutCompetition: z.boolean(),
    startHour: z.number().int().min(0).max(23),
    endHour: z.number().int().min(1).max(24),
  })
  .strict()
  .refine(
    (r) =>
      r.minPrice <= r.maxPrice &&
      r.startHour < r.endHour &&
      r.lowVelocity < r.highVelocity,
    "Check price, schedule and velocity ranges",
  );
const ppcRule = z
  .object({
    id,
    name: z.string().min(1).max(100),
    campaignId: z.string().max(200),
    enabled: z.boolean(),
    priority: z.number().int().min(0).max(1000),
    targetAcosBps: bps.positive(),
    desiredMarginBps: bps,
    minBid: money.positive(),
    maxBid: money.positive(),
    changeBps: bps.max(5000).positive(),
    minClicks: z.number().int().min(1).max(100000),
    minOrders: z.number().int().min(1).max(10000),
    minSpend: money,
    lookbackDays: z.number().int().min(7).max(90),
    cooldownMinutes: z.number().int().min(1).max(10080),
    dailyLimit: z.number().int().min(1).max(100),
    staleMinutes: z.number().int().min(1).max(1440),
    budgetStepBps: bps.max(5000),
  })
  .strict()
  .refine((r) => r.minBid <= r.maxBid, "Minimum bid exceeds maximum bid");
export const automationActionSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("bulkChange"),
      entityIds: z.array(id).min(1).max(100),
      field: z.enum(["bid", "budget", "state"]),
      value: money,
    })
    .strict(),
  z
    .object({
      type: z.literal("controls"),
      module: z.enum(["repricer", "ppc"]),
      control,
      confirm: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal("stop") }).strict(),
  z
    .object({ type: z.literal("protection"), scope, protected: z.boolean() })
    .strict()
    .refine(
      (a) => a.scope.kind !== "All" && a.scope.value.length > 0,
      "Select SKU, ASIN, category or family",
    ),
  z.object({ type: z.literal("rule"), rule }).strict(),
  z
    .object({
      type: z.literal("assignment"),
      productIds: z.array(id).min(1).max(500),
      ruleIds: z.array(id).max(20),
      enabled: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("model"),
      model: z
        .object({
          productId: id,
          currency,
          feeBps: bps,
          taxBps: bps,
          fixedFee: money,
          shipping: money,
          packaging: money,
          returns: money,
          advertising: money,
        })
        .strict(),
    })
    .strict(),
  z.object({ type: z.literal("seedSimulation") }).strict(),
  z
    .object({
      type: z.literal("run"),
      module: z.enum(["repricer", "ppc"]),
      productIds: z.array(id).max(500).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("approve"),
      proposalIds: z.array(id).min(1).max(100),
      confirm: z.literal(true),
    })
    .strict(),
  z.object({ type: z.literal("reject"), proposalId: id }).strict(),
  z.object({ type: z.literal("rollback"), executionId: id }).strict(),
  z
    .object({
      type: z.literal("campaign"),
      campaign: z
        .object({
          id: id.optional(),
          name: z.string().trim().min(1).max(100),
          productId: id,
          budget: money.positive(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal("adGroup"),
      group: z
        .object({
          id: id.optional(),
          campaignId: id,
          name: z.string().trim().min(1).max(100),
          defaultBid: money.positive(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      type: z.literal("target"),
      target: z
        .object({
          id: id.optional(),
          campaignId: id,
          adGroupId: id,
          kind: z.enum(["Keyword", "Product", "Negative keyword"]),
          text: z.string().trim().min(1).max(200),
          match: z.enum(["Exact", "Phrase", "Broad"]),
          bid: money,
        })
        .strict(),
    })
    .strict(),
  z.object({ type: z.literal("ppcRule"), rule: ppcRule }).strict(),
  z
    .object({
      type: z.literal("manualChange"),
      entityId: id,
      field: z.enum(["bid", "budget", "state"]),
      value: money,
    })
    .strict(),
]);
export type AutomationAction = z.infer<typeof automationActionSchema>;
