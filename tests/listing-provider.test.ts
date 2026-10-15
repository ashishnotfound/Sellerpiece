import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { AmazonClient } from "../server/amazon";
import {
  fetchProductDefinition,
  previewListing,
  publishNewListing,
} from "../server/listing-provider";
import type { ListingDraft } from "../src/domain/listing-types";
const d: ListingDraft = {
  id: "d",
  revision: 1,
  updatedAt: "2026-10-15T00:00:00Z",
  data: {
    name: "Test",
    sku: "SKU/1",
    marketplace: "IN",
    productType: "TEST_TYPE",
    creationType: "new",
    asin: "",
    parentSku: "",
    attributes: { item_name: [{ value: "Verified test fact" }] },
    keywords: [],
    notes: "",
    images: [],
    archived: false,
  },
};
describe("Amazon listing adapter contracts (synthetic responses)", () => {
  it("downloads only a trusted AWS schema and verifies the actual checksum", async () => {
    const body = JSON.stringify({ type: "object", required: ["item_name"] });
    let calls = 0;
    const client = new AmazonClient(
      "sp",
      "EU",
      "test",
      "test",
      undefined,
      async () =>
        new Response(
          JSON.stringify({
            productType: "TEST_TYPE",
            marketplaceIds: ["A21TJRUUN4KGV"],
            requirements: "LISTING",
            productTypeVersion: { version: "test" },
            schema: {
              checksum: createHash("md5").update(body).digest("base64"),
              link: { resource: "https://example.s3.amazonaws.com/schema" },
            },
            propertyGroups: {},
          }),
        ),
    );
    const definition = await fetchProductDefinition(
      client,
      "SELLER",
      "IN",
      "TEST_TYPE",
      "LISTING",
      async () => {
        calls++;
        return new Response(body);
      },
    );
    expect(definition.marketplace).toBe("IN");
    expect(definition.schema.required).toEqual(["item_name"]);
    expect(calls).toBe(1);
    const bad = new AmazonClient(
      "sp",
      "EU",
      "test",
      "test",
      undefined,
      async () =>
        new Response(
          JSON.stringify({
            productType: "TEST_TYPE",
            marketplaceIds: ["A21TJRUUN4KGV"],
            requirements: "LISTING",
            productTypeVersion: { version: "test" },
            schema: {
              checksum: "bad",
              link: { resource: "https://127.0.0.1/private" },
            },
            propertyGroups: {},
          }),
        ),
    );
    await expect(
      fetchProductDefinition(
        bad,
        "SELLER",
        "IN",
        "TEST_TYPE",
        "LISTING",
        async () => {
          throw new Error("SSRF");
        },
      ),
    ).rejects.toThrow(/download|schema/i);
  });
  it("uses nonpersistent preview mode and safely encodes the seller/SKU", async () => {
    let url = "",
      body = "";
    const client = new AmazonClient(
      "sp",
      "EU",
      "test",
      "test",
      undefined,
      async (u, o) => {
        url = String(u);
        body = String(o?.body);
        return new Response(
          JSON.stringify({
            status: "VALID",
            submissionId: "preview-only",
            issues: [],
          }),
        );
      },
    );
    const response = await previewListing(client, "SELLER", d);
    expect(url).toContain("SKU%2F1");
    expect(url).toContain("mode=VALIDATION_PREVIEW");
    expect(JSON.parse(body)).toMatchObject({
      productType: "TEST_TYPE",
      attributes: d.data.attributes,
    });
    expect(response.status).toBe("VALID");
  });
  it("does not blindly retry a persistent write after an ambiguous provider error", async () => {
    let writes = 0;
    const client = new AmazonClient(
      "sp",
      "EU",
      "test",
      "test",
      undefined,
      async (_u, o) => {
        if (o?.method === "PUT") {
          writes++;
          return new Response("{}", { status: 503 });
        }
        return new Response("{}", { status: 404 });
      },
      async () => {},
    );
    await expect(publishNewListing(client, "SELLER", d)).rejects.toThrow();
    expect(writes).toBe(1);
  });
});
