import { describe, expect, it } from "vitest";
import { executeAutomation } from "../server/automation-engine";
import { automationActionSchema } from "../server/automation-validation";
import { defaultAutomation } from "../src/domain/automation";
import { createFixture } from "../src/domain/fixtures";
const now = "2026-10-13T10:00:00Z";
function ready() {
  const w = createFixture();
  w.automation = defaultAutomation();
  const s = w.automation;
  executeAutomation(w, { type: "seedSimulation" }, "owner", now);
  executeAutomation(
    w,
    {
      type: "rule",
      rule: {
        id: "r",
        currency: "INR",
        name: "Test",
        enabled: true,
        priority: 10,
        scope: { kind: "All", value: "" },
        strategy: "Undercut lowest",
        minPrice: 40000,
        maxPrice: 150000,
        minProfit: 5000,
        marginBps: 1000,
        adjustment: 100,
        maxMoveBps: 2000,
        cooldownMinutes: 60,
        dailyLimit: 3,
        staleMinutes: 60,
        lookbackDays: 14,
        lowVelocity: 1,
        highVelocity: 10,
        fulfillment: "Any",
        increaseWithoutCompetition: false,
        startHour: 0,
        endHour: 24,
      },
    },
    "owner",
    now,
  );
  executeAutomation(
    w,
    { type: "assignment", productIds: ["p1"], ruleIds: ["r"], enabled: true },
    "owner",
    now,
  );
  executeAutomation(
    w,
    {
      type: "controls",
      module: "repricer",
      control: { ...s.repricer, enabled: true, mode: "Manual approval" },
      confirm: true,
    },
    "owner",
    now,
  );
  return w;
}
describe("automation execution safety", () => {
  it("rejects unsupported negative/product targeting and creates valid negatives paused", () => {
    const w = ready(), target = { campaignId: "c0", adGroupId: "sim-group:c0", kind: "Negative keyword" as const, text: "irrelevant new term", match: "Broad" as const, bid: 0 };
    expect(() => executeAutomation(w, { type: "target", target }, "owner", now)).toThrow("Exact/Phrase");
    expect(() => executeAutomation(w, { type: "target", target: { ...target, kind: "Product", text: "invalid", match: "Exact", bid: 100 } }, "owner", now)).toThrow("exact ASINs");
    executeAutomation(w, { type: "target", target: { ...target, match: "Exact" } }, "owner", now);
    expect(w.automation!.targets.at(-1)?.state).toBe("Paused");
  });
  it("bulk pauses simulation campaigns without touching financial records", () => {
    const w = ready(),
      s = w.automation!,
      ids = s.campaigns.slice(0, 2).map((c) => c.id),
      before = JSON.stringify(w.events);
    s.campaigns
      .filter((c) => ids.includes(c.id))
      .forEach((c) => {
        c.state = "Active";
      });
    executeAutomation(
      w,
      { type: "bulkChange", entityIds: ids, field: "state", value: 0 },
      "owner",
      now,
    );
    expect(
      s.campaigns
        .filter((c) => ids.includes(c.id))
        .every((c) => c.state === "Paused"),
    ).toBe(true);
    expect(JSON.stringify(w.events)).toBe(before);
  });
  it("requires explicit enablement and keeps dry runs separate from real prices and finances", () => {
    const w = ready(),
      s = w.automation!;
    expect(() =>
      executeAutomation(
        w,
        {
          type: "controls",
          module: "repricer",
          control: { ...s.repricer, mode: "Automatic" },
          confirm: false,
        },
        "owner",
        now,
      ),
    ).toThrow();
    const price = w.products[0].price,
      before = JSON.stringify([w.events, w.expenses, w.cashEntries]);
    executeAutomation(
      w,
      {
        type: "controls",
        module: "repricer",
        control: { ...s.repricer, mode: "Dry run" },
        confirm: true,
      },
      "owner",
      now,
    );
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: ["p1"] },
      "owner",
      now,
    );
    expect(s.proposals.at(-1)?.status).toBe("Simulated");
    expect(w.products[0].price).toBe(price);
    expect(JSON.stringify([w.events, w.expenses, w.cashEntries])).toBe(before);
  });
  it("binds approvals to current proposals and applies a simulation exactly once", () => {
    const w = ready(),
      s = w.automation!,
      before = w.products[0].price;
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: ["p1"] },
      "owner",
      now,
    );
    const id = s.proposals.at(-1)!.id;
    executeAutomation(
      w,
      { type: "approve", proposalIds: [id], confirm: true },
      "owner",
      now,
    );
    executeAutomation(
      w,
      { type: "approve", proposalIds: [id], confirm: true },
      "owner",
      now,
    );
    expect(w.products[0].price).toBe(before - 200);
    expect(s.approvals).toHaveLength(1);
    expect(
      s.executions.filter((e) => e.status === "Applied (simulation)"),
    ).toHaveLength(1);
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: ["p1"] },
      "owner",
      now,
    );
    expect(s.proposals.at(-1)?.rejection).toContain("Cooldown");
  });
  it("invalidates pending approvals on protection or emergency-stop changes", () => {
    const w = ready(),
      s = w.automation!,
      before = w.products[0].price;
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: ["p1"] },
      "owner",
      now,
    );
    const id = s.proposals.at(-1)!.id;
    executeAutomation(
      w,
      {
        type: "protection",
        scope: { kind: "ASIN", value: w.products[0].asin },
        protected: true,
      },
      "owner",
      now,
    );
    expect(() =>
      executeAutomation(
        w,
        { type: "approve", proposalIds: [id], confirm: true },
        "owner",
        now,
      ),
    ).toThrow("stale");
    executeAutomation(w, { type: "stop" }, "owner", now);
    executeAutomation(
      w,
      { type: "run", module: "repricer", productIds: ["p1"] },
      "owner",
      now,
    );
    expect(s.proposals.at(-1)?.rejection).toContain("Emergency");
    expect(w.products[0].price).toBe(before);
  });
  it("rejects unknown settings and unbounded prices at the API boundary", () => {
    expect(
      automationActionSchema.safeParse({
        type: "assignment",
        productIds: ["p1"],
        ruleIds: [],
        enabled: true,
        protected: false,
      }).success,
    ).toBe(false);
    expect(
      automationActionSchema.safeParse({
        type: "manualChange",
        entityId: "c0",
        field: "budget",
        value: -1,
      }).success,
    ).toBe(false);
  });
  it("enforces campaign budget caps and creates campaigns paused", () => {
    const w = ready(),
      s = w.automation!;
    expect(() =>
      executeAutomation(
        w,
        {
          type: "campaign",
          campaign: {
            name: "Too much",
            productId: "p1",
            budget: s.ppc.maxDailyBudget + 1,
          },
        },
        "owner",
        now,
      ),
    ).toThrow("cap");
    executeAutomation(
      w,
      {
        type: "campaign",
        campaign: { name: "New", productId: "p1", budget: 5000 },
      },
      "owner",
      now,
    );
    expect(s.campaigns.at(-1)?.state).toBe("Paused");
  });
  it("never substitutes fixture data or simulated mutations in live mode", () => {
    const w = ready();
    w.mode = "live";
    expect(() =>
      executeAutomation(w, { type: "seedSimulation" }, "owner", now),
    ).toThrow();
    expect(() =>
      executeAutomation(
        w,
        {
          type: "controls",
          module: "ppc",
          control: { ...w.automation!.ppc, enabled: true, mode: "Automatic" },
          confirm: true,
        },
        "owner",
        now,
      ),
    ).toThrow("live");
  });
});
