import { useCallback, useEffect, useRef, useState } from "react";
import type { BulkJob, BulkRow } from "../domain/bulk-types";
import type { ProductDefinition } from "../domain/listing-types";
import { LocalDrafts, type LocalScope } from "../domain/local-drafts";
import {
  addRows,
  updateShared,
  overrideField,
  inheritField,
  duplicateRow,
  moveRow,
  removeRows,
  createDraftFamily,
} from "../domain/mass-editor";
import { validateBulk, schemaDestinations } from "../domain/bulk-editor";
import { listingDataSchema } from "../domain/listing-validation";
import { exportRecovery, importRecovery } from "../domain/mass-recovery";
import { submitMass } from "../domain/mass-submit";
import {
  ListingFields,
  attributeFields,
  attributeText,
  textAttribute,
} from "./ListingFields";
import { ListingImageManager } from "./ListingImageManager";
import { SchemaListingForm } from "./SchemaListingForm";
import { DraftAssistance } from "./DraftAssistance";
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function MassListingEditor({
  job,
  onChange,
  scope,
  store,
  definitions,
  saved,
  storageError,
  onClose,
}: {
  job: BulkJob;
  onChange: (j: BulkJob) => void;
  scope: LocalScope;
  store: LocalDrafts;
  definitions: ProductDefinition[];
  saved: boolean;
  storageError: string;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<number[]>([]),
    [detail, setDetail] = useState<number | null>(null),
    [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [invalid, setInvalid] = useState(false),
    [count, setCount] = useState(10),
    [message, setMessage] = useState(
      job.creation?.recovered
        ? "Recovered a new local copy; nothing was uploaded."
        : "",
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false),
    [result, setResult] = useState<BulkJob | null>(null),
    [bulkField, setBulkField] = useState("attributes.brand"),
    [bulkText, setBulkText] = useState(""),
    [familySku, setFamilySku] = useState(""),
    [familyTheme, setFamilyTheme] = useState(""),
    [dimension, setDimension] = useState("");
  const undo = useRef<BulkJob[]>([]),
    redo = useRef<BulkJob[]>([]),
    live = useRef(true),
    abort = useRef<AbortController | null>(null),
    recovery = useRef<HTMLInputElement>(null);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      abort.current?.abort();
    };
  }, []);
  function change(fn: (j: BulkJob) => void, history = true) {
    if (!scope.canWrite || busy) return;
    try {
      const next = structuredClone(job);
      fn(next);
      if (history) {
        undo.current = [...undo.current, structuredClone(job)].slice(-5);
        redo.current = [];
      }
      next.revision++;
      next.updatedAt = new Date().toISOString();
      delete next.creation!.submissionId;
      delete next.creation!.submittedRevision;
      next.rows.forEach((r) => {
        r.status = "draft";
        r.issues = [];
      });
      onChange(next);
      setResult(null);
      setConfirm(false);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function act(fn: () => Promise<void>) {
    setError("");
    try {
      await fn();
    } catch (e) {
      if (live.current) setError((e as Error).message);
    }
  }
  const row = job.rows.find((r) => r.row === detail),
    filtered = job.rows.filter(
      (r) =>
        (r.data.name + " " + r.data.sku)
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (!invalid || r.issues.length),
    ),
    visible = filtered.slice((page - 1) * 25, page * 25),
    canWrite = scope.canWrite && !busy;
  const readImage = useCallback(
    (id: string) => store.image(scope, job.id, id),
    [store, scope, job.id],
  );
  const saveImage = useCallback(
    (id: string, blob: Blob) => store.putImage(scope, job.id, id, blob),
    [store, scope, job.id],
  );
  function validate() {
    try {
      const copy = structuredClone(job);
      for (const r of copy.rows) {
        const parsed = listingDataSchema.safeParse(r.data);
        if (parsed.success) r.data = parsed.data;
      }
      validateBulk(copy, new Map(definitions.map((d) => [d.id, d])));
      for (const r of copy.rows)
        if (
          r.data.creationType !== "parent" &&
          !r.localImages?.length &&
          !r.data.images.length
        ) {
          r.issues.push({
            path: "/images",
            code: "IMAGE_REQUIRED",
            message: "Add a product image",
          });
          r.status = "invalid";
        }
      onChange(copy);
      setMessage(
        `${copy.rows.filter((r) => !r.issues.length).length} valid; ${copy.rows.filter((r) => r.issues.length).length} need review. Server independently validates all products.`,
      );
      setConfirm(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function edit(r: BulkRow, field: string, value: unknown) {
    change((j) =>
      overrideField(
        j.rows.find((x) => x.row === r.row)!,
        field,
        value,
      ),
    );
  }
  const currentRow = row
    ? (result?.rows.find((r) => r.row === row.row) ?? row)
    : null;
  return (
    <section
      className="listing-shell bulk-shell sp-mass-workspace"
      aria-label="Mass listing workspace"
    >
      <div className="listing-intro">
        <div>
          <h2>Bulk Listing</h2>
          <p>
            Product information and images remain in this browser until you
            confirm Mass Submit. Amazon publishing is separate and disabled.
          </p>
        </div>
        <button type="button" disabled={busy} onClick={onClose}>
          Local draft library
        </button>
      </div>
      <dl className="sp-mass-summary" aria-label="Batch summary">
        <div>
          <dt>Products</dt>
          <dd>{job.rows.length}</dd>
        </div>
        <div>
          <dt>Selected</dt>
          <dd>{selected.length}</dd>
        </div>
        <div>
          <dt>Shared information</dt>
          <dd>{job.creation!.confirmed ? "Confirmed" : "Review required"}</dd>
        </div>
      </dl>
      <p role="status">
        {busy
          ? message
          : saved
            ? "Saved locally — browser storage can be cleared or evicted. Export important work."
            : "Saving locally…"}
      </p>
      {error && <p role="alert">{error}</p>}
      {storageError && (
        <p role="alert">
          Local save failed: {storageError} Keep this tab open and export
          recovery before leaving.
        </p>
      )}
      {!busy && message && <p role="status">{message}</p>}
      {busy && <progress aria-label="Saving drafts to SellerPiece" />}
      <div className="bulk-controls">
        <label>
          Batch name
          <input
            value={job.filename}
            disabled={!canWrite}
            onChange={(e) =>
              change((j) => {
                j.filename = e.target.value.slice(0, 200);
              })
            }
          />
        </label>
        <button
          disabled={!canWrite || !undo.current.length}
          onClick={() => {
            const previous = undo.current.pop()!;
            redo.current.push(structuredClone(job));
            previous.revision = job.revision + 1;
            delete previous.creation!.submissionId;
            onChange(previous);
          }}
        >
          Undo batch edit
        </button>
        <button
          disabled={!canWrite || !redo.current.length}
          onClick={() => {
            const next = redo.current.pop()!;
            undo.current.push(structuredClone(job));
            next.revision = job.revision + 1;
            delete next.creation!.submissionId;
            onChange(next);
          }}
        >
          Redo batch edit
        </button>
        <button
          disabled={busy}
          onClick={() =>
            void act(async () =>
              download(
                await exportRecovery(store, scope, job),
                "sellerpiece-batch-recovery.json",
              ),
            )
          }
        >
          Export batch with images
        </button>
        <label>
          Import batch recovery
          <input
            ref={recovery}
            type="file"
            accept=".json"
            disabled={!canWrite}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                void act(async () => {
                  const imported = await importRecovery(store, scope, f);
                  onChange(imported);
                  setMessage(
                    "Recovered a new local copy; nothing was uploaded.",
                  );
                });
            }}
          />
        </label>
      </div>
      <details className="panel bulk-section" open={!job.creation!.confirmed}>
        <summary>1. Shared information — {job.marketplace}</summary>
        <p>
          Inherited fields update when shared information changes. Explicit
          product overrides, including empty values, are preserved.
        </p>
        <label>
          Shared product type
          <input
            aria-label="Shared product type"
            disabled={!canWrite}
            value={job.creation!.shared.productType}
            onChange={(e) =>
              change((j) =>
                updateShared(j, "productType", e.target.value.toUpperCase()),
              )
            }
          />
        </label>
        <fieldset disabled={!canWrite}>
          <ListingFields
            data={job.creation!.shared}
            shared
            onChange={(f, v) => change((j) => updateShared(j, f, v))}
          />
        </fieldset>
        <label>
          Product-type definition
          <select
            aria-label="Product-type definition"
            value={
              job.creation!.definitionId ?? job.rows[0]?.definitionId ?? ""
            }
            disabled={!canWrite}
            onChange={(e) =>
              change((j) => {
                const def = definitions.find((d) => d.id === e.target.value);
                if (def) updateShared(j, "productType", def.productType);
                j.creation!.definitionId = def?.id ?? null;
                j.rows.forEach((r) => (r.definitionId = def?.id ?? null));
              })
            }
          >
            <option value="">No verified definition available</option>
            {definitions
              .filter((d) => d.marketplace === job.marketplace)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.productType} · {d.version}
                </option>
              ))}
          </select>
        </label>
        <fieldset disabled={!canWrite}>
          <SchemaListingForm
            shared
            data={job.creation!.shared}
            definition={definitions.find(
              (d) =>
                d.id ===
                (job.creation!.definitionId ?? job.rows[0]?.definitionId),
            )}
            onChange={(name, value) =>
              change((j) => updateShared(j, "attributes." + name, value))
            }
          />
        </fieldset>
        <button
          disabled={!canWrite || !job.creation!.shared.productType}
          onClick={() =>
            change((j) => {
              j.creation!.confirmed = true;
              if (!j.rows.length) addRows(j, 1);
            })
          }
        >
          Confirm shared information
        </button>
      </details>
      <div className="panel bulk-section">
        <h3>2. Products — {job.rows.length} / 500</h3>
        <div className="bulk-controls">
          <label>
            Number of new rows
            <input
              aria-label="Number of new rows"
              type="number"
              min={1}
              max={500}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
          <button
            disabled={!canWrite || !job.creation!.confirmed}
            onClick={() =>
              change((j) => {
                addRows(j, count);
                const def = definitions.find(
                  (d) =>
                    d.marketplace === j.marketplace &&
                    d.productType === j.creation!.shared.productType,
                );
                j.rows
                  .filter((r) => !r.definitionId)
                  .forEach((r) => (r.definitionId = def?.id ?? null));
              })
            }
          >
            Add empty products
          </button>
          <label>
            Search products
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={invalid}
              onChange={(e) => {
                setInvalid(e.target.checked);
                setPage(1);
              }}
            />
            Only products with errors
          </label>
          <button
            disabled={!canWrite || !selected.length}
            onClick={() => {
              if (
                window.confirm(
                  "Delete selected products locally? Undo is available.",
                )
              )
                change((j) => removeRows(j, selected));
            }}
          >
            Delete selected products
          </button>
        </div>
        <div
          className="listing-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Scrollable product spreadsheet"
        >
          <table>
            <thead>
              <tr>
                <th>Select</th>
                <th>SKU</th>
                <th>Item name</th>
                <th>Listing title</th>
                <th>Images / validation</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.row}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={"Select product " + r.row}
                      checked={selected.includes(r.row)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, r.row]
                            : selected.filter((n) => n !== r.row),
                        )
                      }
                    />
                  </td>
                  <td>
                    <input
                      aria-label={"SKU row " + r.row}
                      onPaste={(e) => {
                        const value = e.clipboardData.getData("text");
                        if (!/[\t\n]/.test(value)) return;
                        e.preventDefault();
                        change((j) => {
                          const start = filtered.findIndex(
                            (x) => x.row === r.row,
                          );
                          value
                            .trimEnd()
                            .split(/\r?\n/)
                            .forEach((line, n) => {
                              const destination = filtered[start + n];
                              if (!destination) return;
                              const target = j.rows.find(
                                (x) => x.row === destination.row,
                              )!;
                              line
                                .split("\t")
                                .slice(0, 3)
                                .forEach((text, column) =>
                                  overrideField(
                                    target,
                                    ["sku", "name", "attributes.item_name"][
                                      column
                                    ],
                                    column === 2 ? textAttribute(text) : text,
                                  ),
                                );
                            });
                        });
                      }}
                      value={r.data.sku}
                      disabled={!canWrite}
                      onChange={(e) => edit(r, "sku", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={"Item name row " + r.row}
                      value={r.data.name}
                      disabled={!canWrite}
                      onChange={(e) => edit(r, "name", e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={"Title row " + r.row}
                      value={attributeText(r.data, "item_name")}
                      disabled={!canWrite}
                      onChange={(e) =>
                        edit(
                          r,
                          "attributes.item_name",
                          textAttribute(e.target.value),
                        )
                      }
                    />
                  </td>
                  <td>
                    {r.localImages?.length ?? 0} local images ·{" "}
                    {r.issues.length} issues
                  </td>
                  <td>
                    <button type="button" onClick={() => setDetail(r.row)}>
                      Edit product {r.row}
                    </button>
                    <button
                      disabled={!canWrite}
                      onClick={() => change((j) => duplicateRow(j, r.row))}
                    >
                      Duplicate product {r.row}
                    </button>
                    <button
                      disabled={!canWrite || job.rows[0].row === r.row}
                      onClick={() => change((j) => moveRow(j, r.row, -1))}
                    >
                      Move product {r.row} up
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bulk-controls">
          <button disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>
            Previous products
          </button>
          <span>
            Page {page} · {filtered.length} products
          </span>
          <button
            disabled={page * 25 >= filtered.length}
            onClick={() => setPage((n) => n + 1)}
          >
            Next products
          </button>
          <button onClick={() => setSelected(visible.map((r) => r.row))}>
            Select visible products
          </button>
        </div>
        <h4>Apply to selected products</h4>
        <div className="bulk-controls">
          <label>
            Shared field
            <select
              value={bulkField}
              onChange={(e) => setBulkField(e.target.value)}
            >
              <option value="productType">Product type</option>
              {attributeFields.map(([key, title]) => (
                <option key={key} value={"attributes." + key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Selected product value
            <input
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
          </label>
          <button
            disabled={!canWrite || !selected.length}
            onClick={() =>
              change((j) =>
                j.rows
                  .filter((r) => selected.includes(r.row))
                  .forEach((r) =>
                    overrideField(
                      r,
                      bulkField,
                      bulkField.startsWith("attributes.")
                        ? textAttribute(bulkText)
                        : bulkText,
                    ),
                  ),
              )
            }
          >
            Override selected products
          </button>
          <button
            disabled={!canWrite || !selected.length}
            onClick={() =>
              change((j) =>
                j.rows
                  .filter((r) => selected.includes(r.row))
                  .forEach((r) => inheritField(j, r, bulkField)),
              )
            }
          >
            Restore selected shared value
          </button>
        </div>
        <details>
          <summary>Create parent-child family from selected products</summary>
          <label>
            Parent SKU
            <input
              value={familySku}
              onChange={(e) => setFamilySku(e.target.value)}
            />
          </label>
          <label>
            Variation theme
            <input
              value={familyTheme}
              onChange={(e) => setFamilyTheme(e.target.value)}
            />
          </label>
          <label>
            Variation dimension
            <select
              aria-label="Variation dimension"
              value={dimension}
              onChange={(e) => setDimension(e.target.value)}
            >
              <option value="">Choose a category attribute</option>
              {(() => {
                const first = job.rows.find((r) => r.row === selected[0]);
                const def = definitions.find(
                  (d) => d.id === first?.definitionId,
                );
                return def
                  ? schemaDestinations(def)
                      .filter((d) =>
                        ["string", "number", "integer"].includes(d.type),
                      )
                      .map((d) => (
                        <option key={d.path} value={d.path}>
                          {d.title} ({d.path})
                        </option>
                      ))
                  : [];
              })()}
            </select>
          </label>
          <p>
            Choose a parent first, then children. The actual definition must
            support this theme and each child's distinct dimension values.
          </p>
          <button
            disabled={
              !canWrite ||
              selected.length < 2 ||
              !familySku ||
              !familyTheme ||
              !dimension.startsWith("/")
            }
            onClick={() =>
              change((j) =>
                createDraftFamily(
                  j,
                  selected,
                  familySku,
                  familyTheme,
                  dimension,
                ),
              )
            }
          >
            Create draft family
          </button>
        </details>
      </div>
      {row && (
        <div
          className="panel bulk-section"
          aria-label="Detailed product editor"
        >
          <h3>Product {row.row} — detailed mode</h3>
          <button onClick={() => setDetail(null)}>Close product details</button>
          <fieldset disabled={!canWrite}>
            <label>
              Item name
              <input
                aria-label="Detailed item name"
                value={row.data.name}
                onChange={(e) => edit(row, "name", e.target.value)}
              />
            </label>
            <label>
              SKU
              <input
                aria-label="Detailed SKU"
                value={row.data.sku}
                onChange={(e) => edit(row, "sku", e.target.value)}
              />
            </label>
            <label>
              Creation type
              <select
                value={row.data.creationType}
                onChange={(e) => edit(row, "creationType", e.target.value)}
              >
                {["new", "offer", "parent", "child"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Existing ASIN
              <input
                value={row.data.asin}
                onChange={(e) =>
                  edit(row, "asin", e.target.value.toUpperCase())
                }
              />
            </label>
            <label>
              Parent SKU
              <input
                aria-label="Detailed parent SKU"
                value={row.data.parentSku}
                onChange={(e) => edit(row, "parentSku", e.target.value)}
              />
            </label>
            <ListingFields
              data={row.data}
              onChange={(f, v) => edit(row, f, v)}
            />
            <SchemaListingForm
              definition={definitions.find((d) => d.id === row.definitionId)}
              data={row.data}
              onChange={(name, value) => edit(row, "attributes." + name, value)}
            />
            <ListingImageManager
              ids={row.localImages ?? []}
              read={readImage}
              store={saveImage}
              disabled={!canWrite}
              onChange={(ids) =>
                change((j) => {
                  j.rows.find((r) => r.row === row.row)!.localImages = ids;
                })
              }
            />
            <button
              type="button"
              disabled={!selected.length}
              onClick={() =>
                change((j) =>
                  j.rows
                    .filter((r) => selected.includes(r.row))
                    .forEach((r) => {
                      r.localImages = [...(row.localImages ?? [])];
                    }),
                )
              }
            >
              Copy these images to selected products
            </button>
          </fieldset>
          <DraftAssistance
            key={row.row + ":" + (row.localImages ?? []).join(",")}
            data={row.data}
            disabled={!canWrite}
            readImage={
              row.localImages?.[0]
                ? () => readImage(row.localImages![0])
                : undefined
            }
            onApply={(changes) =>
              change((j) => {
                const target = j.rows.find((r) => r.row === row.row)!;
                for (const [field, value] of Object.entries(changes))
                  overrideField(target, field, value);
              })
            }
          />
          <h4>Complete listing preview</h4>
          <pre
            tabIndex={0}
            aria-label="Complete listing preview"
            style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
          >
            {JSON.stringify(row.data, null, 2)}
          </pre>
          {currentRow?.issues.map((issue, i) => (
            <p role="alert" key={i}>
              {issue.path}: {issue.message}
            </p>
          ))}
        </div>
      )}
      <div className="panel bulk-section sp-mass-review">
        <h3>3. Mass Submit — save seller drafts</h3>
        <p>
          Creates server-saved SellerPiece drafts only. Local copies and
          original images remain available for recovery. Invalid products are
          reported individually.
        </p>
        <button
          disabled={!canWrite || !job.rows.length || !job.creation!.confirmed}
          onClick={validate}
        >
          Review Mass Submit
        </button>
        {confirm && (
          <>
            <p>
              {job.rows.length} products ·{" "}
              {job.rows.filter((r) => !r.issues.length).length} preliminarily
              valid · {job.rows.filter((r) => r.issues.length).length} need
              review.
            </p>
            {job.rows
              .filter((r) => r.issues.length)
              .map((r) => (
                <button key={r.row} onClick={() => setDetail(r.row)}>
                  Review errors in product {r.row}
                </button>
              ))}
            <button
              disabled={!canWrite}
              onClick={() =>
                void act(async () => {
                  setBusy(true);
                  abort.current = new AbortController();
                  try {
                    const cloud = await submitMass(
                      job,
                      scope,
                      store,
                      async (next) => {
                        await store.save(scope, next);
                        if (live.current) onChange(next);
                      },
                      (s) => {
                        if (live.current) setMessage(s);
                      },
                      abort.current.signal,
                    );
                    if (live.current) {
                      setResult(cloud);
                      setMessage(
                        Object.keys(cloud.mass!.accepted).length +
                          " drafts durably saved. " +
                          (cloud.rows.length -
                            Object.keys(cloud.mass!.accepted).length) +
                          " require correction. Local copy retained.",
                      );
                    }
                  } finally {
                    if (live.current) setBusy(false);
                  }
                })
              }
            >
              Confirm Mass Submit
            </button>
          </>
        )}
        {job.creation!.submissionId && !busy && (
          <button
            disabled={!canWrite}
            onClick={() => {
              if (
                window.confirm(
                  "Abandon remaining server intake work? Already accepted drafts and local recovery files will be retained.",
                )
              )
                void act(async () => {
                  const { request } = await import("../api");
                  await request(
                    "/api/bulk-listings/mass/" +
                      job.creation!.submissionId +
                      "/abandon",
                    { confirm: "ABANDON INTAKE" },
                    "POST",
                  );
                  const next = structuredClone(job);
                  delete next.creation!.submissionId;
                  delete next.creation!.submittedRevision;
                  next.revision++;
                  onChange(next);
                  setMessage(
                    "Intake abandoned. Accepted drafts and local data remain.",
                  );
                });
            }}
          >
            Abandon server intake
          </button>
        )}
        {job.creation!.submissionId && !busy && (
          <button
            disabled={!canWrite}
            onClick={() =>
              void act(async () => {
                setBusy(true);
                abort.current = new AbortController();
                try {
                  const cloud = await submitMass(
                    job,
                    scope,
                    store,
                    async (next) => {
                      await store.save(scope, next);
                      if (live.current) onChange(next);
                    },
                    setMessage,
                    abort.current.signal,
                  );
                  if (live.current) {
                    setResult(cloud);
                    setMessage(
                      "Submission recovered; " +
                        Object.keys(cloud.mass!.accepted).length +
                        " drafts accepted.",
                    );
                  }
                } finally {
                  if (live.current) setBusy(false);
                }
              })
            }
          >
            Resume acknowledged submission
          </button>
        )}
        {result && (
          <>
            <dl className="sp-mass-summary" aria-label="Server draft results">
              <div>
                <dt>Intake state</dt>
                <dd>{result.status.replaceAll("_", " ")}</dd>
              </div>
              <div>
                <dt>Saved drafts</dt>
                <dd>{Object.keys(result.mass!.accepted).length}</dd>
              </div>
              <div>
                <dt>Rows requiring review</dt>
                <dd>
                  {result.rows.length -
                    Object.keys(result.mass!.accepted).length}
                </dd>
              </div>
            </dl>
            <a href="#Listing Manager">Open server-saved listings</a>
            <button
              disabled={
                !canWrite ||
                !result.rows.some((r) => !result.mass!.accepted[String(r.row)])
              }
              onClick={() => {
                const next = structuredClone(job);
                next.id = crypto.randomUUID();
                next.rows = next.rows.filter(
                  (r) => !result.mass!.accepted[String(r.row)],
                );
                next.revision = 1;
                delete next.creation!.submissionId;
                delete next.creation!.submittedRevision;
                void act(async () => {
                  for (const hash of new Set(
                    next.rows.flatMap((r) => r.localImages ?? []),
                  )) {
                    const blob = await store.image(scope, job.id, hash);
                    if (!blob) throw Error("A recovery image is missing");
                    await store.putImage(scope, next.id, hash, blob);
                  }
                  await store.save(scope, next);
                  onChange(next);
                });
              }}
            >
              Create local correction batch from unaccepted products
            </button>
            {result.rows
              .filter(
                (r) => r.issues.length && !result.mass!.accepted[String(r.row)],
              )
              .map((r) => (
                <div key={r.row}>
                  <button
                    onClick={() => {
                      onChange({
                        ...job,
                        rows: job.rows.map((x) =>
                          x.row === r.row ? { ...x, issues: r.issues } : x,
                        ),
                      });
                      setDetail(r.row);
                    }}
                  >
                    Correct product {r.row}
                  </button>
                  <p>{r.issues.map((i) => i.message).join("; ")}</p>
                </div>
              ))}
          </>
        )}
      </div>
    </section>
  );
}
