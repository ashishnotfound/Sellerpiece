import { expect, it } from "vitest";
import { repricerAuditFixture, AUDIT_NOW } from "./fixtures/repricer-audit";
import { automationCollections } from "../src/domain/automation-v3";
import {
  executeNormalizedAction,
  normalizedActionRequest,
  type DecisionContext,
} from "../server/automation-v3-actions";
import { reprice } from "../src/domain/repricer";
import { executeAutomation } from "../server/automation-engine";
import type { Workspace } from "../src/domain/types";
import type { Proposal, RepricingRule } from "../src/domain/automation-types";
import { createFixture } from "../src/domain/fixtures";
function context(w: Workspace): DecisionContext {
  w.mode = "live";
  return {
    workspace: structuredClone(w),
    generation: w.automation!.revision,
    configVersion: 1,
    listingVersions: w.products.map((p) => ({ productId: p.id, version: 1 })),
    records: automationCollections.flatMap((kind) =>
      (w.automation![kind] ?? []).map((data, i) => ({
        kind,
        id:
          kind === "modelHistory"
            ? `history-${i}`
            : kind === "models" || kind === "assignments"
              ? (data as { productId: string }).productId
              : (data as { id: string }).id,
        version: 1,
        data: structuredClone(data),
      })),
    ),
  };
}
function request(c: DecisionContext, action: unknown) {
  return normalizedActionRequest.parse({
    eventId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    generation: c.generation,
    configVersion: c.configVersion,
    listingVersions: c.listingVersions,
    action,
  });
}
const strategies: RepricingRule["strategy"][] = [
  "Maximize profit",
  "Maximize sales",
  "Liquidation",
  "Match lowest",
  "Undercut lowest",
  "Featured offer",
  "Sales velocity",
];
it.each(strategies)(
  "preserves the full R1 %s decision with selected normalized inputs",
  (strategy) => {
    const { w } = repricerAuditFixture(2, strategy);
    w.mode = "live";
    w.repricerAccount!.marketplace = "IN";
    for (const m of w.automation!.models) {
      m.source = "Seller estimate";
      m.financial!.source = "Seller reviewed";
    }
    for (const o of w.automation!.observations) {
      o.source = "Amazon";
      o.quality!.confidence = "Provider";
    }
    const expected = reprice(w, w.products[0], AUDIT_NOW);
    expect(expected.rejection).toBeUndefined();
    const scoped = structuredClone(w);
    scoped.products = scoped.products.slice(0, 1);
    scoped.automation!.assignments = scoped.automation!.assignments.slice(0, 1);
    scoped.automation!.models = scoped.automation!.models.slice(0, 1);
    scoped.automation!.observations = scoped.automation!.observations.slice(
      0,
      1,
    );
    const c = context(scoped);
    const result = executeNormalizedAction(
      c,
      request(c, { type: "run", module: "repricer", productIds: ["audit-0"] }),
      "reviewer",
      AUDIT_NOW,
    );
    const proposal = result.changes.find((r) => r.kind === "proposals")!
      .data as Proposal;
    const {
      id: _id,
      createdAt: _time,
      status: _status,
      revision: _revision,
      ...decision
    } = proposal;
    void _id;
    void _time;
    void _status;
    void _revision;
    expect(decision).toEqual(expected);
    expect(proposal.entityId).toBe("audit-0");
  },
);
it("requires exact selected versions and generation and rejects simulation seeding", () => {
  const c = context(repricerAuditFixture().w),
    r = request(c, {
      type: "run",
      module: "repricer",
      productIds: ["audit-0"],
    });
  expect(() =>
    executeNormalizedAction(
      c,
      { ...r, generation: r.generation + 1 },
      "actor",
      AUDIT_NOW,
    ),
  ).toThrow("changed");
  expect(() =>
    executeNormalizedAction(
      c,
      { ...r, listingVersions: [] },
      "actor",
      AUDIT_NOW,
    ),
  ).toThrow("Listing changed");
  expect(() => request(c, { type: "seedSimulation" })).toThrow();
});
it("preserves PPC recommendations and aggregate context while omitting unrelated products", () => {
  const full = createFixture();
  executeAutomation(full, { type: "seedSimulation" }, "actor", AUDIT_NOW);
  full.mode = "live";
  full.automation!.ppc.mode = "Recommendations";
  const expected = structuredClone(full);
  executeAutomation(
    expected,
    { type: "run", module: "ppc" },
    "actor",
    AUDIT_NOW,
  );
  const ids = new Set(full.automation!.campaigns.map((c) => c.productId));
  full.products = full.products.filter((p) => ids.has(p.id));
  const c = context(full),
    result = executeNormalizedAction(
      c,
      request(c, { type: "run", module: "ppc" }),
      "actor",
      AUDIT_NOW,
    );
  const clean = (p: Proposal) => ({ ...p, id: "generated" });
  expect(
    result.changes
      .filter((x) => x.kind === "proposals")
      .map((x) => clean(x.data as Proposal)),
  ).toEqual(expected.automation!.proposals.map(clean));
  expect(result.changes.some((x) => x.kind === "proposals")).toBe(true);
});
it.each(["protected", "stale", "stop", "cost"])(
  "revalidates %s at approval without applying a live price",
  (kind) => {
    const { w, s } = repricerAuditFixture();
    s.repricer.mode = "Manual approval";
    executeAutomation(
      w,
      { type: "run", module: "repricer" },
      "actor",
      AUDIT_NOW,
    );
    if (kind === "protected") s.assignments[0].protected = true;
    if (kind === "stale") s.observations[0].observedAt = "2020-01-01T00:00:00Z";
    if (kind === "stop") s.repricer.emergencyStop = true;
    if (kind === "cost") w.products[0].cost++;
    const c = context(w),
      r = request(c, {
        type: "approve",
        proposalIds: [s.proposals[0].id],
        confirm: true,
      });
    const result = executeNormalizedAction(c, r, "actor", AUDIT_NOW);
    expect(
      (result.changes.find((x) => x.kind === "proposals")!.data as Proposal)
        .status,
    ).toBe("Rejected");
    expect(w.products[0].price).toBe(10000);
  },
);
