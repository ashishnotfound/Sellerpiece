import { expect, it } from "vitest";
import { repricerAuditFixture } from "./fixtures/repricer-audit";
import { mergeAutomationReceipt } from "../src/domain/automation-v3";
it("keeps lazy bootstrap state small after model and observation receipts without losing revisions", () => {
  const { w, s } = repricerAuditFixture(2);
  w.automationV3 = {
    details: "lazy",
    actorId: "actor",
    generation: 1,
    configVersion: 1,
    listingVersions: { "audit-0": 1, "audit-1": 1 },
  };
  const next = mergeAutomationReceipt(w, {
    version: 3,
    generation: 2,
    configVersion: 1,
    listingVersions: { "audit-0": 2 },
    changes: [
      { kind: "models", id: "audit-0", data: s.models[0] },
      { kind: "observations", id: "new-offer", data: s.observations[0] },
    ],
    config: null,
    changedRows: 2,
  });
  expect(next.automation!.models).toEqual([]);
  expect(next.automation!.observations).toEqual([]);
  expect(next.automationV3).toMatchObject({
    details: "lazy",
    actorId: "actor",
    generation: 2,
    listingVersions: { "audit-0": 2, "audit-1": 1 },
  });
});
