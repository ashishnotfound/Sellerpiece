import type { BulkJob, BulkRow } from "./bulk-types";
import type { ListingData } from "./listing-types";
import { localJob } from "./local-drafts";
import { safeJson } from "./listing-validation";

export const emptyListing = (marketplace: "IN" | "US"): ListingData => ({
  name: "",
  sku: "",
  marketplace,
  productType: "",
  creationType: "new",
  asin: "",
  parentSku: "",
  attributes: {},
  keywords: [],
  notes: "",
  images: [],
  archived: false,
});
export function createBatch(marketplace: "IN" | "US") {
  const j = localJob("New product batch", marketplace, [], []);
  j.creation = {
    version: 1,
    shared: emptyListing(marketplace),
    confirmed: false,
  };
  return j;
}
export function fieldValue(data: ListingData, field: string): unknown {
  return field.startsWith("attributes.")
    ? data.attributes[field.slice(11)]
    : data[field as keyof ListingData];
}
export function putField(data: ListingData, field: string, value: unknown) {
  if (field.startsWith("attributes.")) {
    const key = field.slice(11);
    if (
      !key ||
      ["__proto__", "prototype", "constructor"].includes(key) ||
      key.includes(".")
    )
      throw Error("Invalid attribute");
    safeJson(value);
    data.attributes[key] = structuredClone(value);
  } else if (
    [
      "name",
      "sku",
      "productType",
      "creationType",
      "asin",
      "parentSku",
      "keywords",
      "notes",
    ].includes(field)
  )
    Object.assign(data, { [field]: structuredClone(value) });
  else throw Error("This field cannot be inherited");
}
export function addRows(j: BulkJob, count: number) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 500 ||
    j.rows.length + count > 500
  )
    throw Error("Batches support at most 500 products");
  let next = Math.max(0, ...j.rows.map((r) => r.row)) + 1;
  for (let n = 0; n < count; n++)
    j.rows.push({
      row: next++,
      source: {},
      data: structuredClone(j.creation?.shared ?? emptyListing(j.marketplace)),
      definitionId: j.creation?.definitionId ?? null,
      issues: [],
      provenance: {},
      status: "draft",
      overrides: [],
      localImages: [],
    });
}
export function overrideField(row: BulkRow, field: string, value: unknown) {
  putField(row.data, field, value);
  row.overrides = [...new Set([...(row.overrides ?? []), field])];
  row.status = "draft";
  row.issues = [];
}
export function updateShared(j: BulkJob, field: string, value: unknown) {
  if (!j.creation) throw Error("This is not a creation batch");
  if (field === "productType" && value !== j.creation.shared.productType) {
    j.creation.definitionId = null;
    for (const row of j.rows)
      if (!row.overrides?.includes("productType")) row.definitionId = null;
  }
  putField(j.creation.shared, field, value);
  for (const row of j.rows)
    if (!row.overrides?.includes(field)) {
      putField(row.data, field, value);
      row.status = "draft";
      row.issues = [];
    }
  j.creation.confirmed = false;
}
export function inheritField(j: BulkJob, row: BulkRow, field: string) {
  if (!j.creation) throw Error("Shared values unavailable");
  putField(row.data, field, fieldValue(j.creation.shared, field));
  row.overrides = row.overrides?.filter((f) => f !== field);
  row.status = "draft";
  row.issues = [];
}
export function duplicateRow(j: BulkJob, id: number) {
  if (j.rows.length >= 500) throw Error("Batches support at most 500 products");
  const row = j.rows.find((r) => r.row === id);
  if (!row) throw Error("Unknown row");
  const copy = structuredClone(row);
  copy.row = Math.max(0, ...j.rows.map((r) => r.row)) + 1;
  copy.data.sku = "";
  copy.overrides = [...new Set([...(copy.overrides ?? []), "sku"])];
  copy.status = "draft";
  copy.issues = [];
  j.rows.push(copy);
  return copy;
}
export function removeRows(j: BulkJob, ids: number[]) {
  j.rows = j.rows.filter((r) => !ids.includes(r.row));
}
export function moveRow(j: BulkJob, id: number, offset: number) {
  const i = j.rows.findIndex((r) => r.row === id),
    to = Math.min(j.rows.length - 1, Math.max(0, i + offset));
  if (i < 0) return;
  const [row] = j.rows.splice(i, 1);
  j.rows.splice(to, 0, row);
}
export function portableBatch(j: BulkJob) {
  const copy = structuredClone(j);
  copy.history = [];
  copy.redo = [];
  if (copy.creation) {
    delete copy.creation.submissionId;
    delete copy.creation.submittedRevision;
  }
  return copy;
}
