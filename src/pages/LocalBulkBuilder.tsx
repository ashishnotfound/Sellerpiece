import { FileDrop } from "../ui/FileDrop";
import { useEffect, useMemo, useRef, useState } from "react";
import { request } from "../api";
import {
  LocalDrafts,
  localJob,
  scopeKey,
  type LocalScope,
  type LocalDraft,
} from "../domain/local-drafts";
import {
  applyMapping,
  suggestMapping,
  schemaDestinations,
  validateBulk,
  setPath,
  getPath,
} from "../domain/bulk-editor";
import { listingDataSchema } from "../domain/listing-validation";
import { csvExport } from "../domain/bulk-file-text";
import type { BulkJob, BulkMapping } from "../domain/bulk-types";
import type { ProductDefinition, ListingData } from "../domain/listing-types";
import "./listings.css";
import "./bulk-listings.css";
import { ResearchKeywordPicker } from "../components/ResearchKeywordPicker";
import { MassListingEditor } from "../components/MassListingEditor";
import { createBatch } from "../domain/mass-editor";
const store = new LocalDrafts();
function exportFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function LocalBulkBuilder({ embedded = false }: { embedded?: boolean }) {
  const [localFile, setLocalFile] = useState<File>();
  const [scope, setScope] = useState<LocalScope | null>(null),
    [drafts, setDrafts] = useState<LocalDraft[]>([]),
    [job, setJob] = useState<BulkJob | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false),
    [localSaveError, setLocalSaveError] = useState(""),
    [market, setMarket] = useState<"IN" | "US">("IN"),
    [defs, setDefs] = useState<ProductDefinition[]>([]),
    [definition, setDefinition] = useState(""),
    [mapping, setMapping] = useState<BulkMapping[]>([]),
    [q, setQ] = useState(""),
    [sort, setSort] = useState(false),
    [selected, setSelected] = useState<number[]>([]),
    [scroll, setScroll] = useState(0),
    [value, setValue] = useState(""),
    [field, setField] = useState("data.productType"),
    [emptyOnly, setEmptyOnly] = useState(true),
    [overwrite, setOverwrite] = useState(false),
    [parent, setParent] = useState(""),
    [theme, setTheme] = useState(""),
    [dimension, setDimension] = useState(""),
    [usage, setUsage] = useState<{ usage?: number; quota?: number }>({}),
    [visible, setVisible] = useState(true);
  const [verificationAttempt, setVerificationAttempt] = useState(0);
  const [verificationFailed, setVerificationFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    worker = useRef<Worker | null>(null),
    scopeRef = useRef(""),
    current = useRef(job);
  current.current = job;
  const definitions = useMemo(
    () => new Map(defs.map((d) => [d.id, d])),
    [defs],
  );
  const definitionValue = defs.find((d) => d.id === definition),
    destinations = definitionValue ? schemaDestinations(definitionValue) : [];
  async function refreshDrafts(s: LocalScope) {
    setDrafts(await store.list(s));
    if (navigator.storage?.estimate)
      setUsage(await navigator.storage.estimate());
  }
  useEffect(() => {
    let active = true;
    let generation = 0;
    const verify = async () => {
      const checking = ++generation;
      try {
        const s = await request<LocalScope>("/api/bulk-listings/local-context");
        if (!active || checking !== generation) return;
        if (scopeRef.current && scopeRef.current !== scopeKey(s)) {
          setLocalFile(undefined);
          setJob(null);
          setDrafts([]);
          setDefs([]);
          setSelected([]);
        }
        scopeRef.current = scopeKey(s);
        setVerificationFailed(false);
        setScope(s);
        try {
          const drafts = await store.list(s);
          const estimate = await navigator.storage?.estimate?.();
          if (active && checking === generation) {
            setDrafts(drafts);
            if (estimate) setUsage(estimate);
          }
        } catch {
          if (active && checking === generation)
            setError(
              "SellerPiece could not read the drafts saved in this browser.",
            );
        }
      } catch {
        if (active && checking === generation) {
          scopeRef.current = "";
          setLocalFile(undefined);
          setScope(null);
          setJob(null);
          setDefs([]);
          setDrafts([]);
          setSelected([]);
          setVerificationFailed(true);
        }
      }
    };
    void verify();
    const focus = () => void verify();
    const authChange = () => {
      setLocalFile(undefined);
      setScope(null);
      setJob(null);
      setDefs([]);
      setDrafts([]);
      void verify();
    };
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("sellerpiece-session")
        : null;
    if (channel) channel.onmessage = authChange;
    window.addEventListener("focus", focus);
    window.addEventListener("sellerpiece-session-changed", authChange);
    return () => {
      active = false;
      window.removeEventListener("focus", focus);
      window.removeEventListener("sellerpiece-session-changed", authChange);
      channel?.close();
      worker.current?.terminate();
    };
  }, [verificationAttempt]);
  useEffect(() => {
    if (!scope) return;
    let active = true;
    request<ProductDefinition[]>("/api/bulk-listings/definitions")
      .then((d) => {
        if (active) setDefs(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [scope]);
  useEffect(() => {
    if (!scope || !job || !scope.canWrite) return;
    setSaved(false);
    const key = scopeKey(scope),
      timer = setTimeout(() => {
        store
          .save(scope, job)
          .then(() => {
            if (key === scopeRef.current) {
              setSaved(true);
              setLocalSaveError("");
              void refreshDrafts(scope);
            }
          })
          .catch((e) => {
            setError((e as Error).message);
            setLocalSaveError((e as Error).message);
          });
      }, 500);
    return () => clearTimeout(timer);
  }, [scope, job]);
  useEffect(() => {
    const navigate = (event: MouseEvent) => {
      const anchor =
        event.target instanceof Element
          ? (event.target.closest("a[href]") as HTMLAnchorElement | null)
          : null;
      if (
        !anchor ||
        anchor.target === "_blank" ||
        anchor.hasAttribute("download") ||
        !scope?.canWrite ||
        saved ||
        !current.current
      )
        return;
      const url = new URL(anchor.href);
      if (url.origin !== location.origin || url.href === location.href) return;
      event.preventDefault();
      event.stopPropagation();
      const snapshot = current.current,
        key = scopeKey(scope);
      void store
        .save(scope, snapshot)
        .then(() => {
          if (key !== scopeRef.current) return;
          if (
            current.current?.id !== snapshot.id ||
            current.current.revision !== snapshot.revision
          ) {
            setNotice(
              "New edits appeared while saving. Choose the destination again when ready.",
            );
            return;
          }
          setSaved(true);
          setLocalSaveError("");
          location.assign(url.href);
        })
        .catch((e) => setLocalSaveError((e as Error).message));
    };
    document.addEventListener("click", navigate, true);
    return () => document.removeEventListener("click", navigate, true);
  }, [scope, saved]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (current.current && !saved) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [saved]);
  function change(fn: (j: BulkJob) => void, reason: string) {
    if (!job || !scope?.canWrite) return;
    const j = structuredClone(job);
    j.history.push({
      rows: structuredClone(j.rows),
      mapping: structuredClone(j.mapping),
      reason,
    });
    j.history = j.history.slice(-5);
    j.redo = [];
    j.rows.forEach((r) => {
      r.status = "draft";
      r.issues = r.issues.filter((i) => i.code === "EXTRA_CELLS");
    });
    fn(j);
    j.revision++;
    j.updatedAt = new Date().toISOString();
    setJob(j);
    setError("");
  }
  async function act(fn: () => Promise<void> | void) {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function rowsFor(j: BulkJob) {
    return selected.length
      ? j.rows.filter((r) => selected.includes(r.row))
      : j.rows;
  }
  async function importFile() {
    const file = embedded ? localFile : input.current?.files?.[0];
    if (!file || !scope?.canWrite) return;
    setBusy(true);
    setError("");
    const started = performance.now();
    const w = new Worker(
      new URL("../workers/local-import.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.current = w;
    const owner = scopeKey(scope);
    w.onmessage = (e) => {
      w.terminate();
      setBusy(false);
      if (owner !== scopeRef.current) return;
      if (e.data.error) {
        setError(e.data.error);
        return;
      }
      const j = localJob(
        file.name,
        market,
        e.data.result.columns,
        e.data.result.rows,
      );
      j.mapping = suggestMapping(j.columns);
      setJob(j);
      setMapping(j.mapping);
      setSelected([]);
      setNotice(
        `Imported ${j.rows.length} rows locally in ${Math.round(performance.now() - started)} ms. No spreadsheet was uploaded.`,
      );
    };
    w.onerror = () => {
      w.terminate();
      setBusy(false);
      setError(
        "Local processing failed. Export or try the cloud compatibility workflow.",
      );
    };
    const data = await file.arrayBuffer();
    w.postMessage({ data, filename: file.name, marketplace: market }, [data]);
  }
  function history(direction: "undo" | "redo") {
    if (!job) return;
    const j = structuredClone(job),
      from = direction === "undo" ? j.history : j.redo,
      to = direction === "undo" ? j.redo : j.history,
      previous = from.pop();
    if (!previous) return;
    to.push({ rows: j.rows, mapping: j.mapping, reason: previous.reason });
    j.rows = previous.rows;
    j.mapping = previous.mapping;
    j.revision++;
    setJob(j);
    setMapping(j.mapping);
  }
  function edit(row: number, key: keyof ListingData, v: string) {
    change((j) => {
      const r = j.rows.find((r) => r.row === row)!;
      r.data = { ...r.data, [key]: v };
      r.provenance[key] = "Local seller edit";
    }, "Cell edit");
  }
  const filtered = useMemo(() => {
    const rows =
      job?.rows.filter((r) =>
        (r.data.sku + " " + r.data.name)
          .toLowerCase()
          .includes(q.toLowerCase()),
      ) ?? [];
    return sort
      ? [...rows].sort((a, b) => a.data.sku.localeCompare(b.data.sku))
      : rows;
  }, [job, q, sort]);
  const start = Math.max(0, Math.floor(scroll / 44) - 4),
    rendered = filtered.slice(start, start + 22);
  async function backup(validate: boolean) {
    if (!job || !scope) return;
    setBusy(true);
    try {
      const snapshot = {
        filename: job.filename,
        marketplace: job.marketplace,
        columns: job.columns,
        mapping: job.mapping,
        rows: job.rows.map((r) => ({
          row: r.row,
          source: r.source,
          data: r.data,
          definitionId: r.definitionId,
          variationDimensions: r.variationDimensions,
        })),
      };
      const encoded = JSON.stringify(snapshot);
      if (new Blob([encoded]).size > 3 * 1024 * 1024)
        throw Error(
          "Cloud snapshots are limited to 3 MiB for serverless compatibility. Split this draft.",
        );
      const tenant = sessionStorage.getItem("ledgerboard_workspace");
      const response = await fetch("/api/bulk-listings/local-backup", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/octet-stream",
          ...(tenant ? { "X-Tenant-ID": tenant } : {}),
        },
        body: encoded,
      });
      const cloud = await response.json();
      if (!response.ok) throw Error(cloud.error ?? "Backup failed");
      if (validate) {
        const queued = await request<BulkJob>(
          "/api/bulk-listings/" + cloud.id + "/validate",
          { revision: cloud.revision },
          "POST",
        );
        await request(
          "/api/bulk-listings/" + cloud.id + "/run",
          { revision: queued.revision },
          "POST",
        );
      }
      setNotice(
        `Cloud snapshot ${cloud.id} saved${validate ? " and independently validated" : ""}. Review authoritative results in Bulk Jobs.`,
      );
    } finally {
      setBusy(false);
    }
  }
  if (!scope)
    return (
      <section className="panel bulk-section">
        <h2>Local Bulk Builder</h2>
        {verificationFailed ? (
          <div className="sp-editor-feedback" role="alert">
            <p>
              SellerPiece could not verify access to drafts saved in this
              browser.
            </p>
            <button
              type="button"
              className="button"
              onClick={() => {
                setVerificationFailed(false);
                setVerificationAttempt((attempt) => attempt + 1);
              }}
            >
              Verify workspace again
            </button>
          </div>
        ) : (
          <p role="status">
            Verifying user and workspace before opening local drafts…
          </p>
        )}
      </section>
    );
  if (job?.creation)
    return (
      <MassListingEditor
        key={scopeKey(scope) + ":" + job.id}
        job={job}
        scope={scope}
        store={store}
        definitions={defs}
        saved={saved}
        storageError={localSaveError}
        onClose={() => {
          if (saved) setJob(null);
          else
            void store
              .save(scope, job)
              .then(() => setJob(null))
              .catch((e) => setLocalSaveError((e as Error).message));
        }}
        onChange={(j) => {
          if (scopeKey(scope) === scopeRef.current) setJob(j);
        }}
      />
    );
  return (
    <section
      className="listing-shell bulk-shell"
      aria-label="Local bulk workspace"
    >
      <div className="listing-intro">
        <div>
          <span className="listing-eyebrow">LISTINGS / LOCAL-FIRST</span>
          <h2>Local Bulk Builder</h2>
          <p>
            Spreadsheet work stays in this browser until you explicitly save a
            cloud snapshot.
          </p>
        </div>
        <span className="listing-safety">Live writes disabled</span>
      </div>
      <div className="listing-connection">
        <strong>Local-only work can be cleared or evicted.</strong>
        <span>
          Export important drafts or save a cloud backup. Local validation is
          preliminary; server validation remains mandatory.
        </span>
      </div>
      {error && (
        <p className="bulk-message bulk-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="bulk-message" role="status">
          {notice}
        </p>
      )}
      <div className="panel bulk-section sp-local-bulk-library">
        <section aria-label="Start a local draft">
          <h3>Create or import</h3>
          <div className="bulk-controls">
            <label>
              Local marketplace
              <select
                value={market}
                onChange={(e) => setMarket(e.target.value as "IN" | "US")}
              >
                <option value="IN">India</option>
                <option value="US">US</option>
              </select>
            </label>
            {embedded ? (
              <FileDrop
                input={input}
                label="Local spreadsheet"
                file={localFile}
                onFile={setLocalFile}
                disabled={!scope.canWrite || busy}
              />
            ) : (
              <label>
                Local spreadsheet
                <input
                  ref={input}
                  type="file"
                  accept=".csv,.xlsx,.json"
                  disabled={!scope.canWrite || busy}
                />
              </label>
            )}
            <button
              disabled={!scope.canWrite || busy || (embedded && !localFile)}
              onClick={() => act(importFile)}
            >
              Import locally
            </button>
            <button
              disabled={!scope.canWrite || busy}
              onClick={() => {
                setJob(createBatch(market));
                setSelected([]);
              }}
            >
              Create product batch
            </button>
            <a href="#Bulk Jobs">Cloud compatibility workflow</a>
          </div>
          <p>
            Origin storage:{" "}
            {usage.usage === undefined
              ? "measurement unavailable"
              : `${(usage.usage / 1048576).toFixed(2)} MiB used`}{" "}
            {usage.quota
              ? `of ${(usage.quota / 1048576).toFixed(0)} MiB quota`
              : ""}
            . Only this verified account/workspace’s drafts are shown.
          </p>
        </section>
        <section className="sp-local-drafts" aria-label="Local draft library">
          <h3>Local drafts</h3>
          {!drafts.length && <p>No drafts in this browser yet.</p>}
          <ul>
            {drafts.map((d) => (
              <li key={d.id}>
                <span>
                  <strong>{d.job.filename}</strong> · {d.job.rows.length} rows
                </span>
                <div className="actions">
                  <button
                    onClick={() => {
                      setJob(d.job);
                      setMapping(d.job.mapping);
                      setSelected([]);
                    }}
                  >
                    Restore local draft
                  </button>{" "}
                  <button
                    onClick={() =>
                      act(async () => {
                        await store.delete(scope, d.job.id);
                        if (job?.id === d.job.id) setJob(null);
                        await refreshDrafts(scope);
                      })
                    }
                  >
                    Delete local draft
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {job && (
        <>
          <div className="listing-actions">
            <button
              disabled={busy || !scope.canWrite || job.rows.length > 500}
              onClick={() => {
                const next = structuredClone(job);
                next.creation = {
                  version: 1,
                  shared: {
                    ...createBatch(job.marketplace).creation!.shared,
                    productType: job.rows[0]?.data.productType ?? "",
                  },
                  confirmed: false,
                  definitionId: job.rows[0]?.definitionId ?? null,
                };
                next.rows.forEach((r) => {
                  r.localImages = [];
                  r.overrides = [
                    ...Object.keys(r.data.attributes).map(
                      (k) => "attributes." + k,
                    ),
                    ...(
                      [
                        "name",
                        "sku",
                        "productType",
                        "creationType",
                        "asin",
                        "parentSku",
                        "keywords",
                        "notes",
                      ] as const
                    ).filter((k) => Boolean(r.data[k]?.length)),
                  ];
                });
                setJob(next);
              }}
            >
              Continue in Bulk Listing creation
            </button>
            <strong>
              {job.filename} · {job.rows.length} rows
            </strong>
            <span>{saved ? "Saved locally" : "Saving locally…"}</span>
            <button
              disabled={!job.history.length}
              onClick={() => history("undo")}
            >
              Undo local edit
            </button>
            <button disabled={!job.redo.length} onClick={() => history("redo")}>
              Redo local edit
            </button>
            <button
              onClick={() =>
                exportFile(
                  "local-listings.json",
                  JSON.stringify(
                    job.rows.map((r) => r.data),
                    null,
                    2,
                  ),
                  "application/json",
                )
              }
            >
              Export local draft
            </button>
            <button
              disabled={busy || !scope.canWrite}
              onClick={() => act(() => backup(false))}
            >
              Save cloud snapshot
            </button>
            <button
              disabled={busy || !scope.canWrite}
              onClick={() => act(() => backup(true))}
            >
              Final server validation
            </button>
          </div>
          <details className="panel bulk-section">
            <summary>Column mapping and schema</summary>
            <label>
              Local product definition
              <select
                value={definition}
                onChange={(e) => setDefinition(e.target.value)}
              >
                <option value="">Metadata only</option>
                {defs
                  .filter((d) => d.marketplace === job.marketplace)
                  .map((d) => (
                    <option value={d.id} key={d.id}>
                      {d.productType} · {d.sellerId}
                    </option>
                  ))}
              </select>
            </label>
            {mapping.map((m, i) => (
              <div className="bulk-controls" key={m.column}>
                <strong>{m.column}</strong>
                <select
                  aria-label={"Local mapping " + m.column}
                  value={m.destination}
                  onChange={(e) =>
                    setMapping((v) =>
                      v.map((x, n) =>
                        n === i
                          ? {
                              ...x,
                              destination: e.target.value,
                              confirmed: false,
                            }
                          : x,
                      ),
                    )
                  }
                >
                  <option value="">Unmapped</option>
                  {[
                    "sku",
                    "name",
                    "productType",
                    "creationType",
                    "parentSku",
                    "asin",
                  ].map((k) => (
                    <option key={k} value={"data." + k}>
                      {k}
                    </option>
                  ))}
                  {destinations.map((d) => (
                    <option value={"attributes:" + d.path} key={d.path}>
                      {d.path}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={"Local format " + m.column}
                  value={m.mode}
                  onChange={(e) =>
                    setMapping((v) =>
                      v.map((x, n) =>
                        n === i
                          ? { ...x, mode: e.target.value as "text" | "json" }
                          : x,
                      ),
                    )
                  }
                >
                  <option value="text">Scalar</option>
                  <option value="json">JSON</option>
                </select>
                <label>
                  <input
                    type="checkbox"
                    checked={m.confirmed}
                    onChange={(e) =>
                      setMapping((v) =>
                        v.map((x, n) =>
                          n === i ? { ...x, confirmed: e.target.checked } : x,
                        ),
                      )
                    }
                  />
                  Confirm {m.column}
                </label>
              </div>
            ))}
            <button
              onClick={() =>
                act(() =>
                  change((j) => {
                    for (const r of rowsFor(j))
                      r.definitionId = definition || null;
                    applyMapping(
                      { ...j, rows: rowsFor(j) },
                      mapping,
                      definitions,
                    );
                    j.mapping = mapping;
                  }, "Local mapping"),
                )
              }
            >
              Apply local mapping
            </button>
          </details>
          <div className="panel bulk-section">
            <div className="bulk-controls">
              <label>
                Search local rows
                <input
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setScroll(0);
                  }}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={sort}
                  onChange={(e) => setSort(e.target.checked)}
                />
                Sort SKU
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={(e) => setVisible(e.target.checked)}
                />
                Show product-type column
              </label>
              <button onClick={() => setSelected(filtered.map((r) => r.row))}>
                Select filtered rows
              </button>
              <button onClick={() => setSelected([])}>
                Clear local selection
              </button>
            </div>
            <div
              style={{ height: 480, overflow: "auto" }}
              onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
              className="bulk-table-wrap"
              data-testid="local-grid"
            >
              <table className="bulk-grid">
                <caption>
                  {filtered.length} matching rows · {selected.length} selected ·
                  virtualized editing
                </caption>
                <thead>
                  <tr>
                    <th>Select</th>
                    <th>Row</th>
                    <th>SKU</th>
                    <th>Name</th>
                    {visible && <th>Type</th>}
                    <th>Role</th>
                    <th>Parent</th>
                    <th>Preliminary review</th>
                  </tr>
                </thead>
                <tbody>
                  {start > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={8}
                        style={{ height: start * 44, padding: 0 }}
                      />
                    </tr>
                  )}
                  {rendered.map((r) => (
                    <tr key={r.row} style={{ height: 44 }}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={"Local select row " + r.row}
                          checked={selected.includes(r.row)}
                          onChange={(e) =>
                            setSelected((v) =>
                              e.target.checked
                                ? [...v, r.row]
                                : v.filter((n) => n !== r.row),
                            )
                          }
                        />
                      </td>
                      <td>{r.row}</td>
                      {(
                        [
                          "sku",
                          "name",
                          ...(visible ? ["productType"] : []),
                          "creationType",
                          "parentSku",
                        ] as (keyof ListingData)[]
                      ).map((k) => (
                        <td key={k}>
                          <input
                            aria-label={`Local ${k} row ${r.row}`}
                            value={String(r.data[k])}
                            disabled={!scope.canWrite}
                            onChange={(e) => edit(r.row, k, e.target.value)}
                            onPaste={(e) => {
                              const text = e.clipboardData.getData("text");
                              if (!/[\t\n]/.test(text)) return;
                              e.preventDefault();
                              void act(() =>
                                change((j) => {
                                  const keys = [
                                      "sku",
                                      "name",
                                      "productType",
                                      "creationType",
                                      "parentSku",
                                    ] as const,
                                    index = filtered.findIndex(
                                      (x) => x.row === r.row,
                                    ),
                                    column = keys.indexOf(
                                      k as (typeof keys)[number],
                                    );
                                  if (column < 0) return;
                                  text
                                    .trimEnd()
                                    .split(/\r?\n/)
                                    .forEach((line, n) => {
                                      const target = filtered[index + n];
                                      if (!target) return;
                                      const item = j.rows.find(
                                        (x) => x.row === target.row,
                                      )!;
                                      line
                                        .split("\t")
                                        .slice(0, keys.length - column)
                                        .forEach((v, c) =>
                                          Object.assign(item.data, {
                                            [keys[column + c]]: v,
                                          }),
                                        );
                                    });
                                }, "Local paste"),
                              );
                            }}
                          />
                        </td>
                      ))}
                      <td>
                        {r.status}
                        {r.issues.length > 0 && (
                          <details>
                            <summary>{r.issues.length} issues</summary>
                            {r.issues.map((i, n) => (
                              <p key={n}>
                                {i.path}: {i.message}
                              </p>
                            ))}
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filtered.length > start + rendered.length && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={8}
                        style={{
                          height:
                            (filtered.length - start - rendered.length) * 44,
                          padding: 0,
                        }}
                      />
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="panel bulk-section">
            <h3>Local autofill and fill-down</h3>
            <p>
              Select explicit rows before applying approved library phrases.
              Existing draft keywords are preserved.
            </p>
            <ResearchKeywordPicker
              disabled={!scope.canWrite || !selected.length}
              onApply={(keywords) =>
                change((j) => {
                  for (const r of j.rows.filter((r) =>
                    selected.includes(r.row),
                  )) {
                    r.data.keywords = [
                      ...new Set([...r.data.keywords, ...keywords]),
                    ];
                    r.provenance["data.keywords"] =
                      "Seller applied approved research keywords";
                  }
                }, "Approved research keywords")
              }
            />
            <div className="bulk-controls">
              <label>
                Local field
                <select
                  value={field}
                  onChange={(e) => setField(e.target.value)}
                >
                  {[
                    "sku",
                    "name",
                    "productType",
                    "creationType",
                    "parentSku",
                  ].map((k) => (
                    <option key={k} value={"data." + k}>
                      {k}
                    </option>
                  ))}
                  {destinations.map((d) => (
                    <option key={d.path} value={"attributes:" + d.path}>
                      {d.path}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Local value
                <textarea
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
            </div>
            <div className="bulk-checks">
              <label>
                <input
                  type="checkbox"
                  checked={emptyOnly}
                  onChange={(e) => setEmptyOnly(e.target.checked)}
                />
                Fill empty only
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={overwrite}
                  onChange={(e) => setOverwrite(e.target.checked)}
                />
                Confirm local overwrite
              </label>
            </div>
            {[false, true].map((fill) => (
              <button
                key={String(fill)}
                disabled={
                  !scope.canWrite ||
                  (!emptyOnly && !overwrite) ||
                  (fill && !selected.length)
                }
                onClick={() =>
                  act(() =>
                    change(
                      (j) => {
                        for (const r of rowsFor(j)) {
                          const attribute = field.startsWith("attributes:"),
                            path = field.slice(11),
                            key = field.slice(5),
                            source = selected.length
                              ? j.rows.find((r) => r.row === selected[0])
                              : undefined,
                            old = attribute
                              ? getPath(r.data.attributes, path)
                              : r.data[key as keyof ListingData];
                          if (
                            emptyOnly &&
                            old !== undefined &&
                            old !== null &&
                            old !== ""
                          )
                            continue;
                          const next =
                            fill && source
                              ? attribute
                                ? getPath(source.data.attributes, path)
                                : source.data[key as keyof ListingData]
                              : attribute
                                ? JSON.parse(value)
                                : value;
                          if (attribute) {
                            if (!destinations.some((d) => d.path === path))
                              throw Error("Select an actual schema attribute");
                            setPath(r.data.attributes, path, next);
                          } else Object.assign(r.data, { [key]: next });
                          r.data = listingDataSchema.parse(r.data);
                          r.provenance[field] =
                            "Explicit local seller autofill";
                        }
                      },
                      fill ? "Local fill down" : "Local autofill",
                    ),
                  )
                }
              >
                {fill ? "Fill down locally" : "Apply local value"}
              </button>
            ))}
            <h3>Local variation draft</h3>
            <div className="bulk-controls">
              <label>
                Local parent SKU
                <input
                  value={parent}
                  onChange={(e) => setParent(e.target.value)}
                />
              </label>
              <label>
                Local theme
                <input
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                />
              </label>
              <label>
                Local dimension paths
                <input
                  value={dimension}
                  onChange={(e) => setDimension(e.target.value)}
                />
              </label>
            </div>
            <button
              disabled={!scope.canWrite || selected.length < 2 || !overwrite}
              onClick={() =>
                act(() =>
                  change((j) => {
                    const family = rowsFor(j);
                    if (
                      family.filter((r) => r.data.sku === parent).length !== 1
                    )
                      throw Error("Select exactly one parent SKU");
                    for (const r of family) {
                      const isParent = r.data.sku === parent;
                      r.data.creationType = isParent ? "parent" : "child";
                      r.data.parentSku = isParent ? "" : parent;
                      setPath(
                        r.data.attributes,
                        "/parentage_level/0/value",
                        r.data.creationType,
                      );
                      setPath(
                        r.data.attributes,
                        "/variation_theme/0/name",
                        theme,
                      );
                      if (!isParent) {
                        setPath(
                          r.data.attributes,
                          "/child_parent_sku_relationship/0/parent_sku",
                          parent,
                        );
                        setPath(
                          r.data.attributes,
                          "/child_parent_sku_relationship/0/child_relationship_type",
                          "variation",
                        );
                      }
                      r.variationDimensions = dimension
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                    }
                  }, "Local variation draft"),
                )
              }
            >
              Build local family draft
            </button>
            <button
              onClick={() =>
                act(() => {
                  const j = structuredClone(job);
                  validateBulk(j, definitions);
                  setJob(j);
                  setNotice(
                    "Preliminary validation complete. Protected listings and authorization require final server validation.",
                  );
                })
              }
            >
              Preliminary local validation
            </button>
            <button
              onClick={() =>
                exportFile(
                  "local-errors.csv",
                  csvExport([
                    ["Row", "SKU", "Field", "Reason"],
                    ...job.rows.flatMap((r) =>
                      r.issues.map((i) => [
                        r.row,
                        r.data.sku,
                        i.path,
                        i.message,
                      ]),
                    ),
                  ]),
                  "text/csv",
                )
              }
            >
              Export local errors
            </button>
          </div>
        </>
      )}
    </section>
  );
}
