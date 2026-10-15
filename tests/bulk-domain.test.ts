import { it, expect } from "vitest";
import { blankListing } from "../server/bulk-import";
import { newBulkJob } from "../server/bulk-repository";
import {
  applyMapping,
  validateBulk,
  schemaDestinations,
  generateFeed,
  setPath,
} from "../server/bulk-domain";
import type { ProductDefinition } from "../src/domain/listing-types";
import type { BulkRow } from "../src/domain/bulk-types";
const def: ProductDefinition = {
  id: "test",
  sellerId: "SELLER",
  marketplace: "IN",
  productType: "TEST",
  requirements: "LISTING",
  fetchedAt: new Date().toISOString(),
  version: "synthetic",
  checksum: "test",
  groups: {},
  schema: {
    type: "object",
    properties: {
      size: { type: "string" },
      item_name: {
        type: "array",
        items: { type: "object", properties: { value: { type: "string" } } },
      },
      parentage_level: {
        type: "array",
        items: {
          type: "object",
          properties: { value: { enum: ["parent", "child"] } },
        },
      },
      variation_theme: {
        type: "array",
        items: { type: "object", properties: { name: { enum: ["SIZE"] } } },
      },
      child_parent_sku_relationship: {
        type: "array",
        items: {
          type: "object",
          properties: {
            parent_sku: { type: "string" },
            child_relationship_type: { enum: ["variation"] },
          },
        },
      },
    },
    required: ["item_name"],
  },
};
export const syntheticDefinition = def;
function row(n: number): BulkRow {
  return {
    row: n,
    source: { SKU: "A" + n, Title: "Fact" },
    data: { ...blankListing("IN"), productType: "TEST" },
    definitionId: "test",
    issues: [],
    provenance: {},
    status: "draft",
  };
}
it("maps only confirmed destinations from actual schemas; reports column errors", () => {
  const j = newBulkJob("x.csv", "IN", ["SKU", "Title"], [row(2)]);
  const defs = new Map([["test", def]]);
  expect(
    schemaDestinations(def).some((d) => d.path === "/item_name/0/value"),
  ).toBe(true);
  applyMapping(
    j,
    [
      { column: "SKU", destination: "data.sku", mode: "text", confirmed: true },
      {
        column: "Title",
        destination: "attributes:/item_name/0/value",
        mode: "text",
        confirmed: true,
      },
    ],
    defs,
  );
  validateBulk(j, defs);
  expect(j.rows[0].status).toBe("valid");
  expect(generateFeed(j, "SELLER").messages[0].sku).toBe("A2");
  expect(() => setPath({}, "/__proto__/polluted", "x")).toThrow();
});
it("blocks duplicate SKUs, missing information and stale or wrong marketplace schemas", () => {
  const a = row(2),
    b = row(3);
  a.data.sku = b.data.sku = "DUP";
  const j = newBulkJob("x.csv", "IN", [], [a, b]);
  validateBulk(j, new Map([["test", { ...def, marketplace: "US" }]]));
  expect(j.rows[0].issues.some((i) => i.code === "DUPLICATE_SKU")).toBe(true);
  expect(() => generateFeed(j, "SELLER")).toThrow();
});
it("validates parent/child themes and rejects orphan and mismatched families", () => {
  const p = row(2),
    c = row(3);
  p.data.sku = "P";
  p.data.creationType = "parent";
  c.data.sku = "C";
  c.data.creationType = "child";
  c.data.parentSku = "P";
  c.variationDimensions = ["/size"];
  c.data.attributes.size = "A4";
  for (const r of [p, c])
    r.data.attributes = {
      item_name: [{ value: "Fact" }],
      parentage_level: [{ value: r.data.creationType }],
      variation_theme: [{ name: "SIZE" }],
    };
  c.data.attributes.size = "A4";
  c.data.attributes.child_parent_sku_relationship = [
    { parent_sku: "P", child_relationship_type: "variation" },
  ];
  const j = newBulkJob("x.csv", "IN", [], [p, c]),
    defs = new Map([["test", def]]);
  validateBulk(j, defs);
  expect(j.rows.every((r) => r.status === "valid")).toBe(true);
  c.data.parentSku = "MISSING";
  validateBulk(j, defs);
  expect(c.status).toBe("invalid");
  c.data.parentSku = "P";
  c.data.attributes.variation_theme = [{ name: "UNSUPPORTED" }];
  validateBulk(j, defs);
  expect(c.status).toBe("invalid");
});
