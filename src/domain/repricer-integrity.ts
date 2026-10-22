import type { Product, Workspace } from "./types";
import { z } from "zod";
import type { CostModel, Observation } from "./automation-types";
import { sellerDate } from "./repricer-profiles";
import {
  validateFinancial,
  bindingSchema,
  type ListingBinding,
} from "./repricer-financial";

const observationSchema = z.object({
  observedAt: z.iso.datetime({ offset: true }),
  binding: bindingSchema,
  source: z.enum(["Simulation", "Amazon"]),
  ownFeatured: z.boolean().nullable(),
  quality: z.object({
    coverage: z.enum(["Complete", "Lowest offers", "Partial", "Unknown"]),
    eligibility: z.enum(["Eligible", "Ineligible", "Unknown"]),
    confidence: z.enum(["Provider", "Seller reviewed", "Simulation"]),
    recoveryEvidence: z
      .object({
        verifiedAt: z.iso.datetime({ offset: true }),
        reference: z.string().trim().min(1).max(200),
        noCompetition: z.boolean(),
      })
      .optional(),
  }),
  offers: z
    .array(
      z.object({
        sellerId: z.string().min(1).max(200),
        price: z.number().int().positive().max(100000000000),
        shipping: z.number().int().min(0).max(100000000000),
        fulfillment: z.enum(["FBA", "FBM"]),
        condition: z.enum(["New", "Used"]),
        featured: z.boolean(),
        eligible: z.boolean().optional(),
        sellerRating: z.number().min(0).max(100).optional(),
      }),
    )
    .max(1000),
});

export const marketIds: Record<
  string,
  { id: ListingBinding["marketplaceId"]; currency: string }
> = {
  IN: { id: "A21TJRUUN4KGV", currency: "INR" },
  US: { id: "ATVPDKIKX0DER", currency: "USD" },
};
export function listingBinding(
  w: Workspace,
  p: Product,
  fulfillment: ListingBinding["fulfillment"],
): ListingBinding {
  const account = w.repricerAccount,
    market = marketIds[p.marketplace];
  if (
    !account?.sellerId ||
    !market ||
    market.currency !== p.currency ||
    (account.marketplace !== p.marketplace &&
      !(w.mode === "fixture" && account.marketplace === "*"))
  )
    throw new Error(
      "Authorized seller/marketplace identity is unavailable; refresh authorized offers",
    );
  return {
    tenantId: w.tenantId,
    sellerId: account.sellerId,
    accountRevision: account.revision,
    productId: p.id,
    sku: p.sku,
    asin: p.asin,
    marketplaceId: market.id,
    currency: p.currency,
    fulfillment,
    inputRevision: p.repricerInputRevision ?? 1,
  };
}
export const sameBinding = (
  a: ListingBinding | undefined,
  b: ListingBinding | undefined,
) =>
  !!a &&
  !!b &&
  (Object.keys(b) as (keyof ListingBinding)[]).every((k) => a[k] === b[k]);
export function inputIntegrity(
  w: Workspace,
  p: Product,
  m: CostModel | undefined,
  o: Observation | undefined,
  now: string,
): { code: string; reasons: string[] } | undefined {
  let binding: ListingBinding;
  if (
    !o?.ownFulfillment ||
    !Number.isSafeInteger(o.ownPrice) ||
    !Number.isSafeInteger(o.ownLanded) ||
    o.ownPrice! <= 0 ||
    o.ownLanded < o.ownPrice!
  )
    return {
      code: "evidence",
      reasons: [
        "Missing or malformed own offer identity / item and landed price basis",
      ],
    };
  try {
    binding = listingBinding(w, p, o?.ownFulfillment ?? "FBA");
  } catch (error) {
    return { code: "identity", reasons: [(error as Error).message] };
  }
  if (
    !o?.binding ||
    !sameBinding(o.binding, binding) ||
    (o.source === "Simulation" && w.mode !== "fixture")
  )
    return {
      code: "identity",
      reasons: [
        "Competitor identity does not match the current seller, SKU, ASIN, marketplace, currency or fulfillment",
      ],
    };
  if (!observationSchema.safeParse(o).success)
    return {
      code: "evidence",
      reasons: [
        "Malformed competitor observation, quality or timestamp; refresh authorized evidence",
      ],
    };
  if (!m?.financial)
    return {
      code: "costs",
      reasons: [
        "Legacy financial model: review required costs; missing values are not verified zero",
      ],
    };
  if (
    !sameBinding(m.financial.identity, binding) ||
    (m.financial.source === "Simulation" && w.mode !== "fixture")
  )
    return {
      code: "identity",
      reasons: ["Financial model identity does not match the current listing"],
    };
  const today = sellerDate(w, now);
  const reasons = validateFinancial(m.financial, now, today);
  if (reasons.length)
    return {
      code: reasons.some((r) => /Stale/.test(r)) ? "staleCosts" : "costs",
      reasons,
    };
  const period = (w.costPeriods ?? [])
    .filter(
      (c) =>
        c.productId === p.id && c.currency === p.currency && c.date <= today,
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const cogs = m.financial.components.find((c) => c.id === "cogs");
  if (
    cogs?.amount !== (period?.cost ?? p.cost) ||
    (period && cogs?.effectiveDate !== period.date)
  )
    return {
      code: "costs",
      reasons: [
        "COGS changed or effective date differs from the catalog; review the financial model",
      ],
    };
  const customerShipping = m.financial.components.find(
    (c) => c.id === "customerShipping",
  );
  if (
    (customerShipping?.state === "Known" ? customerShipping.amount : 0) !==
    o.ownLanded - o.ownPrice!
  )
    return {
      code: "costs",
      reasons: [
        "Reviewed customer-paid shipping contradicts the observed own shipping; refresh and review receipts",
      ],
    };
  if (!o.quality || o.quality.coverage === "Unknown")
    return {
      code: "evidence",
      reasons: [
        "Offer quality/coverage is unknown; refresh competitive evidence",
      ],
    };
  if (o.source === "Amazon" && o.quality.confidence !== "Provider")
    return {
      code: "evidence",
      reasons: ["Amazon observation lacks provider provenance"],
    };
  if (
    !Number.isFinite(Date.parse(o.observedAt)) ||
    Date.parse(o.observedAt) > Date.parse(now)
  )
    return {
      code: "evidence",
      reasons: ["Invalid or future-dated observation"],
    };
  if (
    o.offers.some(
      (x) =>
        !Number.isSafeInteger(x.price) ||
        x.price <= 0 ||
        !Number.isSafeInteger(x.shipping) ||
        x.shipping < 0 ||
        x.sellerId === binding.sellerId,
    )
  )
    return {
      code: "evidence",
      reasons: ["Malformed competitor amounts or own-seller competitor"],
    };
}
export function recoveryEvidence(
  o: Observation,
  now: string,
  staleMinutes: number,
) {
  const evidence = o.quality?.recoveryEvidence,
    at = evidence ? Date.parse(evidence.verifiedAt) : NaN;
  return (
    o.quality?.coverage === "Complete" &&
    evidence?.noCompetition === true &&
    !!evidence.reference.trim() &&
    Number.isFinite(at) &&
    at <= Date.parse(now) &&
    Date.parse(now) - at <= staleMinutes * 60000
  );
}
