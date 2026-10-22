import { createFixture } from "../../src/domain/fixtures";
import { defaultAutomation } from "../../src/domain/automation";
import { reviewSimulation } from "../../src/domain/repricer-simulation";
import type { RepricingRule } from "../../src/domain/automation-types";
export const AUDIT_NOW = "2026-10-13T10:00:00.000Z";
/** Deterministic test-only catalog. Never install these records in a seller database. */
export function repricerAuditFixture(
  count = 1,
  strategy: RepricingRule["strategy"] = "Match lowest",
) {
  const w = createFixture(),
    original = w.products[0];
  w.mode = "fixture";
  w.products = Array.from({ length: count }, (_, i) => ({
    ...original,
    id: "audit-" + i,
    sku: "AUDIT-" + i,
    asin: "B" + String(i).padStart(9, "0"),
    name: "Audit synthetic " + i,
    marketplace: "IN",
    currency: "INR" as const,
    price: 10000,
    cost: 3000,
    stock: 100,
  }));
  w.orders = [];
  w.events = [];
  w.expenses = [];
  w.costPeriods = [];
  w.campaigns = [];
  w.automation = defaultAutomation();
  const s = w.automation;
  s.repricer = {
    ...s.repricer,
    enabled: true,
    mode: "Recommendations",
    maxDailyChanges: 1000,
  };
  const r: RepricingRule = {
    id: "audit-rule",
    name: "Audit deterministic rule",
    enabled: true,
    priority: 10,
    currency: "INR",
    scope: { kind: "All", value: "" },
    strategy,
    minPrice: 5000,
    maxPrice: 15000,
    minProfit: 500,
    marginBps: 1000,
    adjustment: 100,
    maxMoveBps: 5000,
    cooldownMinutes: 30,
    dailyLimit: 5,
    staleMinutes: 60,
    lookbackDays: 14,
    lowVelocity: 1,
    highVelocity: 10,
    fulfillment: "Any",
    increaseWithoutCompetition: false,
    startHour: 0,
    endHour: 24,
    deadbandBps: 0,
    liquidationDate: "2026-11-01",
    targetStock: 0,
  };
  s.rules = [r];
  s.assignments = w.products.map((p) => ({
    productId: p.id,
    ruleIds: [r.id],
    enabled: true,
    enrolled: true,
    protected: false,
    initialPrice: p.price,
    baselineVelocity: 1,
  }));
  s.models = w.products.map((p) => ({
    productId: p.id,
    currency: p.currency,
    feeBps: 1000,
    taxBps: 0,
    fixedFee: 0,
    shipping: 0,
    packaging: 0,
    returns: 0,
    advertising: 0,
    confirmedAt: AUDIT_NOW,
    source: "Simulation",
  }));
  s.observations = w.products.map((p) => ({
    id: "obs-" + p.id,
    productId: p.id,
    observedAt: AUDIT_NOW,
    source: "Simulation",
    ownPrice: p.price,
    ownLanded: p.price,
    ownFulfillment: "FBA",
    ownFeatured: false,
    offers: [
      {
        sellerId: "other",
        price: 9000,
        shipping: 0,
        fulfillment: "FBA",
        featured: true,
        condition: "New",
      },
    ],
  }));
  reviewSimulation(w);
  return {
    w,
    s,
    r,
    p: w.products[0],
    a: s.assignments[0],
    m: s.models[0],
    o: s.observations[0],
  };
}
