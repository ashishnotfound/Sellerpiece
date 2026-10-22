import { useId, useMemo, useState } from "react";
import type {
  ListingData,
  ListingIssue,
  ProductDefinition,
} from "../domain/listing-types";
import { validateListing, safeJson } from "../domain/listing-validation";
import {
  formNode,
  formKeys,
  formGroups,
  type FormSchema,
} from "../domain/schema-form";

function RawAttribute({
  value,
  onChange,
  label,
}: {
  value: unknown;
  onChange: (v: unknown) => void;
  label: string;
}) {
  const [raw, setRaw] = useState(JSON.stringify(value ?? null, null, 2)),
    [error, setError] = useState("");
  return (
    <details>
      <summary>Advanced JSON: {label}</summary>
      <label>
        {label} JSON
        <textarea
          aria-label={`${label} JSON`}
          rows={6}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          try {
            const parsed: unknown = JSON.parse(raw);
            safeJson(parsed);
            onChange(parsed);
            setError("");
          } catch {
            setError(
              "Enter valid, bounded JSON before applying this attribute.",
            );
          }
        }}
      >
        Apply {label} JSON
      </button>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
function Field({
  root,
  schema,
  value,
  onChange,
  label,
  path,
  required,
  issues,
  depth = 0,
}: {
  root: FormSchema;
  schema: FormSchema;
  value: unknown;
  onChange: (value: unknown) => void;
  label: string;
  path: string;
  required: boolean;
  issues: ListingIssue[];
  depth?: number;
}) {
  const id = useId(),
    node = formNode(root, schema, value),
    ownIssues = issues.filter((i) => i.path === path);
  const title = `${label}${required ? " — required" : ""}`;
  const messages = (
    <>
      {node.description && <p className="listing-muted">{node.description}</p>}
      {ownIssues.map((issue, i) => (
        <p key={i} id={`${id}-error-${i}`} role="status">
          {issue.message}
        </p>
      ))}
    </>
  );
  const raw = (
    <RawAttribute
      key={JSON.stringify(value)}
      value={value}
      onChange={onChange}
      label={label}
    />
  );
  if (
    node.unsupported ||
    depth > 10 ||
    node.type === "null" ||
    (!node.type &&
      !node.enum &&
      !Object.hasOwn(node, "const") &&
      !formKeys(node.properties ?? {}).length)
  )
    return (
      <div>
        <strong>{title}</strong>
        <p className="listing-muted">
          {node.unsupported ?? "This structure uses advanced JSON editing."}{" "}
          Full schema validation still applies.
        </p>
        {messages}
        {raw}
      </div>
    );
  const type =
    node.type ??
    (node.properties && Object.keys(node.properties).length
      ? "object"
      : typeof (node.enum?.[0] ?? node.const));
  if (type === "object") {
    const object =
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    return (
      <fieldset className="schema-object">
        <legend>{title}</legend>
        {messages}
        {formKeys(node.properties ?? {}).map((key) => (
          <Field
            key={key}
            root={root}
            schema={node.properties![key]}
            value={object[key]}
            label={`${label} / ${node.properties![key].title ?? key.replaceAll("_", " ")}`}
            path={`${path}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`}
            required={node.required?.includes(key) ?? false}
            issues={issues}
            depth={depth + 1}
            onChange={(v) => {
              const next = { ...object };
              if (v === undefined) delete next[key];
              else next[key] = v;
              onChange(next);
            }}
          />
        ))}
        {raw}
      </fieldset>
    );
  }
  if (type === "array") {
    const array = Array.isArray(value) ? value : [],
      minimum = Math.max(0, Number(node.minItems) || 0),
      maximum = Math.min(20, Number(node.maxItems ?? 20));
    const count = Math.min(20, Math.max(array.length, minimum));
    if (
      !node.items ||
      Array.isArray(node.items) ||
      array.length > 20 ||
      minimum > 20
    )
      return (
        <div>
          <strong>{title}</strong>
          <p>
            Use advanced editing for this array. All items remain preserved.
          </p>
          {raw}
        </div>
      );
    return (
      <fieldset className="schema-object">
        <legend>{title}</legend>
        {messages}
        {Array.from({ length: count }, (_, index) => (
          <div key={index}>
            <Field
              root={root}
              schema={node.items!}
              value={array[index]}
              path={`${path}/${index}`}
              label={`${label} ${index + 1}`}
              required={index < minimum}
              issues={issues}
              depth={depth + 1}
              onChange={(v) => {
                const next = Array.from(
                  { length: Math.max(array.length, index + 1) },
                  (_, i) => array[i] ?? null,
                );
                next[index] = v ?? null;
                onChange(next);
              }}
            />
            <button
              type="button"
              disabled={array.length <= minimum || index >= array.length}
              onClick={() => onChange(array.filter((_, i) => i !== index))}
            >
              Remove {label} {index + 1}
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={count >= maximum}
          onClick={() =>
            onChange([
              ...Array.from({ length: count }, (_, i) => array[i] ?? null),
              null,
            ])
          }
        >
          Add {label}
        </button>
        {raw}
      </fieldset>
    );
  }
  const enumValues =
    node.enum ?? (Object.hasOwn(node, "const") ? [node.const] : undefined);
  const common = {
    id,
    "aria-label": label,
    "aria-required": required,
    "aria-invalid": ownIssues.length > 0,
    "aria-describedby":
      ownIssues.map((_, i) => `${id}-error-${i}`).join(" ") || undefined,
  };
  let input;
  if (enumValues) {
    const index = enumValues.findIndex(
      (v) => JSON.stringify(v) === JSON.stringify(value),
    );
    input =
      enumValues.length > 15 &&
      enumValues.every((v) => typeof v === "string") ? (
        <>
          <input
            {...common}
            list={`${id}-choices`}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value || undefined)}
          />
          <datalist id={`${id}-choices`}>
            {enumValues.map((v, i) => (
              <option key={i} value={String(v)}>
                {node.enumNames?.[i] ?? String(v)}
              </option>
            ))}
          </datalist>
        </>
      ) : (
        <select
          {...common}
          value={index < 0 ? "" : String(index)}
          onChange={(e) =>
            onChange(
              e.target.value === ""
                ? undefined
                : enumValues[Number(e.target.value)],
            )
          }
        >
          <option value="">Choose a value</option>
          {index < 0 && value !== undefined && (
            <option disabled value="">
              Current value is outside this definition
            </option>
          )}
          {enumValues.map((v, i) => (
            <option key={i} value={i}>
              {node.enumNames?.[i] ?? String(v)}
            </option>
          ))}
        </select>
      );
  } else if (type === "boolean")
    input = (
      <select
        {...common}
        value={typeof value === "boolean" ? String(value) : ""}
        onChange={(e) =>
          onChange(
            e.target.value === "" ? undefined : e.target.value === "true",
          )
        }
      >
        <option value="">Not specified</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  else if (type === "number" || type === "integer")
    input = (
      <input
        {...common}
        type="number"
        step={type === "integer" ? 1 : "any"}
        min={typeof node.minimum === "number" ? node.minimum : undefined}
        max={typeof node.maximum === "number" ? node.maximum : undefined}
        value={typeof value === "number" ? value : ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? undefined : Number(e.target.value))
        }
      />
    );
  else
    input = (
      <input
        {...common}
        type="text"
        minLength={
          typeof node.minLength === "number" ? node.minLength : undefined
        }
        maxLength={
          typeof node.maxLength === "number" ? node.maxLength : undefined
        }
        value={typeof value === "string" ? value : ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? undefined : e.target.value)
        }
      />
    );
  return (
    <div className="schema-field">
      <label htmlFor={id}>{title}</label>
      {input}
      {messages}
    </div>
  );
}
export function SchemaListingForm({
  definition,
  data,
  onChange,
  shared = false,
}: {
  definition?: ProductDefinition | null;
  data: ListingData;
  shared?: boolean;
  onChange: (name: string, value: unknown) => void;
}) {
  const validation = useMemo(
    () =>
      definition
        ? validateListing(
            { id: "form", revision: 0, updatedAt: "", data },
            definition,
          )
        : null,
    [data, definition],
  );
  if (!definition)
    return (
      <p className="listing-notice">
        Preliminary draft: category requirements are unavailable. Choose an
        owned definition to use category fields. Final acceptance requires a
        current matching definition.
      </p>
    );
  const root = definition.schema as FormSchema,
    active = formNode(root, root, data.attributes),
    groups = formGroups(active, definition.groups);
  return (
    <section
      aria-label={
        shared ? "Shared Amazon category fields" : "Amazon category fields"
      }
    >
      <p className="listing-notice">
        {definition.productType} · {definition.version} ·{" "}
        {definition.marketplace}. Fields come from the selected definition.
        Changing a condition preserves existing values; review validation before
        submitting.
      </p>
      {validation?.issues
        .filter((i) => i.path === "/attributes")
        .map((issue, i) => (
          <p role="status" key={i}>
            {issue.message}
          </p>
        ))}
      {active.unsupported && (
        <p role="status">
          {active.unsupported}. Use the advanced attribute editor; final
          validation remains mandatory.
        </p>
      )}
      {groups.map((group) => (
        <fieldset className="schema-section" key={group.title}>
          <legend>{group.title}</legend>
          {group.names.map((name) => (
            <Field
              key={name}
              root={root}
              schema={active.properties![name]}
              value={data.attributes[name]}
              path={`/${name.replaceAll("~", "~0").replaceAll("/", "~1")}`}
              label={`${shared ? "Shared category" : "Category"}: ${active.properties![name].title ?? name.replaceAll("_", " ")}`}
              required={active.required?.includes(name) ?? false}
              issues={validation?.issues ?? []}
              onChange={(v) => onChange(name, v)}
            />
          ))}
        </fieldset>
      ))}
    </section>
  );
}
