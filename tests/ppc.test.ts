import { expect, it } from "vitest";
import {
  optimizeBid,
  optimizeBudget,
  sumAdMetrics,
  estimatedAdContribution,
  profitAcosLimit,
  ppcMetrics,
  keywordSuggestions,
} from "../src/domain/ppc";
import { defaultAutomation } from "../src/domain/automation";
import { createFixture } from "../src/domain/fixtures";
import type { PpcRule, Target } from "../src/domain/automation-types";
const now = "2026-10-13T10:00:00Z";
const rule: PpcRule = {
  id: "r",
  name: "Profit first",
  enabled: true,
  campaignId: "c0",
  priority: 10,
  targetAcosBps: 2000,
  desiredMarginBps: 1000,
  minBid: 100,
  maxBid: 3000,
  changeBps: 1000,
  minClicks: 20,
  minOrders: 2,
  minSpend: 100,
  lookbackDays: 14,
  cooldownMinutes: 60,
  dailyLimit: 5,
  staleMinutes: 60,
  budgetStepBps: 1000,
};
const target: Target = {
  id: "t",
  campaignId: "c0",
  adGroupId: "g",
  kind: "Keyword",
  text: "bottle",
  match: "Exact",
  bid: 1000,
  state: "Active",
  observedAt: now,
  source: "Simulation",
  stats: {
    spend: 1000,
    sales: 20000,
    clicks: 40,
    impressions: 2000,
    orders: 5,
    start: "2026-10-01",
    end: "2026-10-13",
  },
};
function workspace() {
  const w = createFixture();
  w.automation = defaultAutomation();
  const s = w.automation;
  s.ppc.enabled = true;
  s.ppc.mode = "Dry run";
  s.ppc.spendLimit = 100000000;
  s.campaigns = [
    {
      id: "c0",
      productId: "p1",
      name: "test",
      currency: "INR",
      marketplace: "IN",
      type: "Sponsored Products",
      budget: 10000,
      state: "Active",
      observedAt: now,
    },
  ];
  s.models = [
    {
      productId: "p1",
      currency: "INR",
      feeBps: 1700,
      taxBps: 0,
      fixedFee: 0,
      shipping: 0,
      packaging: 0,
      returns: 0,
      advertising: 0,
      confirmedAt: now,
      source: "Simulation",
    },
  ];
  s.ppcRules = [rule];
  s.targets = [target];
  return w;
}
it("recommends bounded budget changes using utilization and profit evidence", () => {
  const w = workspace(),
    s = w.automation!;
  expect(optimizeBudget(w, s.campaigns[0], now).after).toBe(11000);
  s.ppc.maxDailyBudget = 10000;
  expect(optimizeBudget(w, s.campaigns[0], now).rejection).toContain(
    "No permitted",
  );
  s.ppc.spendLimit = 1;
  expect(optimizeBudget(w, s.campaigns[0], now).rejection).toContain(
    "spending limit",
  );
});
it("keeps contribution explicitly estimated and detects aggregate amount overflow", () => {
  const w = workspace();
  expect(estimatedAdContribution(w, "c0", 20000, 1000, now)).not.toBeNull();
  expect(estimatedAdContribution(w, "missing", 20000, 1000, now)).toBeNull();
  expect(() =>
    sumAdMetrics([
      {
        spend: Number.MAX_SAFE_INTEGER,
        sales: 0,
        clicks: 0,
        impressions: 0,
        orders: 0,
      },
      { spend: 1, sales: 0, clicks: 0, impressions: 0, orders: 0 },
    ]),
  ).toThrow("overflow");
});
it("calculates CTR, CPC, conversion and zero denominators without attributing extra revenue", () => {
  expect(
    ppcMetrics({
      spend: 1000,
      sales: 10000,
      clicks: 50,
      impressions: 1000,
      orders: 5,
    }),
  ).toMatchObject({ acos: 10, roas: 10, ctr: 5, cpc: 20, conversion: 10 });
  expect(
    ppcMetrics({ spend: 0, sales: 0, clicks: 0, impressions: 0, orders: 0 })
      .acos,
  ).toBeNull();
});
it("raises profitable bids within caps and lowers spend without orders", () => {
  const w = workspace();
  expect(optimizeBid(w, target, now).after).toBe(1100);
  expect(
    optimizeBid(
      w,
      { ...target, stats: { ...target.stats, sales: 0, orders: 0 } },
      now,
    ).after,
  ).toBe(900);
  expect(profitAcosLimit(w, "c0", rule, now)).toBeLessThanOrEqual(
    rule.targetAcosBps,
  );
});
it("rejects insufficient, stale, disabled or stopped optimization", () => {
  const w = workspace();
  expect(
    optimizeBid(w, { ...target, stats: { ...target.stats, clicks: 1 } }, now)
      .rejection,
  ).toContain("Insufficient");
  expect(
    optimizeBid(w, { ...target, observedAt: "2026-10-01T00:00:00Z" }, now)
      .rejection,
  ).toContain("Stale");
  w.automation!.ppc.emergencyStop = true;
  expect(optimizeBid(w, target, now).rejection).toContain("Emergency");
});
it("suggests negatives from spend/no orders without activating or spending", () => {
  const w = workspace();
  w.automation!.searchTerms = [
    {
      id: "st",
      campaignId: "c0",
      adGroupId: "g",
      text: "irrelevant",
      spend: 500,
      sales: 0,
      clicks: 30,
      orders: 0,
      start: "2026-10-01",
      end: "2026-10-13",
      source: "Simulation",
    },
  ];
  expect(keywordSuggestions(w)[0].action).toBe("Consider negative keyword");
});
