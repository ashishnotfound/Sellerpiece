const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;
import Ajv2019 from "ajv/dist/2019.js";
import addFormats from "ajv-formats";
import type { ErrorObject } from "ajv";
import { z } from "zod";
import { isProtected } from "./repricer";
import type { Product } from "./types";
import type { AutomationState } from "./automation-types";
import type {
  ListingDraft,
  ProductDefinition,
  ListingValidation,
} from "./listing-types";
export type { ListingDraft, ProductDefinition } from "./listing-types";
export const listingDataSchema = z
  .object({
    imageAssets: z
      .array(z.string().regex(/^[a-f0-9]{64}$/))
      .max(9)
      .optional(),
    name: z.string().trim().min(1).max(200),
    sku: z
      .string()
      .trim()
      .max(200)
      .refine(
        (s) => !Array.from(s).some((c) => (c.codePointAt(0) ?? 0) < 32),
        "SKU contains control characters",
      ),
    marketplace: z.enum(["IN", "US"]),
    productType: z
      .string()
      .trim()
      .max(100)
      .regex(/^[A-Z0-9_]*$/),
    creationType: z.enum(["new", "offer", "parent", "child", "import"]),
    asin: z.string().regex(/^$|^[A-Z0-9]{10}$/),
    parentSku: z.string().max(200),
    attributes: z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
      try {
        safeJson(value);
      } catch {
        ctx.addIssue({
          code: "custom",
          message: "Attributes exceed safe JSON limits or contain unsafe keys",
        });
      }
    }),
    keywords: z.array(z.string().trim().min(1).max(200)).max(500),
    notes: z.string().max(10000),
    images: z
      .array(
        z.url().refine((s) => {
          const u = new URL(s);
          return u.protocol === "https:" && !u.username && !u.password;
        }, "Images require public HTTPS URLs without credentials"),
      )
      .max(20),
    archived: z.boolean(),
  })
  .strict();
export function safeJson(value: unknown) {
  let nodes = 0;
  function walk(v: unknown, depth: number) {
    if (++nodes > 20000 || depth > 25) throw new Error("JSON too complex");
    if (v && typeof v === "object") {
      for (const [k, item] of Object.entries(v)) {
        if (["__proto__", "constructor", "prototype"].includes(k))
          throw new Error("Unsafe JSON key");
        walk(item, depth + 1);
      }
    }
  }
  walk(value, 0);
  if (utf8Bytes(JSON.stringify(value)) > 192000)
    throw new Error("JSON too large");
}
export function listingSchemaValidator() {
  const ajv = new Ajv2019({
    allErrors: true,
    strictSchema: true,
    strictTypes: false,
    validateSchema: false,
    validateFormats: true,
    ownProperties: true,
  });
  addFormats(ajv);
  for (const name of [
    "editable",
    "enumNames",
    "hidden",
    "$lifecycle",
    "selectors",
  ])
    ajv.addKeyword({ keyword: name, valid: true });
  for (const [keyword, minimum] of [
    ["minUtf8ByteLength", true],
    ["maxUtf8ByteLength", false],
  ] as const)
    ajv.addKeyword({
      keyword,
      type: "string",
      schemaType: "number",
      validate: (limit: number, data: string) =>
        minimum ? utf8Bytes(data) >= limit : utf8Bytes(data) <= limit,
      errors: false,
    });
  for (const [keyword, minimum] of [
    ["minUniqueItems", true],
    ["maxUniqueItems", false],
  ] as const)
    ajv.addKeyword({
      keyword,
      type: "array",
      schemaType: "number",
      validate: (
        limit: number,
        data: unknown[],
        parent: Record<string, unknown> = {},
      ) => {
        const selectors = Array.isArray(parent.selectors)
          ? (parent.selectors as string[])
          : null;
        const stable = (v: unknown): string =>
          v && typeof v === "object"
            ? Array.isArray(v)
              ? "[" + v.map(stable).join(",") + "]"
              : "{" +
                Object.keys(v)
                  .sort()
                  .map(
                    (k) =>
                      JSON.stringify(k) +
                      ":" +
                      stable((v as Record<string, unknown>)[k]),
                  )
                  .join(",") +
                "}"
            : (JSON.stringify(v) ?? "undefined");
        const size = new Set(
          data.map((item) =>
            stable(
              selectors
                ? selectors.map((key) =>
                    item && typeof item === "object"
                      ? (item as Record<string, unknown>)[key]
                      : undefined,
                  )
                : item,
            ),
          ),
        ).size;
        return minimum ? size >= limit : size <= limit;
      },
      errors: false,
    });
  return ajv;
}
function path(error: ErrorObject) {
  return (
    error.instancePath +
    (error.keyword === "required" ? "/" + error.params.missingProperty : "")
  );
}
const schemaValidators = new WeakMap<
  object,
  ReturnType<ReturnType<typeof listingSchemaValidator>["compile"]>
>();
function compiledDefinition(schema: ProductDefinition["schema"]) {
  let check = schemaValidators.get(schema);
  if (!check) {
    check = listingSchemaValidator().compile(schema);
    schemaValidators.set(schema, check);
  }
  return check;
}
export function validateListing(
  draft: ListingDraft,
  definition?: ProductDefinition,
  now = Date.now(),
): ListingValidation {
  const issues: ListingValidation["issues"] = [];
  if (["parent", "child"].includes(draft.data.creationType))
    issues.push({
      path: "/creationType",
      code: "VARIATION_REVIEW_REQUIRED",
      message:
        "Variation publishing is not available yet. Save this family as a draft.",
    });
  if (draft.data.creationType === "offer" && draft.data.asin) {
    const references = draft.data.attributes.merchant_suggested_asin;
    if (
      !Array.isArray(references) ||
      !references.some(
        (v) =>
          v &&
          typeof v === "object" &&
          (v as { value?: unknown }).value === draft.data.asin,
      )
    )
      issues.push({
        path: "/merchant_suggested_asin",
        code: "ASIN_ATTRIBUTE_MISMATCH",
        message:
          "The offer attributes must reference the same existing ASIN selected in Details.",
      });
  }
  if (!draft.data.sku)
    issues.push({
      path: "/sku",
      code: "SKU_REQUIRED",
      message: "Enter a seller SKU before validation.",
    });
  if (!draft.data.productType)
    issues.push({
      path: "/productType",
      code: "TYPE_REQUIRED",
      message: "Select the Amazon product type.",
    });
  if (draft.data.creationType === "offer" && !draft.data.asin)
    issues.push({
      path: "/asin",
      code: "ASIN_REQUIRED",
      message: "An existing ASIN is required for an offer.",
    });
  if (draft.data.creationType === "child" && !draft.data.parentSku)
    issues.push({
      path: "/parentSku",
      code: "PARENT_REQUIRED",
      message:
        "A child requires a parent SKU and a schema-supported variation theme.",
    });
  if (!definition)
    issues.push({
      path: "/attributes",
      code: "DEFINITION_REQUIRED",
      message:
        "Connect an authorized Amazon seller and retrieve this product type definition. Amazon requirements are unavailable.",
    });
  else {
    if (
      definition.marketplace !== draft.data.marketplace ||
      definition.productType !== draft.data.productType ||
      definition.requirements !==
        (draft.data.creationType === "offer" ? "LISTING_OFFER" : "LISTING")
    )
      issues.push({
        path: "/attributes",
        code: "DEFINITION_MISMATCH",
        message:
          "The definition does not match this marketplace, product type and listing mode.",
      });
    if (
      !Number.isFinite(Date.parse(definition.fetchedAt)) ||
      now - Date.parse(definition.fetchedAt) > 86400000
    )
      issues.push({
        path: "/attributes",
        code: "DEFINITION_STALE",
        message:
          "Refresh the Amazon definition before relying on its requirements (24-hour cache policy).",
      });
    try {
      safeJson(draft.data.attributes);
      const check = compiledDefinition(definition.schema);
      if (!check(draft.data.attributes))
        for (const error of (check.errors ?? []).slice(0, 100))
          issues.push({
            path: path(error),
            code: error.keyword,
            message: error.message ?? "Attribute is invalid",
          });
    } catch {
      issues.push({
        path: "/attributes",
        code: "SCHEMA_UNSUPPORTED",
        message:
          "This definition cannot be fully validated. Review its schema vocabulary; publishing is blocked.",
      });
    }
  }
  return {
    ready: issues.length === 0,
    issues,
    definitionId: definition?.id ?? null,
    checkedAt: new Date(now).toISOString(),
  };
}
export function protectedDraft(
  draft: ListingDraft,
  scopes: { kind: string; value: string }[],
  product?: {
    group?: string;
    category?: string;
    asin?: string;
    sku?: string;
    protected?: boolean;
  },
) {
  return (
    Boolean(product?.protected) ||
    scopes.some(
      (s) =>
        s.kind === "All" ||
        (s.kind === "SKU" &&
          (s.value === draft.data.sku ||
            (Boolean(draft.data.parentSku) &&
              s.value === draft.data.parentSku))) ||
        (s.kind === "ASIN" &&
          Boolean(s.value) &&
          (listingAsins(draft).includes(s.value) ||
            s.value === product?.asin)) ||
        (s.kind === "Group" && s.value === product?.group) ||
        (s.kind === "Category" && s.value === product?.category),
    )
  );
}
export function listingAsins(draft: ListingDraft) {
  const values = draft.data.attributes.merchant_suggested_asin;
  return [
    ...new Set(
      [
        draft.data.asin,
        ...(Array.isArray(values)
          ? values.map((v) =>
              v && typeof v === "object"
                ? (v as { value?: unknown }).value
                : null,
            )
          : []),
      ].filter(
        (v): v is string => typeof v === "string" && /^[A-Z0-9]{10}$/.test(v),
      ),
    ),
  ];
}
export function protectedListingSnapshot(
  draft: ListingDraft,
  state: AutomationState | undefined,
  products: Product[],
) {
  return (
    protectedDraft(draft, state?.protections ?? []) ||
    Boolean(state && products.some((product) => isProtected(product, state)))
  );
}
