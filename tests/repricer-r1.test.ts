import { expect, it } from "vitest";
import {
  repricerAuditFixture,
  AUDIT_NOW as now,
} from "./fixtures/repricer-audit";
import { reprice } from "../src/domain/repricer";
import { latestObservation } from "../src/domain/repricer-profiles";
import { executeAutomation } from "../server/automation-engine";
import { automationActionSchema } from "../server/automation-validation";
import type { RepricingRule } from "../src/domain/automation-types";

it.each([
  "sku",
  "asin",
  "marketplace",
  "currency",
  "seller",
  "accountRevision",
  "tenant",
  "fulfillment",
  "revision",
] as const)(
  "holds incompatible %s identity before a recommendation",
  (change) => {
    const { w, p, o } = repricerAuditFixture();
    if (change === "sku") p.sku += "-new";
    if (change === "asin") p.asin = "B999999999";
    if (change === "marketplace") p.marketplace = "US";
    if (change === "currency") p.currency = "USD";
    if (change === "seller") w.repricerAccount!.sellerId = "different";
    if (change === "accountRevision")
      w.repricerAccount!.revision = "reauthorized";
    if (change === "tenant") w.tenantId = "foreign";
    if (change === "fulfillment") o.ownFulfillment = "FBM";
    if (change === "revision") p.repricerInputRevision = 2;
    expect(reprice(w, p, now).decision?.code).toBe("identity");
  },
);
it.each([
  "unknown-zero",
  "missing-shipping",
  "old-cogs",
  "legacy",
  "ineligible",
  "unknown-eligibility",
  "future",
  "stale",
  "partial-empty",
  "filtered",
] as const)(
  "holds unsafe %s inputs with structured explanations",
  (condition) => {
    const { w, p, m, o, r } = repricerAuditFixture(1, "Maximize profit");
    if (condition === "unknown-zero")
      m.financial!.components.find((c) => c.id === "packaging")!.state =
        "Unknown";
    if (condition === "missing-shipping")
      m.financial!.components = m.financial!.components.filter(
        (c) => c.id !== "shipping",
      );
    if (condition === "old-cogs")
      m.financial!.components[0].effectiveDate = "2020-01-01";
    if (condition === "legacy") delete m.financial;
    if (condition === "ineligible") o.quality!.eligibility = "Ineligible";
    if (condition === "unknown-eligibility") o.quality!.eligibility = "Unknown";
    if (condition === "future") o.observedAt = "2026-10-14T10:00:00Z";
    if (condition === "stale") o.observedAt = "2026-10-12T10:00:00Z";
    if (condition === "partial-empty") {
      o.quality!.coverage = "Partial";
      o.offers = [];
      r.increaseWithoutCompetition = true;
    }
    if (condition === "filtered") {
      r.fulfillment = "FBM";
      r.increaseWithoutCompetition = true;
    }
    const d = reprice(w, p, now);
    expect(d.rejection).toBeDefined();
    expect(d.decision?.status).toMatch(/^Held:/);
    expect(d.after).toBe(p.price);
  },
);
it.each([
  "Match lowest",
  "Undercut lowest",
  "Featured offer",
  "Sales velocity",
  "Maximize profit",
  "Maximize sales",
  "Liquidation",
] as RepricingRule["strategy"][])(
  "preserves %s with valid reviewed inputs",
  (strategy) => {
    const { w, p, o } = repricerAuditFixture(1, strategy);
    if (strategy === "Maximize profit") o.ownFeatured = true;
    const d = reprice(w, p, now);
    expect(d.rejection).toBeUndefined();
    expect(d.decision?.contribution?.profit).toBeGreaterThanOrEqual(500);
    expect(d.decision?.binding?.sku).toBe(p.sku);
  },
);
it("rechecks current costs, eligibility and identity at approval even without a workspace revision change", () => {
  for (const change of ["cost", "identity", "eligibility"] as const) {
    const { w, p, o, m, s } = repricerAuditFixture(1, "Maximize profit");
    s.repricer.mode = "Manual approval";
    o.ownFeatured = true;
    executeAutomation(w, { type: "run", module: "repricer" }, "owner", now);
    const proposal = s.proposals.at(-1)!;
    expect(proposal.status).toBe("Recommended");
    if (change === "cost") m.financial!.components[0].state = "Unknown";
    if (change === "identity") p.asin = "B999999999";
    if (change === "eligibility") o.quality!.eligibility = "Ineligible";
    executeAutomation(
      w,
      { type: "approve", proposalIds: [proposal.id], confirm: true },
      "owner",
      now,
    );
    expect(proposal.status).toBe("Rejected");
    expect(p.price).toBe(10000);
  }
});
it("retains historical cost versions and requires current model revision, reviewed source and exact tenant binding", () => {
  const { w, p, m, s } = repricerAuditFixture();
  const old = structuredClone(m);
  const action = automationActionSchema.parse({
    type: "financialModel",
    productId: p.id,
    expectedRevision: 1,
    confirm: true,
    financial: { ...m.financial, revision: 2, source: "Seller reviewed" },
  });
  executeAutomation(w, action, "owner", now);
  expect(s.modelHistory).toEqual([old]);
  expect(s.models[0].financial?.revision).toBe(2);
  expect(s.models[0].confirmedAt).toBe(""); // Cannot reactivate legacy PPC assumptions.
  expect(() => executeAutomation(w, action, "owner", now)).toThrow("changed");
  if (action.type !== "financialModel") throw new Error("Invalid test action");
  action.expectedRevision = 2;
  action.financial.revision = 3;
  action.financial.identity.tenantId = "foreign";
  expect(() => executeAutomation(w, action, "owner", now)).toThrow("identity");
});
it("uses seller-calendar effective costs across India midnight", () => {
  const { w, p, m, o } = repricerAuditFixture();
  const at = "2026-10-12T20:00:00Z";
  w.preferences.timezone = "Asia/Calcutta";
  w.costPeriods = [
    { productId: p.id, date: "2026-10-13", currency: p.currency, cost: 3000 },
  ];
  m.financial!.effectiveDate = "2026-10-13";
  m.financial!.verifiedAt = at;
  for (const c of m.financial!.components) {
    c.effectiveDate = "2026-10-13";
    c.verifiedAt = at;
  }
  o.observedAt = at;
  expect(reprice(w, p, at).rejection).toBeUndefined();
});
it("revalidates a final target across an unsafe fee discontinuity above a safe floor", () => {
  const { w, p, m, o } = repricerAuditFixture();
  m.financial!.fees = [
    {
      id: "tier",
      component: "fixed",
      basis: "Item",
      bands: [
        { from: 0, to: 9000, rateBps: 0, fixed: 0, rounding: "Ceil" },
        { from: 9000, rateBps: 0, fixed: 8000, rounding: "Ceil" },
      ],
    },
  ];
  m.financial!.components.find((c) => c.id === "referral")!.state =
    "Not applicable";
  o.offers[0].price = 9000;
  expect(reprice(w, p, now).rejection).toContain("fee tier");
});
it("holds contradictory customer-paid shipping instead of financing a loss with nonexistent revenue", () => {
  const { w, p, m } = repricerAuditFixture();
  m.financial!.components.find((c) => c.id === "customerShipping")!.amount =
    1000;
  expect(reprice(w, p, now).rejection).toContain("shipping");
});
it("selects observations by their actual instant, including ISO timezone offsets", () => {
  const { s, o } = repricerAuditFixture();
  o.observedAt = "2026-10-13T12:00:00+05:30";
  s.observations.push({
    ...o,
    id: "later-instant",
    observedAt: "2026-10-13T08:00:00Z",
  });
  expect(latestObservation(s, o.productId)?.id).toBe("later-instant");
});
it.each([undefined, false])(
  "does not treat competitor eligibility %s as eligibility to target the Featured Offer",
  (eligible) => {
    const { w, p, o, r } = repricerAuditFixture(1, "Maximize profit");
    o.offers[0].eligible = eligible;
    expect(reprice(w, p, now).decision?.code).toBe("evidence");
    r.strategy = "Match lowest"; // Comparing an item price makes no Featured Offer eligibility claim.
    expect(reprice(w, p, now).rejection).toBeUndefined();
  },
);
it("keeps financial revisions monotonic after a legacy PPC cost review", () => {
  const { w, s, m } = repricerAuditFixture();
  const financial = structuredClone(m.financial!);
  financial.source = "Seller reviewed";
  const {
    financial: _financial,
    confirmedAt: _confirmedAt,
    source: _source,
    ...legacy
  } = m;
  void _financial;
  void _confirmedAt;
  void _source;
  executeAutomation(w, { type: "model", model: legacy }, "reviewer", now);
  financial.revision++;
  executeAutomation(
    w,
    {
      type: "financialModel",
      productId: m.productId,
      expectedRevision: financial.revision - 1,
      financial,
      confirm: true,
    },
    "reviewer",
    now,
  );
  expect(s.models[0].financial!.revision).toBe(financial.revision);
  expect(
    s.modelHistory!.some(
      (row) => row.financial?.revision === financial.revision - 1,
    ),
  ).toBe(true);
});
it("still refuses real price application with otherwise valid live-shaped reviewed inputs", () => {
  for (const mode of ["Manual approval", "Automatic", "Dry run"] as const) {
    const { w, p, m, o, s } = repricerAuditFixture();
    w.mode = "live";
    w.repricerAccount!.marketplace = "IN";
    m.source = "Seller estimate";
    m.financial!.source = "Seller reviewed";
    o.source = "Amazon";
    o.quality!.confidence = "Provider";
    s.repricer.mode = mode;
    s.repricer.authorizedBy = "synthetic-reviewer";
    executeAutomation(w, { type: "run", module: "repricer" }, "reviewer", now);
    const proposal = s.proposals.at(-1)!;
    if (mode === "Manual approval")
      executeAutomation(
        w,
        { type: "approve", proposalIds: [proposal.id], confirm: true },
        "reviewer",
        now,
      );
    expect(p.price).toBe(10000);
    expect(proposal.status).toBe(mode === "Dry run" ? "Simulated" : "Rejected");
    if (mode !== "Dry run")
      expect(proposal.rejection).toContain("Live execution unavailable");
  }
});
