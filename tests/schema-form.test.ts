import { expect, it } from "vitest";
import { formNode, formGroups } from "../src/domain/schema-form";
it("resolves local definitions and conditional/dependent required fields without changing seller values", () => {
  const schema = {
    type: "object",
    $defs: { text: { type: "string", minLength: 2 } },
    properties: {
      color: { $ref: "#/$defs/text" },
      hazardous: { type: "boolean" },
      battery: { type: "string" },
    },
    required: ["color"],
    allOf: [
      {
        if: {
          required: ["hazardous"],
          properties: { hazardous: { const: true } },
        },
        then: { required: ["battery"] },
      },
    ],
    dependentRequired: { battery: ["hazardous"] },
  };
  const value = { color: "Blue", hazardous: true },
    before = structuredClone(value);
  const active = formNode(schema, schema, value);
  expect(active.required).toEqual(expect.arrayContaining(["color", "battery"]));
  expect(formNode(schema, active.properties!.color, "Blue").minLength).toBe(2);
  expect(formNode(schema, schema, { color: "Blue" }).required).not.toContain(
    "battery",
  );
  expect(formNode(schema, schema, { battery: "AAA" }).required).toContain(
    "hazardous",
  );
  expect(value).toEqual(before);
});
it("leaves ambiguous alternatives and remote/cyclic references explicitly unsupported", () => {
  expect(
    formNode({}, { oneOf: [{ type: "string" }, { type: "number" }] })
      .unsupported,
  ).toBeTruthy();
  expect(
    formNode({}, { $ref: "https://example.com/schema" }).unsupported,
  ).toBeTruthy();
  const cyclic = { $defs: { loop: { $ref: "#/$defs/loop" } } };
  expect(formNode(cyclic, { $ref: "#/$defs/loop" }).unsupported).toBeTruthy();
});
it("uses definition sections without duplicating fields and retains ungrouped category fields", () => {
  const groups = formGroups(
    { properties: { brand: {}, size: {}, tax: {} } },
    {
      identity: { title: "Identity", propertyNames: ["brand", "missing"] },
      dimensions: { title: "Dimensions", propertyNames: ["brand", "size"] },
    },
  );
  expect(groups).toEqual([
    { title: "Identity", names: ["brand"] },
    { title: "Dimensions", names: ["size"] },
    { title: "Other category attributes", names: ["tax"] },
  ]);
});
it("combines root and allOf conditions without replacing either requirement", () => {
  const condition = {
    required: ["mode"],
    properties: { mode: { const: "special" } },
  };
  const schema = {
    type: "object",
    if: condition,
    then: { required: ["root_note"] },
    allOf: [{ if: condition, then: { required: ["nested_note"] } }],
  };
  expect(formNode(schema, schema, { mode: "special" }).required).toEqual(
    expect.arrayContaining(["root_note", "nested_note"]),
  );
});
