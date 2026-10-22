import { describe, expect, it } from "vitest";
import {
  minimumPrice,
  profitAt,
  reprice,
  selectRule,
  isProtected,
  costAt,
} from "../src/domain/repricer";
import { defaultAutomation } from "../src/domain/automation";
import { reviewSimulation } from "../src/domain/repricer-simulation";
import { createFixture } from "../src/domain/fixtures";
import type { CostModel, RepricingRule } from "../src/domain/automation-types";
const now = "2026-10-13T10:00:00Z";
const model: CostModel = {
  productId: "p1",
  currency: "INR",
  feeBps: 1700,
  taxBps: 0,
  fixedFee: 1000,
  shipping: 3000,
  packaging: 500,
  returns: 500,
  advertising: 1000,
  confirmedAt: now,
  source: "Simulation",
};
const rule: RepricingRule = {
  id: "r1",
  name: "Competitive",
  enabled: true,
  priority: 10,
  scope: { kind: "All", value: "" },
  strategy: "Undercut lowest",
  minPrice: 40000,
  maxPrice: 150000,
  minProfit: 10000,
  marginBps: 2000,
  adjustment: 100,
  maxMoveBps: 2000,
  cooldownMinutes: 60,
  dailyLimit: 5,
  staleMinutes: 30,
  lookbackDays: 14,
  lowVelocity: 1,
  highVelocity: 10,
  fulfillment: "Any",
  increaseWithoutCompetition: false,
  startHour: 0,
  endHour: 24,
};
describe("profit protected repricing", () => {
  it("applies cost changes on the seller's calendar date across India midnight", () => {
    const w = createFixture(),
      p = w.products[0];
    w.costPeriods = [
      { productId: p.id, currency: "INR", date: "2026-10-12", cost: 100 },
      { productId: p.id, currency: "INR", date: "2026-10-13", cost: 90000 },
    ];
    expect(costAt(w, p, "2026-10-12T20:00:00Z")).toBe(90000);
    w.preferences.timezone = "UTC";
    expect(costAt(w, p, "2026-10-12T20:00:00Z")).toBe(100);
  });
  it("keeps the conservative floor safe across fee/tax rounding boundaries", () => {
    const combined = { ...model, taxBps: 700 };
    const floor = minimumPrice(30000, combined, 10000, 2000);
    for (let p = floor; p < floor + 200; p++) {
      expect(profitAt(p, 30000, combined)).toBeGreaterThanOrEqual(10000);
      expect(
        BigInt(profitAt(p, 30000, combined)) * 10000n,
      ).toBeGreaterThanOrEqual(BigInt(p) * 2000n);
    }
  });
  it("computes a conservative safe minor-unit price including percentage rounding", () => {
    const price = minimumPrice(30000, model, 10000, 2000);
    expect(profitAt(price, 30000, model)).toBeGreaterThanOrEqual(10000);
    expect(profitAt(price, 30000, model) * 10000).toBeGreaterThanOrEqual(
      price * 2000,
    );
    expect(price).toBe(57145);
    expect(() =>
      minimumPrice(30000, { ...model, feeBps: 9000 }, 0, 2000),
    ).toThrow();
  });
  it("selects explicit assignment priority and scope deterministically", () => {
    const w = createFixture(),
      s = defaultAutomation();
    s.rules = [
      rule,
      { ...rule, id: "sku", scope: { kind: "SKU", value: w.products[0].sku } },
    ];
    s.assignments = [
      {
        productId: "p1",
        enabled: true,
        ruleIds: ["r1", "sku"],
        protected: false,
      },
    ];
    expect(selectRule(w.products[0], s)?.id).toBe("sku");
    s.rules[0].priority = 20;
    expect(selectRule(w.products[0], s)?.id).toBe("r1");
  });
  it("compares landed offers and enforces floor/max, protection, stale data and movement limits", () => {
    const w = createFixture(),
      s = defaultAutomation();
    w.automation = s;
    s.repricer.enabled = true;
    s.repricer.mode = "Dry run";
    s.rules = [rule];
    s.models = [model];
    s.assignments = [
      { productId: "p1", enabled: true, ruleIds: ["r1"], protected: false },
    ];
    s.observations = [
      {
        id: "o1",
        productId: "p1",
        observedAt: now,
        ownLanded: w.products[0].price,
        ownFeatured: null,
        source: "Simulation",
        offers: [
          {
            sellerId: "other",
            price: w.products[0].price - 200,
            shipping: 50,
            fulfillment: "FBA",
            featured: true,
            condition: "New",
          },
        ],
      },
    ];
    reviewSimulation(w);
    expect(reprice(w, w.products[0], now).after).toBe(
      w.products[0].price - 250,
    );
    s.protections = [{ kind: "Group", value: w.products[0].group }];
    expect(isProtected(w.products[0], s)).toBe(true);
    expect(reprice(w, w.products[0], now).rejection).toContain("Protected");
    s.protections = [];
    s.observations[0].observedAt = "2026-10-12T10:00:00Z";
    expect(reprice(w, w.products[0], now).rejection).toContain("Stale");
    s.observations[0].observedAt = now;
    s.rules[0].maxPrice = 10;
    expect(reprice(w, w.products[0], now).rejection).toContain("floor");
    s.rules[0].maxPrice = 150000;
    s.observations[0].offers[0].price = 1;
    s.rules[0].maxMoveBps = 1;
    expect(reprice(w, w.products[0], now).rejection).toContain("movement");
  });
});
