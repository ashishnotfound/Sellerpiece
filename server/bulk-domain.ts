import type { BulkJob, BulkMapping, BulkRow } from "../src/domain/bulk-types";
import type {
  ProductDefinition,
  ListingIssue,
} from "../src/domain/listing-types";
import { listingDataSchema, safeJson, validateListing } from "./listing-domain";
import { listingError } from "./listing-repository";
import { assertFeedSchema } from "./bulk-feed-schema";
const unsafe = ["__proto__", "constructor", "prototype"];
export type Destination = {
  path: string;
  title: string;
  type: string;
  required: boolean;
};
export function schemaDestinations(def: ProductDefinition): Destination[] {
  const result: Destination[] = [];
  function walk(raw: unknown, path: string, required: boolean, depth: number) {
    if (!raw || typeof raw !== "object" || depth > 15) return;
    let s = raw as Record<string, unknown>;
    if (typeof s.$ref === "string") {
      if (!s.$ref.startsWith("#/")) return;
      let ref: unknown = def.schema;
      for (const k of s.$ref.slice(2).split("/"))
        ref = (ref as Record<string, unknown>)?.[
          k.replaceAll("~1", "/").replaceAll("~0", "~")
        ];
      if (!ref || typeof ref !== "object") return;
      s = ref as Record<string, unknown>;
    }
    if (path)
      result.push({
        path,
        title: String(s.title ?? path),
        type: String(s.type ?? "json"),
        required,
      });
    if (s.properties && typeof s.properties === "object")
      for (const [key, value] of Object.entries(s.properties)) {
        if (unsafe.includes(key) || key.includes("/") || key.includes("~"))
          continue;
        walk(
          value,
          path + "/" + key,
          required && Array.isArray(s.required) && s.required.includes(key),
          depth + 1,
        );
      }
    if (s.items) walk(s.items, path + "/0", required, depth + 1);
  }
  walk(def.schema, "", true, 0);
  return result.slice(0, 3000);
}
function parts(path: string) {
  const keys = path.split("/").slice(1);
  if (
    !path.startsWith("/") ||
    keys.some((k) => !k || unsafe.includes(k) || k.includes("~")) ||
    keys.length > 20
  )
    throw listingError("Unsafe attribute destination", 400);
  return keys;
}
export function getPath(obj: unknown, path: string): unknown {
  let v = obj;
  for (const k of parts(path)) {
    if (!v || typeof v !== "object") return;
    v = (v as Record<string, unknown>)[k];
  }
  return v;
}
export function setPath(
  obj: Record<string, unknown>,
  path: string,
  value: unknown,
) {
  const keys = parts(path);
  let current = obj;
  keys.forEach((k, i) => {
    if (i === keys.length - 1) {
      current[k] = value;
      return;
    }
    if (!current[k] || typeof current[k] !== "object")
      current[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    current = current[k] as Record<string, unknown>;
  });
}
const meta = new Set([
  "sku",
  "name",
  "productType",
  "creationType",
  "asin",
  "parentSku",
]);
export function suggestMapping(
  columns: string[],
  def?: ProductDefinition,
): BulkMapping[] {
  const aliases: Record<string, string> = {
    sellersku: "sku",
    sku: "sku",
    productname: "name",
    title: "name",
    parentsku: "parentSku",
    producttype: "productType",
    asin: "asin",
    creationtype: "creationType",
  };
  const options = def ? schemaDestinations(def) : [];
  return columns.map((column) => {
    const key = column.toLowerCase().replace(/[^a-z0-9]/g, ""),
      m = aliases[key];
    const match = options.find(
      (o) =>
        o.path.split("/").length === 2 &&
        (o.title.toLowerCase().replace(/[^a-z0-9]/g, "") === key ||
          o.path.slice(1).replaceAll("_", "") === key),
    );
    return {
      column,
      destination: m ? "data." + m : match ? "attributes:" + match.path : "",
      mode: match ? "json" : "text",
      confirmed: false,
    };
  });
}
export function applyMapping(
  job: BulkJob,
  mapping: BulkMapping[],
  definitions: Map<string, ProductDefinition>,
) {
  if (
    new Set(mapping.map((m) => m.column)).size !== mapping.length ||
    mapping.some((m) => !job.columns.includes(m.column))
  )
    throw listingError(
      "Mapping contains duplicate or unknown source columns",
      400,
    );
  for (const row of job.rows) {
    row.issues = row.issues.filter((i) => i.code === "EXTRA_CELLS");
    const def = row.definitionId
        ? definitions.get(row.definitionId)
        : undefined,
      options = def ? schemaDestinations(def) : [];
    for (const m of mapping) {
      if (!m.confirmed || !m.destination) continue;
      const raw = row.source[m.column] ?? "";
      if (!raw.trim()) continue;
      try {
        if (
          m.destination.startsWith("data.") &&
          meta.has(m.destination.slice(5))
        ) {
          Object.assign(row.data, { [m.destination.slice(5)]: raw.trim() });
        } else if (m.destination.startsWith("attributes:")) {
          const p = m.destination.slice(11),
            option = options.find((o) => o.path === p);
          if (!option)
            throw Error("Destination is not in this row’s product-type schema");
          let value: unknown = raw;
          if (m.mode === "json") value = JSON.parse(raw);
          else if (
            [
              "number",
              "integer",
              "boolean",
              "object",
              "array",
              "json",
            ].includes(option.type)
          ) {
            if (!["number", "integer", "boolean"].includes(option.type))
              throw Error("Complex values require JSON mapping");
            value = JSON.parse(raw);
            if (
              typeof value !==
              (option.type === "boolean" ? "boolean" : "number")
            )
              throw Error("Value has the wrong type");
          }
          safeJson(value);
          setPath(row.data.attributes, p, value);
        } else throw Error("Unknown destination");
        row.provenance[m.destination] =
          `Spreadsheet row ${row.row}, column ${m.column}; confirmed mapping`;
      } catch (e) {
        row.issues.push({
          path: m.destination,
          code: "MAPPING_ERROR",
          message: `Row ${row.row}, column ${m.column}: ${(e as Error).message}`,
        });
      }
    }
    const parsed = listingDataSchema.safeParse(row.data);
    if (!parsed.success)
      for (const i of parsed.error.issues)
        row.issues.push({
          path: i.path.join("."),
          code: "ROW_FORMAT",
          message: `Row ${row.row}: ${i.message}`,
        });
    else row.data = parsed.data;
    row.status = "draft";
  }
  job.mapping = mapping;
}
const first = (row: BulkRow, key: string, field: string) =>
  getPath(row.data.attributes, "/" + key + "/0/" + field);
export function variationIssues(
  rows: BulkRow[],
  defs: Map<string, ProductDefinition>,
): Map<number, ListingIssue[]> {
  const result = new Map<number, ListingIssue[]>();
  const add = (r: BulkRow, m: string) =>
    result.set(r.row, [
      ...(result.get(r.row) ?? []),
      { path: "/parentSku", code: "VARIATION_INVALID", message: m },
    ]);
  for (const r of rows) {
    if (!["parent", "child"].includes(r.data.creationType)) {
      if (r.data.parentSku)
        add(r, "Only a child listing can reference a parent");
      continue;
    }
    const def = r.definitionId ? defs.get(r.definitionId) : undefined;
    const properties = def?.schema.properties as
      Record<string, unknown> | undefined;
    if (
      !properties?.parentage_level ||
      !properties?.variation_theme ||
      !properties?.child_parent_sku_relationship
    ) {
      add(
        r,
        "This product-type schema does not support the required family attributes",
      );
      continue;
    }
    if (first(r, "parentage_level", "value") !== r.data.creationType)
      add(r, "Parentage attribute must match the family role");
    const theme = first(r, "variation_theme", "name");
    if (typeof theme !== "string" || !theme)
      add(r, "Select a variation theme permitted by the actual schema");
    if (r.data.creationType === "parent") {
      if (r.data.parentSku)
        add(r, "Parent listings cannot reference another parent");
      if (
        !rows.some(
          (c) =>
            c.data.creationType === "child" && c.data.parentSku === r.data.sku,
        )
      )
        add(r, "Parent has no children");
    } else {
      const parents = rows.filter(
        (p) =>
          p.data.sku === r.data.parentSku && p.data.creationType === "parent",
      );
      if (parents.length !== 1) {
        add(r, "Child requires exactly one parent in this job");
        continue;
      }
      const p = parents[0];
      if (
        p.data.marketplace !== r.data.marketplace ||
        p.data.productType !== r.data.productType
      )
        add(r, "Family marketplace and product type must agree");
      if (theme !== first(p, "variation_theme", "name"))
        add(r, "Parent and child variation themes must agree");
      if (
        first(r, "child_parent_sku_relationship", "parent_sku") !==
          p.data.sku ||
        first(r, "child_parent_sku_relationship", "child_relationship_type") !==
          "variation"
      )
        add(
          r,
          "Amazon relationship attributes must reference the same parent SKU",
        );
      const dimensions = r.variationDimensions ?? [];
      if (
        !dimensions.length ||
        dimensions.some(
          (path) =>
            !schemaDestinations(def!).some((d) => d.path === path) ||
            getPath(r.data.attributes, path) === undefined,
        )
      )
        add(
          r,
          "Select and fill the schema-supported attributes that distinguish each child",
        );
      else if (
        rows.some(
          (other) =>
            other !== r &&
            other.data.creationType === "child" &&
            other.data.parentSku === r.data.parentSku &&
            dimensions.every(
              (path) =>
                JSON.stringify(getPath(other.data.attributes, path)) ===
                JSON.stringify(getPath(r.data.attributes, path)),
            ),
        )
      )
        add(r, "Children in a family must have distinct variation values");
    }
  }
  return result;
}
export function validateBulk(
  job: BulkJob,
  defs: Map<string, ProductDefinition>,
  now = Date.now(),
) {
  const families = variationIssues(job.rows, defs),
    skus = new Map<string, number>();
  job.rows.forEach((r) =>
    skus.set(r.data.sku, (skus.get(r.data.sku) ?? 0) + 1),
  );
  for (const r of job.rows) {
    const result = validateListing(
      {
        id: job.id,
        revision: job.revision,
        updatedAt: job.updatedAt,
        data: r.data,
        definitionId: r.definitionId,
      },
      r.definitionId ? defs.get(r.definitionId) : undefined,
      now,
    );
    r.issues = [
      ...r.issues.filter((i) =>
        ["MAPPING_ERROR", "ROW_FORMAT", "EXTRA_CELLS"].includes(i.code),
      ),
      ...result.issues.filter((i) => i.code !== "VARIATION_REVIEW_REQUIRED"),
      ...(families.get(r.row) ?? []),
    ];
    if ((skus.get(r.data.sku) ?? 0) > 1)
      r.issues.push({
        path: "/sku",
        code: "DUPLICATE_SKU",
        message: `Row ${r.row}: duplicate SKU ${r.data.sku}`,
      });
    if (r.data.marketplace !== job.marketplace)
      r.issues.push({
        path: "/marketplace",
        code: "MARKETPLACE_MISMATCH",
        message: "Row marketplace differs from job",
      });
    r.status = r.issues.length ? "invalid" : "valid";
  }
  return job;
}
export function generateFeed(job: BulkJob, sellerId: string) {
  if (job.rows.some((r) => r.data.creationType === "import"))
    throw listingError(
      "Imported existing listings require a separately authorized update workflow. New-SKU feeds cannot replace them.",
      409,
    );
  if (
    !sellerId ||
    job.rows.some((r) => r.status !== "valid" || r.issues.length) ||
    !job.rows.length
  )
    throw listingError(
      "Every row must pass current schema and family validation before feed generation",
      409,
    );
  const feed = {
    header: {
      sellerId,
      version: "2.0",
      issueLocale: job.marketplace === "IN" ? "en_IN" : "en_US",
    },
    messages: job.rows.map((r, i) => ({
      messageId: i + 1,
      sku: r.data.sku,
      operationType: "UPDATE",
      productType: r.data.productType,
      requirements:
        r.data.creationType === "offer" ? "LISTING_OFFER_ONLY" : "LISTING",
      attributes: r.data.attributes,
    })),
  };
  assertFeedSchema(feed);
  return feed;
}
