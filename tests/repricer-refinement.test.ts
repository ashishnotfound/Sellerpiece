import { describe, it, expect } from "vitest";
import { createFixture } from "../src/domain/fixtures";
import { defaultAutomation } from "../src/domain/automation";
import { reviewSimulation } from "../src/domain/repricer-simulation";
import {
  effectiveBounds,
  formulaPrice,
  latestObservation,
  velocityAt,
  ownership24h,
} from "../src/domain/repricer-profiles";
import { reprice, profitAt, selectRule } from "../src/domain/repricer";
import { executeAutomation } from "../server/automation-engine";
import { automationActionSchema } from "../server/automation-validation";
import type { RepricingRule } from "../src/domain/automation-types";
const now = "2026-10-13T10:00:00Z";
describe("explicit listing enrollment", () => {
  it("names the actual conflicting boundaries rather than guessing that profit caused the conflict", () => {
    const { w, p, r, a } = ready();
    a.sellerCentralMin = 14000;
    a.maxPrice = 13000;
    expect(() => effectiveBounds(w, p, r, now)).toThrow(
      "minimum floor 140.00 INR from Configured Seller Central bounds exceeds maximum 130.00 INR from Product maximum override",
    );
    expect(reprice(w, p, now).rejection).toContain(
      "Configured Seller Central bounds",
    );
  });
  it("assigns exactly three distinct SKUs without enrolling or changing any catalog price", () => {
    const { w, r } = ready();
    w.automation!.assignments = [];
    w.products[1].asin = w.products[0].asin;
    const ids = w.products
      .filter((p) => p.currency === "INR")
      .slice(0, 3)
      .map((p) => p.id);
    const result = executeAutomation(
      w,
      { type: "rule", rule: { ...r, currency: "INR" }, productIds: ids },
      "owner",
      now,
    );
    expect(result.automation!.assignments.map((a) => a.productId)).toEqual(ids);
    expect(
      result.automation!.assignments.every(
        (a) => a.enrolled === false && !a.enabled,
      ),
    ).toBe(true);
    expect(result.products).toEqual(w.products);
    expect(selectRule(result.products[0], result.automation!)).toBeUndefined();
    expect(selectRule(result.products[0], result.automation!, true)?.id).toBe(
      r.id,
    );
  });
  it("enrolls paused, resumes explicitly, then excludes a removed listing while keeping protection and overrides", () => {
    const { w, p, r } = ready();
    const enroll = executeAutomation(
      w,
      {
        type: "assignment",
        productIds: [p.id],
        ruleIds: [r.id],
        enabled: false,
        enrolled: true,
      },
      "owner",
      now,
    );
    expect(enroll.automation!.assignments[0].enrolled).toBe(true);
    expect(reprice(enroll, p, now).rejection).toBeDefined();
    const resume = executeAutomation(
      enroll,
      {
        type: "assignment",
        productIds: [p.id],
        ruleIds: [r.id],
        enabled: true,
        enrolled: true,
      },
      "owner",
      now,
    );
    expect(reprice(resume, p, now).rejection).toBeUndefined();
    resume.automation!.assignments[0].protected = true;
    resume.automation!.assignments[0].minPrice = 6000;
    const removed = executeAutomation(
      resume,
      {
        type: "assignment",
        productIds: [p.id],
        ruleIds: [r.id],
        enabled: false,
        enrolled: false,
      },
      "owner",
      now,
    );
    expect(removed.automation!.assignments[0]).toMatchObject({
      enrolled: false,
      enabled: false,
      protected: true,
      minPrice: 6000,
      ruleIds: [r.id],
    });
    removed.automation!.assignments[0].enabled = true;
    expect(selectRule(p, removed.automation!)).toBeUndefined();
    expect(reprice(removed, p, now).rejection).toBeDefined();
  });
  it("saves profile and product boundaries atomically without enrollment, and rejects other currencies", () => {
    const { w, p, r } = ready();
    w.automation!.assignments = [];
    const edited = executeAutomation(
      w,
      {
        type: "listingBounds",
        productId: p.id,
        ruleId: r.id,
        minPrice: 6000,
        maxPrice: 14000,
      },
      "owner",
      now,
    );
    expect(edited.automation!.assignments[0]).toMatchObject({
      enrolled: false,
      enabled: false,
      minPrice: 6000,
      maxPrice: 14000,
      ruleIds: [r.id],
    });
    const foreign = w.products.find((p) => p.currency === "USD")!;
    expect(() =>
      executeAutomation(
        w,
        {
          type: "assignment",
          productIds: [foreign.id],
          ruleIds: [r.id],
          enabled: false,
        },
        "owner",
        now,
      ),
    ).toThrow("currency");
    expect(() =>
      executeAutomation(
        w,
        { type: "listingBounds", productId: foreign.id, ruleId: r.id },
        "owner",
        now,
      ),
    ).toThrow("currency");
  });
  it("rechecks enrollment at approval time", () => {
    const { w, p, r } = ready();
    const run = executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: [p.id] },
      "owner",
      now,
    );
    const proposal = run.automation!.proposals.find(
      (p) => p.status === "Recommended",
    )!;
    expect(proposal).toBeDefined();
    const removed = executeAutomation(
      run,
      {
        type: "assignment",
        productIds: [p.id],
        ruleIds: [r.id],
        enabled: false,
        enrolled: false,
      },
      "owner",
      now,
    );
    removed.automation!.proposals.find((p) => p.id === proposal.id)!.revision =
      removed.automation!.revision;
    const approved = executeAutomation(
      removed,
      { type: "approve", proposalIds: [proposal.id], confirm: true },
      "owner",
      now,
    );
    expect(approved.products[0].price).toBe(p.price);
    expect(approved.automation!.executions.at(-1)).toMatchObject({
      status: "Rejected",
    });
  });
});
function ready(strategy: RepricingRule["strategy"] = "Maximize profit") {
  const w = createFixture(),
    p = w.products[0];
  p.price = 10000;
  p.cost = 3000;
  w.automation = defaultAutomation();
  const s = w.automation;
  s.repricer.enabled = true;
  s.repricer.mode = "Manual approval";
  const r: RepricingRule = {
    id: "r",
    name: "Profit profile",
    currency: "INR",
    enabled: true,
    priority: 10,
    scope: { kind: "All", value: "" },
    strategy,
    minPrice: 5000,
    maxPrice: 15000,
    minProfit: 1000,
    marginBps: 1000,
    adjustment: 100,
    maxMoveBps: 2000,
    cooldownMinutes: 1,
    dailyLimit: 20,
    staleMinutes: 60,
    lookbackDays: 14,
    lowVelocity: 1,
    highVelocity: 5,
    fulfillment: "Any",
    increaseWithoutCompetition: false,
    startHour: 0,
    endHour: 24,
    increaseIntervalMinutes: 10,
    deadbandBps: 10,
    liquidationDate: "2026-11-13",
    targetStock: 0,
  };
  s.rules = [r];
  s.assignments = [
    {
      productId: p.id,
      ruleIds: [r.id],
      enabled: true,
      protected: false,
      initialPrice: 10000,
      baselineVelocity: 3,
    },
  ];
  s.models = [
    {
      productId: p.id,
      currency: p.currency,
      feeBps: 1500,
      taxBps: 0,
      fixedFee: 429,
      shipping: 100,
      packaging: 20,
      returns: 50,
      advertising: 0,
      source: "Simulation",
      confirmedAt: now,
    },
  ];
  s.observations = [
    {
      id: "o",
      productId: p.id,
      observedAt: now,
      source: "Simulation",
      ownPrice: 10000,
      ownLanded: 10000,
      ownFeatured: false,
      ownFulfillment: "FBM",
      offers: [
        {
          sellerId: "competitor",
          price: 9900,
          shipping: 0,
          featured: true,
          fulfillment: "FBA",
          condition: "New",
        },
      ],
    },
  ];
  w.costPeriods = [];
  reviewSimulation(w);
  return {
    w,
    p,
    s,
    r,
    o: s.observations[0],
    a: s.assignments[0],
    m: s.models[0],
  };
}
describe("documented repricer profiles and strategies", () => {
  it("scopes sales velocity to the listing marketplace and currency", () => {
    const { w, p } = ready("Sales velocity");
    const order = {
      id: "other-market",
      productId: p.id,
      date: "2026-10-13",
      marketplace: "OTHER",
      currency: p.currency,
      units: 140,
      sales: 140000,
      status: "Shipped" as const,
      fulfillment: "FBM" as const,
      payment: "Prepaid" as const,
    };
    w.orders = [order];
    expect(velocityAt(w, p, now, 14)).toBe(0);
    expect(reprice(w, p, now).after).toBeLessThan(p.price);
    order.marketplace = p.marketplace;
    expect(velocityAt(w, p, now, 14)).toBe(10);
    expect(reprice(w, p, now).after).toBeGreaterThan(p.price);
    order.currency = p.currency === "INR" ? "USD" : "INR";
    expect(velocityAt(w, p, now, 14)).toBe(0);
    expect(reprice(w, p, now).after).toBeLessThan(p.price);
  });
  it("pauses without reassigning profiles, clearing overrides or protections, and keeps paused profiles discoverable", () => {
    const { w, s, p, a, r } = ready();
    a.minPrice = 7000;
    a.maxPrice = 14000;
    a.protected = true;
    const before = structuredClone(w.events);
    executeAutomation(
      w,
      { type: "pauseListings", productIds: [p.id] },
      "owner",
      now,
    );
    expect(s.assignments[0]).toMatchObject({
      enabled: false,
      ruleIds: [r.id],
      protected: true,
      minPrice: 7000,
      maxPrice: 14000,
      initialPrice: 10000,
    });
    expect(selectRule(p, s)).toBeUndefined();
    expect(selectRule(p, s, true)?.id).toBe(r.id);
    r.enabled = false;
    expect(selectRule(p, s, true)?.id).toBe(r.id);
    expect(w.events).toEqual(before);
  });
  it("requires representative 24-hour ownership coverage and does not turn unknown gaps into losses", () => {
    const { s, o } = ready();
    expect(ownership24h(s, o.productId, now, 60).share).toBeNull();
    s.observations = Array.from({ length: 24 }, (_, i) => ({
      ...o,
      id: String(i),
      observedAt: new Date(Date.parse(now) - (24 - i) * 3600000).toISOString(),
      ownFeatured: i < 12,
    }));
    expect(ownership24h(s, o.productId, now, 60)).toEqual({
      coverage: 1,
      share: 50,
    });
    s.observations = s.observations.map((x) => ({ ...x, ownFeatured: null }));
    expect(ownership24h(s, o.productId, now, 60)).toEqual({
      coverage: 0,
      share: null,
    });
  });
  it("keeps protected listings, emergency stops, schedules and stale costs ahead of all core strategies", () => {
    for (const strategy of [
      "Maximize profit",
      "Maximize sales",
      "Liquidation",
    ] as const) {
      const { w, s, p, r, m, a } = ready(strategy);
      a.protected = true;
      expect(reprice(w, p, now).rejection).toContain("Protected");
      a.protected = false;
      s.repricer.emergencyStop = true;
      expect(reprice(w, p, now).rejection).toContain("Emergency");
      s.repricer.emergencyStop = false;
      r.startHour = 11;
      expect(reprice(w, p, now).rejection).toContain("schedule");
      r.startHour = 0;
      m.financial!.validUntil = "2026-10-12T10:00:00Z";
      expect(reprice(w, p, now).rejection).toContain("Stale financial");
    }
  });
  it("accepts overnight UTC windows and keeps their end exclusive", () => {
    const { w, p, r } = ready();
    r.startHour = 22;
    r.endHour = 11;
    expect(
      automationActionSchema.safeParse({ type: "rule", rule: r }).success,
    ).toBe(true);
    expect(reprice(w, p, now).rejection ?? "").not.toContain("schedule");
    expect(reprice(w, p, "2026-10-13T11:00:00Z").rejection).toContain(
      "schedule",
    );
    expect(reprice(w, p, "2026-10-13T22:00:00Z").rejection ?? "").not.toContain(
      "schedule",
    );
  });
  it("uses fixed overrides even when the inherited formula itself is unsolvable", () => {
    const { w, p, r, a } = ready();
    r.minFormula = { kind: "Margin", value: 9900 };
    r.maxFormula = { kind: "Margin", value: 9900 };
    a.minPrice = 7000;
    a.maxPrice = 12000;
    expect(effectiveBounds(w, p, r, now)).toMatchObject({
      min: 7000,
      max: 12000,
    });
  });
  it("applies landed competitive thresholds after shipping and pauses if the initial reference is missing", () => {
    const { w, p, o, a, r } = ready();
    o.ownLanded = 11000;
    w.automation!.models[0].financial!.components.find(
      (c) => c.id === "customerShipping",
    )!.amount = 1000;
    o.competitiveThreshold = 13000;
    expect(effectiveBounds(w, p, r, now).max).toBe(12000);
    delete a.initialPrice;
    expect(reprice(w, p, now).rejection).toContain("Initial price reference");
  });
  it("runs independent core strategies on two SKUs in the same batch", () => {
    const { w, s, p, r, o, m } = ready();
    const second = w.products[1];
    second.price = 10000;
    second.cost = 3000;
    s.rules.push({
      ...r,
      id: "sales",
      name: "Sales",
      strategy: "Maximize sales",
    });
    s.assignments.push({
      productId: second.id,
      ruleIds: ["sales"],
      enabled: true,
      protected: false,
      initialPrice: 10000,
    });
    s.models.push({ ...m, productId: second.id });
    s.observations.push({ ...o, id: "second", productId: second.id });
    reviewSimulation(w);
    o.ownFeatured = true;
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: [p.id, second.id] },
      "owner",
      now,
    );
    expect(s.proposals.find((x) => x.entityId === p.id)?.after).toBeGreaterThan(
      10000,
    );
    expect(s.proposals.find((x) => x.entityId === second.id)?.after).toBe(9900);
  });
  it("paces upward tests and recomputes on Buy Box loss instead of oscillating blindly", () => {
    const { w, s, p, o } = ready();
    o.ownFeatured = true;
    executeAutomation(
      w,
      {
        type: "controls",
        module: "repricer",
        control: { ...s.repricer, mode: "Automatic" },
        confirm: true,
      },
      "owner",
      now,
    );
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: [p.id] },
      "owner",
      now,
    );
    const raised = p.price;
    expect(raised).toBeGreaterThan(10000);
    expect(reprice(w, p, "2026-10-13T10:02:00Z").rejection).toContain(
      "interval",
    );
    o.ownFeatured = false;
    expect(reprice(w, p, "2026-10-13T10:02:00Z").after).toBeLessThan(raised);
  });
  it("extracts inclusive non-recoverable GST instead of charging the rate again on gross", () => {
    const { m, p } = ready();
    const gst = {
      ...m,
      feeBps: 0,
      taxBps: 1800,
      taxTreatment: "GST inclusive" as const,
      fixedFee: 0,
      shipping: 0,
      packaging: 0,
      returns: 0,
    };
    expect(profitAt(11800, p.cost, gst)).toBe(7000);
    const price = formulaPrice({ kind: "Margin", value: 3000 }, p.cost, gst, 0);
    for (let candidate = price; candidate < price + 500; candidate++)
      expect(
        BigInt(profitAt(candidate, p.cost, gst)) * 10000n,
      ).toBeGreaterThanOrEqual(BigInt(candidate) * 3000n);
  });
  it("duplicates without enabling or assignments, and refuses deletion of assigned profiles", () => {
    const { w, s, r } = ready();
    executeAutomation(w, { type: "duplicateRule", ruleId: r.id }, "owner", now);
    expect(s.rules).toHaveLength(2);
    expect(s.rules[1].enabled).toBe(false);
    expect(s.assignments[0].ruleIds).toEqual([r.id]);
    expect(() =>
      executeAutomation(
        w,
        { type: "deleteRule", ruleId: r.id, confirm: true },
        "owner",
        now,
      ),
    ).toThrow("Unassign");
    executeAutomation(
      w,
      { type: "deleteRule", ruleId: s.rules[1].id, confirm: true },
      "owner",
      now,
    );
    expect(s.rules).toHaveLength(1);
  });
  it("preserves product overrides and protection through reassignment; captures initial price only on enable", () => {
    const { w, s, p, a } = ready();
    a.enabled = false;
    a.protected = true;
    executeAutomation(
      w,
      {
        type: "listingBounds",
        productId: p.id,
        minPrice: 8000,
        maxPrice: 12000,
      },
      "owner",
      now,
    );
    executeAutomation(
      w,
      { type: "assignment", productIds: [p.id], ruleIds: ["r"], enabled: true },
      "owner",
      now,
    );
    expect(s.assignments[0]).toMatchObject({
      minPrice: 8000,
      maxPrice: 12000,
      protected: true,
      initialPrice: 10000,
    });
    p.price = 11000;
    executeAutomation(
      w,
      { type: "assignment", productIds: [p.id], ruleIds: ["r"], enabled: true },
      "owner",
      now,
    );
    expect(s.assignments[0].initialPrice).toBe(10000);
    executeAutomation(
      w,
      { type: "listingBounds", productId: p.id },
      "owner",
      now,
    );
    expect(s.assignments[0].minPrice).toBeUndefined();
  });
  it("rejects invalid formulas, impossible product ranges and forged initial prices at the API boundary", () => {
    const { r } = ready();
    expect(
      automationActionSchema.safeParse({
        type: "rule",
        rule: { ...r, minFormula: { kind: "Margin", value: 10000 } },
      }).success,
    ).toBe(false);
    expect(
      automationActionSchema.safeParse({
        type: "listingBounds",
        productId: "p1",
        minPrice: 11000,
        maxPrice: 9000,
      }).success,
    ).toBe(false);
    expect(
      automationActionSchema.safeParse({
        type: "listingBounds",
        productId: "p1",
        initialPrice: 100000,
      }).success,
    ).toBe(false);
  });
  it("rechecks stricter product boundaries at approval and retains the profile name in immutable price history", () => {
    const { w, s, p, r } = ready();
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: [p.id] },
      "owner",
      now,
    );
    const proposal = s.proposals.at(-1)!;
    expect(proposal.status).toBe("Recommended");
    s.assignments[0].minPrice = 9950;
    executeAutomation(
      w,
      { type: "approve", proposalIds: [proposal.id], confirm: true },
      "owner",
      now,
    );
    expect(proposal.status).toBe("Rejected");
    expect(p.price).toBe(10000);
    expect(s.executions.at(-1)?.ruleName).toBe(r.name);
  });
  it("solves ROI and margin with candidate percentage fees and keeps markup behind the profit floor", () => {
    const { w, p, r, m } = ready();
    expect(
      formulaPrice({ kind: "COGS markup", value: 4000 }, p.cost, m, 0),
    ).toBe(4200);
    for (const kind of ["ROI", "Margin"] as const) {
      const price = formulaPrice({ kind, value: 3000 }, p.cost, m, 0);
      expect(
        BigInt(profitAt(price, p.cost, m)) * 10000n,
      ).toBeGreaterThanOrEqual(BigInt(kind === "ROI" ? p.cost : price) * 3000n);
    }
    r.minFormula = { kind: "COGS markup", value: 1000 };
    r.minProfit = 2000;
    expect(effectiveBounds(w, p, r, now).min).toBeGreaterThan(3300);
  });
  it("inherits formula limits but fixed product overrides cannot bypass profit or provider safety", () => {
    const { w, p, r, a, o } = ready();
    r.minFormula = { kind: "COGS markup", value: 9900 };
    r.maxFormula = { kind: "COGS markup", value: 30000 };
    expect(effectiveBounds(w, p, r, now).min).toBe(5970);
    a.minPrice = 5500;
    a.maxPrice = 14000;
    a.sellerCentralMin = 6000;
    a.sellerCentralMax = 13000;
    o.competitiveThreshold = 12000;
    o.medianPrice90d = 9000;
    expect(effectiveBounds(w, p, r, now)).toMatchObject({
      min: 6000,
      max: 11250,
    });
    a.maxPrice = 4000;
    expect(() => effectiveBounds(w, p, r, now)).toThrow("No safe price");
  });
  it("profit strategy steps down on loss and shrinks upward testing as prices climb", () => {
    const { w, p, o } = ready();
    expect(reprice(w, p, now).after).toBe(9900);
    o.ownFeatured = true;
    const first = reprice(w, p, now);
    expect(first.after).toBeGreaterThan(p.price);
    p.price = 14000;
    o.ownPrice = 14000;
    o.ownLanded = 14000;
    const high = reprice(w, p, now);
    expect(high.after - p.price).toBeLessThan(first.after - 10000);
  });
  it("sales strategy follows the Featured Offer and holds prices within its deadband", () => {
    const { w, p, o } = ready("Maximize sales");
    expect(reprice(w, p, now).after).toBe(9900);
    o.offers[0].price = p.price - 5;
    expect(reprice(w, p, now).rejection).toMatch(/hold|deadband/i);
  });
  it("liquidation uses target stock and deadline pace, reducing only when behind", () => {
    const { w, p, r } = ready("Liquidation");
    p.stock = 10000;
    const d = reprice(w, p, now);
    expect(d.after).toBeLessThan(p.price);
    expect(d.reason).toContain("Liquidation");
    r.targetStock = p.stock;
    expect(reprice(w, p, now).rejection).toContain("target");
    r.targetStock = 0;
    r.liquidationDate = "2026-10-12";
    expect(reprice(w, p, now).rejection).toContain("date");
  });
  it("single-seller tests require velocity evidence and never invent competing offers", () => {
    const { w, p, o, a, r } = ready();
    o.offers = [];
    o.quality!.recoveryEvidence!.noCompetition = true;
    w.orders = [];
    expect(reprice(w, p, now).rejection).toMatch(/velocity|evidence/i);
    w.orders = [
      {
        id: "order",
        productId: p.id,
        date: "2026-10-13",
        marketplace: p.marketplace,
        currency: p.currency,
        units: 100,
        sales: 100000,
        status: "Shipped",
        fulfillment: "FBM",
        payment: "Prepaid",
      },
    ];
    expect(velocityAt(w, p, now, 14)).toBeGreaterThan(a.baselineVelocity!);
    expect(reprice(w, p, now).rejection).toContain(
      "upward testing is disabled",
    );
    r.increaseWithoutCompetition = true;
    expect(reprice(w, p, now).after).toBeGreaterThan(p.price);
    expect(o.offers).toEqual([]);
  });
  it("unavailable Buy Box, suppressed and pending listings pause; filtering everything does not become single-seller", () => {
    const { w, o, r, p } = ready();
    o.ownFeatured = null;
    expect(reprice(w, p, now).rejection).toContain("ownership");
    o.ownFeatured = false;
    o.pendingUpdate = true;
    expect(reprice(w, p, now).rejection).toContain("Pending");
    o.pendingUpdate = false;
    o.suppressed = true;
    expect(reprice(w, p, now).rejection).toContain("Suppressed");
    o.suppressed = false;
    r.sameFulfillment = true;
    expect(reprice(w, p, now).rejection).toContain("eligible");
    r.sameFulfillment = false;
    r.minSellerRating = 90;
    expect(reprice(w, p, now).rejection).toContain("eligible");
  });
  it("initial-price envelope and changing costs constrain every strategy", () => {
    for (const strategy of [
      "Maximize profit",
      "Maximize sales",
      "Liquidation",
    ] as const) {
      const { w, p, r, a } = ready(strategy);
      a.initialPrice = 5000;
      expect(effectiveBounds(w, p, r, now).max).toBe(7500);
      w.costPeriods = [
        { productId: p.id, currency: "INR", date: "2026-10-13", cost: 20000 },
      ];
      expect(reprice(w, p, now).rejection).toBeDefined();
    }
  });
  it("selects latest timestamp rather than insertion order", () => {
    const { s, o } = ready();
    s.observations.push({
      ...o,
      id: "old",
      observedAt: "2026-10-13T09:00:00Z",
    });
    expect(latestObservation(s, o.productId)?.id).toBe("o");
  });
});
