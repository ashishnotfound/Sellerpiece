import { expect, it } from "vitest";
import { repricerAuditFixture } from "./fixtures/repricer-audit";
import { mergeAutomationReceipt } from "../src/domain/automation-v3";

it("merges one listing receipt without discarding other listings or accepting an older replay", () => {
  const { w, s } = repricerAuditFixture(2);
  w.automationV3 = {
    generation: 1,
    configVersion: 1,
    listingVersions: { "audit-0": 1, "audit-1": 1 },
  };
  const receipt = {
    version: 3 as const,
    generation: 2,
    configVersion: 1,
    listingVersions: { "audit-0": 2 },
    changes: [
      {
        kind: "assignments" as const,
        id: "audit-0",
        version: 2,
        data: { ...s.assignments[0], enabled: false },
      },
    ],
    changedRows: 1,
    config: null,
  };
  const next = mergeAutomationReceipt(w, receipt);
  expect(next.automation!.assignments[0].enabled).toBe(false);
  expect(next.automation!.assignments[1]).toEqual(s.assignments[1]);
  expect(next.products).toBe(w.products);
  expect(next.automationV3!.listingVersions).toEqual({
    "audit-0": 2,
    "audit-1": 1,
  });
  expect(mergeAutomationReceipt(next, { ...receipt, generation: 1 })).toBe(
    next,
  );
});

it("refuses a receipt with an unseen intervening generation instead of silently losing another change", () => {
  const { w } = repricerAuditFixture();
  w.automationV3 = { generation: 1, configVersion: 1, listingVersions: {} };
  expect(() =>
    mergeAutomationReceipt(w, {
      version: 3,
      generation: 3,
      configVersion: 1,
      listingVersions: {},
      changes: [],
      changedRows: 0,
      config: null,
    }),
  ).toThrow("refresh");
});
