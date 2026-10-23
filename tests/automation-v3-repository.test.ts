import { expect, it } from "vitest";
import { defaultAutomation } from "../src/domain/automation";
import { repricerAuditFixture } from "./fixtures/repricer-audit";
import {
  executeListingEdit,
  listingEditRequest,
} from "../server/automation-v3-repository";
import { executeAutomation } from "../server/automation-engine";

it.each(["assignment", "pauseListings", "listingBounds"] as const)(
  "keeps R1 %s behavior while emitting only affected assignments",
  (type) => {
    const { w, s } = repricerAuditFixture(3);
    const action =
      type === "assignment"
        ? {
            type,
            productIds: ["audit-0"],
            ruleIds: [s.rules[0].id],
            enabled: true,
          }
        : type === "pauseListings"
          ? { type, productIds: ["audit-0"] }
          : { type, productId: "audit-0", minPrice: 9000, maxPrice: 30000 };
    const context = {
      tenantId: w.tenantId,
      configVersion: 1,
      generation: 8,
      config: { repricer: s.repricer, ppc: s.ppc, protections: s.protections },
      products: [w.products[0]],
      orders: w.orders.filter((o) => o.productId === "audit-0"),
      preferences: w.preferences,
      listingVersions: [{ productId: "audit-0", version: 5 }],
      records: [
        ...s.rules.map((data) => ({
          kind: "rules" as const,
          id: data.id,
          version: 1,
          data,
        })),
        {
          kind: "assignments" as const,
          id: "audit-0",
          version: 3,
          data: s.assignments[0],
        },
      ],
    };
    const request = listingEditRequest.parse({
      eventId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      configVersion: 1,
      listingVersions: context.listingVersions,
      action,
    });
    const full = structuredClone(w);
    full.automation = {
      ...defaultAutomation(),
      ...structuredClone(s),
      revision: 8,
    };
    executeAutomation(full, request.action, "actor", "2026-10-23T10:00:00Z");
    const changes = executeListingEdit(
      context,
      request,
      "actor",
      "2026-10-23T10:00:00Z",
    );
    const expected = full.automation!.assignments.find(
      (a) => a.productId === "audit-0",
    );
    expect(changes).toEqual(
      JSON.stringify(expected) === JSON.stringify(s.assignments[0])
        ? []
        : [
            {
              kind: "assignments",
              id: "audit-0",
              expectedVersion: 3,
              data: expected,
            },
          ],
    );
    expect(
      changes.every((c) => c.id === "audit-0" && c.kind === "assignments"),
    ).toBe(true);
    expect(s.assignments[1].productId).toBe("audit-1");
    expect(() =>
      executeListingEdit(context, { ...request, configVersion: 0 }, "actor"),
    ).toThrow("Configuration changed");
    expect(() =>
      executeListingEdit(
        context,
        { ...request, listingVersions: [{ productId: "audit-0", version: 4 }] },
        "actor",
      ),
    ).toThrow("Listing changed");
  },
);

it("rejects unsupported operations, duplicate selections and forged versions", () => {
  const base = {
    eventId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    configVersion: 1,
    listingVersions: [{ productId: "audit-0", version: 1 }],
  };
  expect(() =>
    listingEditRequest.parse({
      ...base,
      action: { type: "run", module: "repricer" },
    }),
  ).toThrow();
  expect(() =>
    listingEditRequest.parse({
      ...base,
      listingVersions: [...base.listingVersions, ...base.listingVersions],
      action: { type: "pauseListings", productIds: ["audit-0"] },
    }),
  ).toThrow();
  expect(() =>
    listingEditRequest.parse({
      ...base,
      action: { type: "pauseListings", productIds: ["foreign"] },
    }),
  ).toThrow();
  expect(() =>
    listingEditRequest.parse({
      ...base,
      action: {
        type: "pauseListings",
        productIds: Array.from({ length: 101 }, (_, i) => "audit-" + i),
      },
    }),
  ).toThrow();
});
