import { expect, it } from "vitest";
import {
  createBatch,
  addRows,
  updateShared,
  overrideField,
  inheritField,
  duplicateRow,
  removeRows,
  moveRow,
  portableBatch,
  createDraftFamily,
} from "../src/domain/mass-editor";
it("assigns a definition selected before the first product and clears stale inherited definitions when the type changes", () => {
  const j = createBatch("IN");
  j.creation!.definitionId = crypto.randomUUID();
  updateShared(j, "productType", "ONE");
  j.creation!.definitionId = crypto.randomUUID();
  addRows(j, 1);
  expect(j.rows[0].definitionId).toBe(j.creation!.definitionId);
  updateShared(j, "productType", "TWO");
  expect(j.rows[0].definitionId).toBeNull();
});
it("creates complete variation relationships that survive shared updates", () => {
  const j = createBatch("IN");
  addRows(j, 3);
  j.rows.forEach((row, index) => (row.data.sku = "CHILD-" + index));
  createDraftFamily(
    j,
    j.rows.map((r) => r.row),
    "PARENT-ONE",
    "SIZE",
    "/size/0/value",
  );
  expect(j.rows[0].data.creationType).toBe("parent");
  expect(j.rows[1].data.attributes.child_parent_sku_relationship).toEqual([
    { parent_sku: "PARENT-ONE", child_relationship_type: "variation" },
  ]);
  updateShared(j, "attributes.child_parent_sku_relationship", []);
  expect(j.rows[1].data.attributes.child_parent_sku_relationship).toEqual([
    { parent_sku: "PARENT-ONE", child_relationship_type: "variation" },
  ]);
  expect(j.rows[1].variationDimensions).toEqual(["/size/0/value"]);
  expect(() =>
    createDraftFamily(j, [1, 1], "P", "SIZE", "/size/0/value"),
  ).toThrow();
});
it("updates inherited values while preserving explicit overrides, including empty overrides", () => {
  const j = createBatch("IN");
  j.creation!.shared.attributes = { brand: [{ value: "One" }] };
  addRows(j, 3);
  overrideField(j.rows[1], "attributes.brand", []);
  updateShared(j, "attributes.brand", [{ value: "Two" }]);
  expect(j.rows[0].data.attributes.brand).toEqual([{ value: "Two" }]);
  expect(j.rows[1].data.attributes.brand).toEqual([]);
  inheritField(j, j.rows[1], "attributes.brand");
  expect(j.rows[1].data.attributes.brand).toEqual([{ value: "Two" }]);
});
it("keeps row identity and image association across duplicate, reorder and deletion", () => {
  const j = createBatch("IN");
  addRows(j, 3);
  j.rows[0].localImages = ["a"];
  const copy = duplicateRow(j, j.rows[0].row);
  expect(copy.row).not.toBe(j.rows[0].row);
  expect(copy.localImages).toEqual(["a"]);
  expect(copy.data.sku).toBe("");
  moveRow(j, copy.row, -1);
  expect(j.rows[2].row).toBe(copy.row);
  removeRows(j, [j.rows[0].row]);
  expect(j.rows).toHaveLength(3);
  expect(j.rows.find((r) => r.row === copy.row)?.localImages).toEqual(["a"]);
});
it("bounds batch size and exports clean local metadata, without cloud acceptance identity", () => {
  const j = createBatch("US");
  addRows(j, 500);
  expect(() => addRows(j, 1)).toThrow(/500/);
  j.creation!.submissionId = crypto.randomUUID();
  const clean = portableBatch(j);
  expect(clean.creation?.submissionId).toBeUndefined();
  expect(clean.rows).toHaveLength(500);
  expect(clean.history).toEqual([]);
});
