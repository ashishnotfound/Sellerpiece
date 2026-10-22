import type { Workspace } from "./types";
import { listingBinding } from "./repricer-integrity";
import { requiredComponents, type FinancialModel } from "./repricer-financial";

/** Explicit synthetic-data builder. Never use this to migrate or verify seller records. */
export function reviewSimulation(w: Workspace) {
  if (w.mode !== "fixture")
    throw new Error("Synthetic review is restricted to fixture workspaces");
  w.repricerAccount ??= {
    sellerId: "simulation-own",
    marketplace: "*",
    revision: "simulation-1",
  };
  for (const m of w.automation?.models ?? []) {
    if (m.source !== "Simulation") continue;
    const p = w.products.find((p) => p.id === m.productId);
    if (!p) continue;
    const o = w
      .automation!.observations.filter((o) => o.productId === p.id)
      .at(-1);
    const identity = listingBinding(w, p, o?.ownFulfillment ?? "FBA");
    const date = m.confirmedAt.slice(0, 10);
    const costPeriod = (w.costPeriods ?? [])
      .filter(
        (c) =>
          c.productId === p.id && c.currency === p.currency && c.date <= date,
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const values: Record<string, number> = {
      cogs: costPeriod?.cost ?? p.cost,
      packaging: m.packaging,
      shipping: m.shipping,
      returns: m.returns,
      advertising: m.advertising,
    };
    m.financial = {
      version: 1,
      revision: 1,
      feeVersion: "synthetic-flat-v1",
      source: "Simulation",
      reference: "Explicit synthetic fixture; not Amazon fee rates",
      identity,
      effectiveDate: date,
      verifiedAt: m.confirmedAt,
      validUntil: new Date(
        Date.parse(m.confirmedAt) + 365 * 86400000,
      ).toISOString(),
      maxAgeDays: 365,
      required: [...requiredComponents],
      components: requiredComponents.map((id) => ({
        id,
        state: id === "fulfillment" ? "Not applicable" : "Known",
        amount: values[id] ?? 0,
        effectiveDate: id === "cogs" ? (costPeriod?.date ?? date) : date,
        verifiedAt: m.confirmedAt,
        reference: "Synthetic fixture input",
      })),
      tax: {
        treatment: m.taxBps ? "Inclusive" : "None",
        rateBps: m.taxBps,
        inputCredit: 0,
      },
      fees: [
        {
          id: "synthetic-variable",
          component: "referral",
          basis: "Item",
          bands: [{ from: 0, rateBps: m.feeBps, fixed: 0, rounding: "Ceil" }],
        },
        {
          id: "synthetic-fixed",
          component: "fixed",
          basis: "Item",
          bands: [{ from: 0, rateBps: 0, fixed: m.fixedFee, rounding: "Ceil" }],
        },
      ],
    } satisfies FinancialModel;
    if (o?.source === "Simulation") {
      o.ownFulfillment ??= identity.fulfillment;
      o.ownPrice ??= p.price;
      for (const offer of o.offers) offer.eligible ??= true;
      o.binding = identity;
      o.quality = {
        coverage: "Complete",
        eligibility: "Eligible",
        confidence: "Simulation",
        recoveryEvidence: {
          verifiedAt: o.observedAt,
          reference: "Explicit complete synthetic market fixture",
          noCompetition: o.offers.length === 0,
        },
      };
    }
  }
  return w;
}
