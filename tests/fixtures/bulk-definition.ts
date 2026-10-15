import type { ProductDefinition } from "../../src/domain/listing-types";
// Synthetic contract fixture only. Never install into a live seller workspace.
export function bulkDefinition(id: string): ProductDefinition {
  return {
    id,
    sellerId: "SYNTHETIC_CONTRACT_SELLER",
    marketplace: "IN",
    productType: "PHASE2_TEST",
    requirements: "LISTING",
    fetchedAt: new Date().toISOString(),
    version: "synthetic-v1",
    checksum: "synthetic-not-provider-data",
    groups: {},
    schema: {
      type: "object",
      required: ["item_name", "size"],
      properties: {
        item_name: {
          type: "array",
          minItems: 1,
          items: {
            type: "object",
            required: ["value"],
            properties: { value: { type: "string", minLength: 1 } },
          },
        },
        size: { type: "string", minLength: 1 },
        parentage_level: {
          type: "array",
          items: {
            type: "object",
            properties: {
              value: { type: "string", enum: ["parent", "child"] },
            },
          },
        },
        variation_theme: {
          type: "array",
          items: {
            type: "object",
            properties: { name: { type: "string", enum: ["SIZE"] } },
          },
        },
        child_parent_sku_relationship: {
          type: "array",
          items: {
            type: "object",
            properties: {
              parent_sku: { type: "string" },
              child_relationship_type: { type: "string", enum: ["variation"] },
            },
          },
        },
      },
    },
  };
}
