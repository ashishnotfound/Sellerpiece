import { describe, it, expect } from "vitest";
import {
  validateListing,
  protectedDraft,
  type ListingDraft,
  type ProductDefinition,
} from "../server/listing-domain";
import { protectedListingSnapshot } from "../server/listing-domain";
import { createFixture } from "../src/domain/fixtures";
import { defaultAutomation } from "../src/domain/automation";
const draft: ListingDraft = {
  id: "11111111-1111-4111-8111-111111111111",
  revision: 1,
  updatedAt: "2026-10-15T07:00:00Z",
  data: {
    name: "Matte poster",
    sku: "POSTER-A4",
    marketplace: "IN",
    productType: "WALL_ART",
    creationType: "new",
    asin: "",
    parentSku: "",
    attributes: { material: [{ value: "matte paper" }] },
    keywords: [],
    notes: "",
    images: [],
    archived: false,
  },
};
// Synthetic contract schema, never an Amazon product definition or market data.
const definition: ProductDefinition = {
  id: "22222222-2222-4222-8222-222222222222",
  marketplace: "IN",
  productType: "WALL_ART",
  sellerId: "TEST-SELLER",
  requirements: "LISTING",
  fetchedAt: "2026-10-15T07:00:00Z",
  version: "test-only",
  checksum: "test-only",
  groups: {},
  schema: {
    type: "object",
    required: ["material"],
    properties: {
      material: {
        type: "array",
        items: {
          type: "object",
          required: ["value"],
          properties: { value: { type: "string", maxUtf8ByteLength: 12 } },
        },
      },
      battery: { type: "boolean" },
      battery_type: { type: "string" },
    },
    if: { required: ["battery"], properties: { battery: { const: true } } },
    then: { required: ["battery_type"] },
  },
};
describe("listing validation and protection", () => {
  it("checks ASIN protection against the submitted attributes as well as draft metadata", () => {
    const input = structuredClone(draft);
    input.data.asin = "";
    input.data.attributes.merchant_suggested_asin = [{ value: "B000000001" }];
    expect(protectedDraft(input, [{ kind: "ASIN", value: "B000000001" }])).toBe(
      true,
    );
  });
  it("keeps variation publishing blocked until family semantics are implemented", () => {
    const d = structuredClone(draft);
    d.data.creationType = "parent";
    expect(
      validateListing(
        d,
        definition,
        Date.parse("2026-10-15T08:00:00Z"),
      ).issues.some((i) => i.code === "VARIATION_REVIEW_REQUIRED"),
    ).toBe(true);
  });
  it("rejects a mismatch between an offer ASIN and the actual payload attributes", () => {
    const d = structuredClone(draft);
    d.data.creationType = "offer";
    d.data.asin = "B000000001";
    const def = { ...definition, requirements: "LISTING_OFFER" as const };
    expect(
      validateListing(d, def, Date.parse("2026-10-15T08:00:00Z")).issues.some(
        (i) => i.code === "ASIN_ATTRIBUTE_MISMATCH",
      ),
    ).toBe(true);
    d.data.attributes.merchant_suggested_asin = [{ value: d.data.asin }];
    expect(
      validateListing(d, def, Date.parse("2026-10-15T08:00:00Z")).ready,
    ).toBe(true);
  });
  it("reuses canonical per-product protected enrollment flags", () => {
    const state = defaultAutomation();
    const product = createFixture().products[0];
    state.assignments.push({
      productId: product.id,
      protected: true,
      enabled: false,
      ruleIds: [],
    });
    expect(protectedListingSnapshot(draft, state, [product])).toBe(true);
    expect(protectedListingSnapshot(draft, state, [])).toBe(false);
  });
  it("keeps incomplete disconnected drafts editable without claiming Amazon readiness", () => {
    const result = validateListing(draft);
    expect(result.ready).toBe(false);
    expect(result.issues.some((i) => i.code === "DEFINITION_REQUIRED")).toBe(
      true,
    );
  });
  it("evaluates real conditional requirements without coercing or inventing attributes", () => {
    const input = structuredClone(draft);
    input.data.attributes.battery = true;
    const result = validateListing(
      input,
      definition,
      Date.parse("2026-10-15T08:00:00Z"),
    );
    expect(result.ready).toBe(false);
    expect(result.issues.some((i) => i.path.includes("battery_type"))).toBe(
      true,
    );
    expect(input.data.attributes).not.toHaveProperty("battery_type");
  });
  it("counts UTF-8 bytes, rejects the wrong marketplace and stale definitions", () => {
    const input = structuredClone(draft);
    input.data.attributes.material = [{ value: "कागज़कागज़" }];
    expect(
      validateListing(input, definition, Date.parse("2026-10-15T08:00:00Z"))
        .ready,
    ).toBe(false);
    expect(
      validateListing(
        draft,
        { ...definition, marketplace: "US" },
        Date.parse("2026-10-15T08:00:00Z"),
      ).ready,
    ).toBe(false);
    expect(
      validateListing(
        draft,
        definition,
        Date.parse("2026-10-17T08:00:00Z"),
      ).issues.some((i) => i.code === "DEFINITION_STALE"),
    ).toBe(true);
  });
  it("validates selector combinations rather than unrelated values", () => {
    const d = {
      ...definition,
      schema: {
        type: "object",
        properties: {
          offers: {
            type: "array",
            selectors: ["marketplace_id"],
            maxUniqueItems: 1,
            items: { type: "object" },
          },
        },
      },
    };
    const input = structuredClone(draft);
    input.data.attributes = {
      offers: [
        { marketplace_id: "IN", value: 1 },
        { marketplace_id: "IN", value: 2 },
      ],
    };
    expect(
      validateListing(input, d, Date.parse("2026-10-15T08:00:00Z")).ready,
    ).toBe(true);
    input.data.attributes.offers = [
      { marketplace_id: "IN" },
      { marketplace_id: "US" },
    ];
    expect(
      validateListing(input, d, Date.parse("2026-10-15T08:00:00Z")).ready,
    ).toBe(false);
  });
  it("enforces SKU, parent family, ASIN and whole-catalog protections", () => {
    expect(protectedDraft(draft, [{ kind: "SKU", value: "POSTER-A4" }])).toBe(
      true,
    );
    expect(
      protectedDraft(
        { ...draft, data: { ...draft.data, parentSku: "FAMILY" } },
        [{ kind: "SKU", value: "FAMILY" }],
      ),
    ).toBe(true);
    expect(
      protectedDraft(
        { ...draft, data: { ...draft.data, asin: "B000000001" } },
        [{ kind: "ASIN", value: "B000000001" }],
      ),
    ).toBe(true);
    expect(protectedDraft(draft, [{ kind: "All", value: "" }])).toBe(true);
    expect(protectedDraft(draft, [])).toBe(false);
  });
});
