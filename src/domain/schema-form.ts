import { listingSchemaValidator } from "./listing-validation";
import type { ProductDefinition } from "./listing-types";

export type FormSchema = Record<string, unknown> & {
  type?: string;
  title?: string;
  description?: string;
  properties?: Record<string, FormSchema>;
  required?: string[];
  items?: FormSchema;
  enum?: unknown[];
  enumNames?: string[];
  unsupported?: string;
  minLength?: number;
};
const unsafe = new Set(["__proto__", "prototype", "constructor"]);
export const formKeys = (value: Record<string, unknown>) =>
  Object.keys(value)
    .filter((k) => !unsafe.has(k))
    .slice(0, 200);
const conditionCache = new WeakMap<
  object,
  WeakMap<
    object,
    ReturnType<ReturnType<typeof listingSchemaValidator>["compile"]>
  >
>();
function matches(root: FormSchema, condition: FormSchema, value: unknown) {
  let cache = conditionCache.get(root);
  if (!cache) {
    cache = new WeakMap();
    conditionCache.set(root, cache);
  }
  let check = cache.get(condition);
  if (!check) {
    check = listingSchemaValidator().compile({
      $defs: root.$defs,
      definitions: root.definitions,
      ...condition,
    });
    cache.set(condition, check);
  }
  return check(value);
}
function merge(a: FormSchema, b: FormSchema): FormSchema {
  return {
    ...a,
    ...b,
    properties: { ...a.properties, ...b.properties },
    required: [...new Set([...(a.required ?? []), ...(b.required ?? [])])],
  };
}
/** Presentation only. Full authoritative validation remains in validateListing on client AND server. */
export function formNode(
  root: FormSchema,
  input: FormSchema,
  value?: unknown,
  depth = 0,
): FormSchema {
  if (!input || typeof input !== "object" || Array.isArray(input) || depth > 12)
    return { unsupported: "Schema structure requires advanced editing" };
  let node = { ...input };
  if (typeof node.$ref === "string") {
    if (!node.$ref.startsWith("#/"))
      return {
        ...node,
        unsupported: "Only local schema references are supported",
      };
    let target: unknown = root;
    for (const token of node.$ref.slice(2).split("/")) {
      const key = token.replace(/~1/g, "/").replace(/~0/g, "~");
      if (
        unsafe.has(key) ||
        !target ||
        typeof target !== "object" ||
        !Object.hasOwn(target, key)
      )
        return { ...node, unsupported: "Unresolved schema reference" };
      target = (target as Record<string, unknown>)[key];
    }
    const siblings = { ...node };
    delete siblings.$ref;
    node = merge(
      formNode(root, target as FormSchema, value, depth + 1),
      siblings,
    );
  }
  if (node.oneOf || node.anyOf || node.not || Array.isArray(node.type))
    return {
      ...node,
      unsupported: "Alternative schema structures require advanced editing",
    };
  try {
    const original = node;
    if (Array.isArray(original.allOf))
      for (const part of original.allOf)
        node = merge(
          node,
          formNode(root, part as FormSchema, value, depth + 1),
        );
    if (original.if && typeof original.if === "object") {
      const branch = matches(root, original.if as FormSchema, value)
        ? original.then
        : original.else;
      if (branch)
        node = merge(
          node,
          formNode(root, branch as FormSchema, value, depth + 1),
        );
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const [key, dependency] of Object.entries(
        (original.dependentRequired ?? {}) as Record<string, string[]>,
      ))
        if (Object.hasOwn(value, key))
          node.required = [
            ...new Set([...(node.required ?? []), ...dependency]),
          ];
      for (const [key, dependency] of Object.entries(
        (original.dependentSchemas ?? original.dependencies ?? {}) as Record<
          string,
          FormSchema | string[]
        >,
      ))
        if (Object.hasOwn(value, key))
          node = merge(
            node,
            Array.isArray(dependency)
              ? { required: dependency }
              : formNode(root, dependency, value, depth + 1),
          );
    }
  } catch {
    return {
      ...node,
      unsupported:
        "Conditional schema cannot be interpreted; use advanced editing and validation",
    };
  }
  return node;
}
export function formGroups(
  schema: FormSchema,
  groups: ProductDefinition["groups"],
) {
  const remaining = new Set(formKeys(schema.properties ?? {})),
    result: { title: string; names: string[] }[] = [];
  for (const [key, group] of Object.entries(groups)) {
    const names = (group.propertyNames ?? []).filter((n) =>
      remaining.delete(n),
    );
    if (names.length) result.push({ title: group.title ?? key, names });
  }
  if (remaining.size)
    result.push({ title: "Other category attributes", names: [...remaining] });
  return result;
}
