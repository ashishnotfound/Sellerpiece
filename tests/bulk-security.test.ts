import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { blankListing, importListings } from "../server/bulk-import";
import { newBulkJob, checkpoint } from "../server/bulk-repository";
import {
  validateBulk,
  applyMapping,
  variationIssues,
  generateFeed,
} from "../server/bulk-domain";
import { bulkDefinition } from "./fixtures/bulk-definition";
import { applyProcessingReport } from "../server/bulk-feed";
import type { BulkRow } from "../src/domain/bulk-types";
const row = (n: number): BulkRow => ({
  row: n,
  source: { SKU: "SKU" + n },
  data: {
    ...blankListing("IN"),
    sku: "SKU" + n,
    productType: "PHASE2_TEST",
    attributes: { item_name: [{ value: "Supplied fact" }], size: "A4" },
  },
  definitionId: "synthetic",
  issues: [],
  provenance: {},
  status: "draft",
});
it("round-trips SellerPiece draft exports without importing a forged schema ID", async () => {
  const d = { ...blankListing("IN"), sku: "ORIGINAL" };
  const imported = await importListings(
    Buffer.from(JSON.stringify([{ data: d, definitionId: randomUUID() }])),
    "export.json",
    "IN",
  );
  expect(imported.rows[0].data).toEqual(d);
  expect(imported.rows[0].definitionId).toBeNull();
  await expect(
    importListings(
      Buffer.from(JSON.stringify({ ...d, marketplace: "US" })),
      "export.json",
      "IN",
    ),
  ).rejects.toThrow(/marketplace/);
});
it("does not fabricate attributes when schema or mappings are missing", () => {
  const r = row(2);
  r.data.attributes = {};
  const j = newBulkJob("x.csv", "IN", ["SKU"], [r]);
  applyMapping(
    j,
    [
      {
        column: "SKU",
        destination: "data.sku",
        confirmed: false,
        mode: "text",
      },
    ],
    new Map(),
  );
  validateBulk(j, new Map());
  expect(r.data.attributes).toEqual({});
  expect(r.issues.some((i) => i.code === "DEFINITION_REQUIRED")).toBe(true);
  expect(() => generateFeed(j, "S")).toThrow();
});
it("preserves malformed-source diagnostics through edits and history checkpoints", () => {
  const r = row(2);
  r.issues = [{ path: "source", code: "EXTRA_CELLS", message: "Extra column" }];
  const j = newBulkJob("x.csv", "IN", [], [r]);
  checkpoint(j, "edit");
  validateBulk(j, new Map([["synthetic", bulkDefinition("synthetic")]]));
  expect(r.status).toBe("invalid");
  expect(r.issues.some((i) => i.code === "EXTRA_CELLS")).toBe(true);
});
it("rejects unknown schema paths and malformed JSON with row and column diagnostics", () => {
  const r = row(2);
  r.source = { SKU: "not-json" };
  const j = newBulkJob("x.csv", "IN", ["SKU"], [r]),
    defs = new Map([["synthetic", bulkDefinition("synthetic")]]);
  applyMapping(
    j,
    [
      {
        column: "SKU",
        destination: "attributes:/missing",
        confirmed: true,
        mode: "json",
      },
    ],
    defs,
  );
  expect(r.issues[0].message).toContain("Row 2, column SKU");
  applyMapping(
    j,
    [
      {
        column: "SKU",
        destination: "attributes:/item_name",
        confirmed: true,
        mode: "json",
      },
    ],
    defs,
  );
  expect(r.issues[0].code).toBe("MAPPING_ERROR");
});
it("rejects orphan children, duplicate parents and mixed-marketplace families", () => {
  const p = row(2),
    c = row(3);
  p.data.creationType = "parent";
  c.data.creationType = "child";
  c.data.parentSku = p.data.sku;
  for (const r of [p, c])
    r.data.attributes = {
      ...r.data.attributes,
      parentage_level: [{ value: r.data.creationType }],
      variation_theme: [{ name: "SIZE" }],
    };
  c.data.attributes.child_parent_sku_relationship = [
    { parent_sku: p.data.sku, child_relationship_type: "variation" },
  ];
  c.variationDimensions = ["/size"];
  const defs = new Map([["synthetic", bulkDefinition("synthetic")]]);
  expect(variationIssues([p, c], defs).size).toBe(0);
  p.data.marketplace = "US";
  expect(variationIssues([p, c], defs).get(3)?.[0].message).toContain(
    "marketplace",
  );
  p.data.marketplace = "IN";
  expect(
    variationIssues([p, { ...structuredClone(p), row: 4 }, c], defs).get(3)?.[0]
      .message,
  ).toContain("exactly one");
  c.data.parentSku = "MISSING";
  expect(variationIssues([c], defs).get(3)).toBeDefined();
});
it("rejects repeated child dimensions and unsupported variation themes", () => {
  const p = row(2),
    a = row(3),
    b = row(4);
  p.data.creationType = "parent";
  for (const r of [a, b]) {
    r.data.creationType = "child";
    r.data.parentSku = p.data.sku;
    r.variationDimensions = ["/size"];
    r.data.attributes.child_parent_sku_relationship = [
      { parent_sku: p.data.sku, child_relationship_type: "variation" },
    ];
  }
  for (const r of [p, a, b])
    Object.assign(r.data.attributes, {
      parentage_level: [{ value: r.data.creationType }],
      variation_theme: [{ name: "SIZE" }],
    });
  const j = newBulkJob("x.csv", "IN", [], [p, a, b]);
  validateBulk(j, new Map([["synthetic", bulkDefinition("synthetic")]]));
  expect(a.issues.some((i) => i.message.includes("distinct"))).toBe(true);
  a.data.attributes.size = "A3";
  b.data.attributes.variation_theme = [{ name: "NOT_PERMITTED" }];
  validateBulk(j, new Map([["synthetic", bulkDefinition("synthetic")]]));
  expect(b.status).toBe("invalid");
});
it("rejects report identity changes and maps an optional-code error to the original row", () => {
  const j = newBulkJob("x.csv", "IN", [], [row(20)]);
  j.feedId = "F";
  j.sellerId = "S";
  const report = {
    header: { sellerId: "S", version: "2.0", feedId: "F" },
    summary: {
      errors: 1,
      warnings: 0,
      messagesProcessed: 1,
      messagesAccepted: 0,
      messagesInvalid: 1,
    },
    issues: [
      {
        messageId: 1,
        sku: "SKU20",
        severity: "ERROR",
        message: "Missing attribute",
        attributeName: "brand",
      },
    ],
  };
  applyProcessingReport(j, report);
  expect(j.rows[0].row).toBe(20);
  expect(j.rows[0].issues[0].path).toBe("brand");
  expect(() =>
    applyProcessingReport(j, {
      ...report,
      header: { ...report.header, feedId: "FORGED" },
    }),
  ).toThrow(/scope/);
  expect(() =>
    applyProcessingReport(j, {
      ...report,
      issues: [{ ...report.issues[0], sku: "FORGED" }],
    }),
  ).toThrow(/scope/);
});
