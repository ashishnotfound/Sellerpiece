import { expect, it, vi } from "vitest";
import { reprice, minimumPrice, profitAt } from "../src/domain/repricer";
import { executeAutomation } from "../server/automation-engine";
import { automationActionSchema } from "../server/automation-validation";
import { readCompetitorOffers } from "../server/amazon-automation";
import { AmazonClient } from "../server/amazon";
import {
  AUDIT_NOW as now,
  repricerAuditFixture as fixture,
} from "./fixtures/repricer-audit";

it("holds at the configured floor and compares shipping-inclusive competitor prices", () => {
  const { w, p, o } = fixture();
  o.offers[0].price = 1000;
  expect(reprice(w, p, now).after).toBe(5000);
  o.offers = [
    { ...o.offers[0], price: 8000, shipping: 2000 },
    { ...o.offers[0], sellerId: "second", price: 9000, shipping: 0 },
  ];
  expect(reprice(w, p, now).after).toBe(9000);
});
it("pauses missing Featured Offer, pending/suppressed, stale/future observations and missing/stale costs", () => {
  for (const scenario of [
    "featured",
    "pending",
    "suppressed",
    "stale",
    "future",
    "missing-cost",
    "stale-model",
  ] as const) {
    const { w, p, o, m } = fixture(1, "Maximize profit");
    if (scenario === "featured") o.ownFeatured = null;
    if (scenario === "pending") o.pendingUpdate = true;
    if (scenario === "suppressed") o.suppressed = true;
    if (scenario === "stale") o.observedAt = "2026-10-12T10:00:00Z";
    if (scenario === "future") o.observedAt = "2026-10-14T10:00:00Z";
    if (scenario === "missing-cost") p.cost = 0;
    if (scenario === "stale-model")
      m.financial!.validUntil = "2026-10-12T10:00:00Z";
    expect(reprice(w, p, now).rejection, scenario).toBeDefined();
  }
});
it("filters fulfillment, holds conflicting boundaries and rejects wrong-currency rules", () => {
  const { w, p, o, r, a } = fixture();
  r.sameFulfillment = true;
  o.offers[0].fulfillment = "FBM";
  expect(reprice(w, p, now).rejection).toBeDefined();
  r.sameFulfillment = false;
  a.minPrice = 12000;
  a.maxPrice = 10000;
  expect(reprice(w, p, now).rejection).toContain("No safe price");
  a.minPrice = undefined;
  a.maxPrice = undefined;
  r.currency = "USD";
  expect(reprice(w, p, now).rejection).toContain("No eligible");
});
it("invalidates pending approval on rule updates, seller price edits, pause, protection, emergency stop and expiry", () => {
  for (const scenario of [
    "rule",
    "price",
    "pause",
    "protect",
    "stop",
    "expiry",
  ] as const) {
    const { w, p, s, r } = fixture();
    s.repricer.mode = "Manual approval";
    executeAutomation(w, { type: "run", module: "repricer" }, "audit", now);
    const proposal = s.proposals[0];
    if (scenario === "rule")
      executeAutomation(
        w,
        { type: "rule", rule: { ...r, currency: "INR", adjustment: 200 } },
        "audit",
        now,
      );
    if (scenario === "price") p.price = 10001;
    if (scenario === "pause")
      executeAutomation(
        w,
        { type: "pauseListings", productIds: [p.id] },
        "audit",
        now,
      );
    if (scenario === "protect")
      executeAutomation(
        w,
        {
          type: "protection",
          scope: { kind: "SKU", value: p.sku },
          protected: true,
        },
        "audit",
        now,
      );
    if (scenario === "stop")
      executeAutomation(w, { type: "stop" }, "audit", now);
    const approve = () =>
      executeAutomation(
        w,
        { type: "approve", proposalIds: [proposal.id], confirm: true },
        "audit",
        scenario === "expiry" ? "2026-10-13T10:16:00Z" : now,
      );
    if (["rule", "pause", "protect", "stop"].includes(scenario))
      expect(approve).toThrow("stale");
    else {
      approve();
      expect(proposal.status).toBe("Rejected");
    }
    expect(p.price).toBe(scenario === "price" ? 10001 : 10000);
  }
});
it("never applies or authorizes a live price in any existing execution mode", () => {
  for (const mode of [
    "Read only",
    "Recommendations",
    "Dry run",
    "Manual approval",
    "Automatic",
  ] as const) {
    const { w, p, s } = fixture();
    w.mode = "live";
    s.repricer.mode = mode;
    executeAutomation(w, { type: "run", module: "repricer" }, "audit", now);
    if (mode === "Manual approval" && s.proposals[0].status === "Recommended")
      executeAutomation(
        w,
        { type: "approve", proposalIds: [s.proposals[0].id], confirm: true },
        "audit",
        now,
      );
    expect(p.price).toBe(10000);
    expect(s.executions.some((e) => e.status === "Applied (simulation)")).toBe(
      false,
    );
    expect(() =>
      executeAutomation(
        w,
        {
          type: "controls",
          module: "repricer",
          control: { ...s.repricer, mode: "Automatic" },
          confirm: true,
        },
        "audit",
        now,
      ),
    ).toThrow("Automatic live");
  }
});
it("keeps floors safe across minor-unit boundaries under the configured linear cost model", () => {
  const { m } = fixture();
  for (const taxTreatment of [
    "Percentage allocation",
    "GST inclusive",
  ] as const)
    for (const feeBps of [0, 1234, 1700])
      for (const taxBps of [0, 1800]) {
        const model = {
          ...m,
          taxTreatment,
          feeBps,
          taxBps,
          fixedFee: 199,
          shipping: 299,
          packaging: 51,
          returns: 37,
          advertising: 43,
        };
        const floor = minimumPrice(3001, model, 777, 1700);
        for (let price = floor; price < floor + 200; price++) {
          const profit = profitAt(price, 3001, model);
          expect(profit).toBeGreaterThanOrEqual(777);
          expect(BigInt(profit) * 10000n).toBeGreaterThanOrEqual(
            BigInt(price) * 1700n,
          );
        }
      }
});
// Audit probes below document existing limitations; passing does NOT certify them as safe live behavior.
it("R1 regression: fresh settings do not verify very old COGS", () => {
  const { w, p, m } = fixture();
  m.feeBps = 0;
  w.costPeriods = [
    { productId: p.id, currency: "INR", date: "2020-01-01", cost: 3000 },
  ];
  expect(reprice(w, p, now).rejection).toContain("COGS");
  const floor = minimumPrice(3000, m, 500, 1000);
  expect(profitAt(floor, 3000, { ...m, fixedFee: 2000 })).toBeLessThan(0);
});
it("R1 regression: a changed ASIN rejects the old observation identity", () => {
  const { w, p, o } = fixture();
  o.source = "Amazon";
  p.asin = "B999999999";
  expect(reprice(w, p, now).rejection).toContain("identity");
});
it("AUDIT R3: repeated runs create duplicate recommendation intents rather than deduplicating events", () => {
  const { w, s } = fixture();
  executeAutomation(w, { type: "run", module: "repricer" }, "audit", now);
  executeAutomation(w, { type: "run", module: "repricer" }, "audit", now);
  expect(s.proposals).toHaveLength(2);
  expect(s.proposals[0].after).toBe(s.proposals[1].after);
  expect(s.proposals[0].id).not.toBe(s.proposals[1].id);
});
it("R1 regression: recovery requires independent evidence, and core recovery also requires velocity", () => {
  const legacy = fixture();
  legacy.o.offers = [];
  legacy.r.increaseWithoutCompetition = true;
  expect(reprice(legacy.w, legacy.p, now).rejection).toContain("evidence");
  legacy.o.quality!.recoveryEvidence!.noCompetition = true;
  expect(reprice(legacy.w, legacy.p, now).after).toBe(10100);
  const core = fixture(1, "Maximize profit");
  core.o.offers = [];
  core.o.quality!.recoveryEvidence!.noCompetition = true;
  core.r.increaseWithoutCompetition = true;
  expect(reprice(core.w, core.p, now).rejection).toContain(
    "Insufficient sales",
  );
});
it("R1 regression: a wrong marketplace echo is rejected before observations are stored", async () => {
  const { p } = fixture();
  const offer = (sellerId: string) => ({
    SellerId: sellerId,
    SubCondition: "new",
    ListingPrice: { Amount: 100, CurrencyCode: "INR" },
    Shipping: { Amount: 0, CurrencyCode: "INR" },
    IsFulfilledByAmazon: true,
    IsBuyBoxWinner: false,
    IsFeaturedMerchant: false,
  });
  const mock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        payload: {
          ASIN: p.asin,
          SKU: p.sku,
          marketplaceId: "WRONG_MARKETPLACE",
          status: "Success",
          Offers: [offer("own"), offer("other")],
        },
      }),
      { status: 200 },
    ),
  );
  await expect(
    readCompetitorOffers(
      new AmazonClient("sp", "EU", "test", "test", undefined, mock),
      p,
      "own",
      now,
    ),
  ).rejects.toThrow("marketplace");
});
it("AUDIT R6: full-catalog engine runs have no 500-product cap when selection is omitted", () => {
  expect(
    automationActionSchema.safeParse({
      type: "run",
      module: "repricer",
      productIds: Array.from({ length: 501 }, (_, i) => "p" + i),
    }).success,
  ).toBe(false);
  expect(
    automationActionSchema.safeParse({ type: "run", module: "repricer" })
      .success,
  ).toBe(true);
});
it("fails closed on 500 and malformed Amazon responses using isolated transport mocks", async () => {
  const { p } = fixture();
  for (const scenario of ["500", "invalid-json", "invalid-schema"] as const) {
    const mock = vi.fn().mockImplementation(
      async () =>
        new Response(scenario === "invalid-json" ? "{" : "{}", {
          status: scenario === "500" ? 500 : 200,
        }),
    );
    const client = new AmazonClient(
      "sp",
      "EU",
      "test",
      "test",
      undefined,
      mock,
      async () => {},
    );
    await expect(readCompetitorOffers(client, p, "own", now)).rejects.toThrow();
    expect(mock).toHaveBeenCalledTimes(scenario === "500" ? 5 : 1);
  }
});
it("AUDIT R7: a synthetic fee-tier change is not selected by the flat fee model", () => {
  const { m } = fixture();
  const assumed = { ...m, feeBps: 0, fixedFee: 0 };
  // Illustrative economics, not an assertion about any Amazon fee schedule.
  const actualTierFee = (price: number) => (price < 10000 ? 0 : 8000);
  expect(profitAt(9999, 3000, assumed)).toBe(6999);
  expect(profitAt(10000, 3000, assumed)).toBe(7000);
  expect(
    profitAt(10000, 3000, { ...assumed, fixedFee: actualTierFee(10000) }),
  ).toBe(-1000);
});
