import { FileDrop } from "../ui/FileDrop";
import {
  useEffect,
  useState,
  useCallback,
  useRef,
  type FormEvent,
} from "react";
import { request, config } from "../api";
import { useWorkspace } from "../context";
import type {
  BulkRow,
  BulkSummary,
  BulkMapping,
  BulkTemplate,
} from "../domain/bulk-types";
import type { ProductDefinition, ListingData } from "../domain/listing-types";
import "./listings.css";
import "./bulk-listings.css";
import { ResearchKeywordPicker } from "../components/ResearchKeywordPicker";
type Definition = ProductDefinition & {
  destinations: {
    path: string;
    title: string;
    required: boolean;
    type: string;
  }[];
};
type Detail = {
  job: BulkSummary;
  rows: BulkRow[];
  filteredTotal: number;
  history: string[];
  canRedo: boolean;
  report: Record<string, unknown> | null;
};
const root = "/api/bulk-listings";
const columns = [
  "sku",
  "name",
  "productType",
  "creationType",
  "parentSku",
  "asin",
] as const;
const labels = {
  sku: "SKU",
  name: "Product name",
  productType: "Product type",
  creationType: "Role",
  parentSku: "Parent SKU",
  asin: "ASIN",
};
async function download(path: string) {
  const selected = sessionStorage.getItem("ledgerboard_workspace");
  const r = await fetch(path, {
    credentials: "same-origin",
    headers: selected ? { "X-Tenant-ID": selected } : {},
  });
  if (!r.ok) {
    const d = await r.json();
    throw Error(d.error ?? "Export unavailable");
  }
  const blob = await r.blob(),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = path.includes("original")
    ? "original-import"
    : `bulk-${new URL(path, location.origin).searchParams.get("kind")}.${blob.type.includes("json") ? "json" : "csv"}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function BulkListings() {
  const { workspace } = useWorkspace();
  return (
    <BulkWorkspace
      readOnly={config.mode === "live" && workspace.mode === "fixture"}
    />
  );
}

export function BulkOperations({ viewer }: { viewer: boolean }) {
  return (
    <div className="sp-embedded-app sp-bulk-operations">
      <BulkWorkspace readOnly={false} modern viewer={viewer} />
    </div>
  );
}

function BulkWorkspace({
  readOnly,
  modern = false,
  viewer = false,
}: {
  readOnly: boolean;
  modern?: boolean;
  viewer?: boolean;
}) {
  const [presetAttributes, setPresetAttributes] = useState("{}"),
    [presetName, setPresetName] = useState(""),
    [sourceDraft, setSourceDraft] = useState("");
  const [jobs, setJobs] = useState<BulkSummary[]>([]),
    [total, setTotal] = useState(0),
    [jobsPage, setJobsPage] = useState(1),
    [detail, setDetail] = useState<Detail | null>(null),
    [id, setId] = useState(""),
    [page, setPage] = useState(1),
    [q, setQ] = useState(""),
    [filter, setFilter] = useState("all"),
    [sort, setSort] = useState("row");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [market, setMarket] = useState<"IN" | "US">("IN"),
    [definitions, setDefinitions] = useState<Definition[]>([]),
    [definition, setDefinition] = useState(""),
    [mapping, setMapping] = useState<BulkMapping[]>([]),
    [templates, setTemplates] = useState<BulkTemplate[]>([]),
    [templateName, setTemplateName] = useState("");
  const [selected, setSelected] = useState<number[]>([]),
    [pending, setPending] = useState<Record<number, ListingData>>({}),
    [visible, setVisible] = useState<string[]>([...columns]),
    [tab, setTab] = useState("Rows"),
    [field, setField] = useState("data.productType"),
    [value, setValue] = useState(""),
    [emptyOnly, setEmptyOnly] = useState(true),
    [overwrite, setOverwrite] = useState(false),
    [find, setFind] = useState(""),
    [replace, setReplace] = useState(""),
    [familyParent, setFamilyParent] = useState(""),
    [theme, setTheme] = useState(""),
    [dimensions, setDimensions] = useState(""),
    [confirm, setConfirm] = useState(""),
    [canPublish, setCanPublish] = useState(false),
    [expanded, setExpanded] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null),
    dirty = Object.keys(pending).length > 0;
  const [importFile, setImportFile] = useState<File>();
  const validFile = Boolean(
    importFile &&
    /\.(xlsx|csv|json)$/i.test(importFile.name) &&
    importFile.size <= 8 * 1024 * 1024 &&
    importFile.size > 0,
  );
  const loadSequence = useRef(0);
  const [readAttempt, setReadAttempt] = useState(0);
  const [readResult, setReadResult] = useState<{
    key: string;
    failed: boolean;
    missing?: boolean;
  }>();
  const readKey = JSON.stringify([
    id,
    page,
    q,
    filter,
    sort,
    jobsPage,
    readAttempt,
  ]);
  const readPending = readResult?.key !== readKey;
  const readFailed = !readPending && readResult?.failed;
  const jobMissing = Boolean(id && readResult?.missing);
  const load = useCallback(async () => {
    if (readOnly) return;
    const sequence = ++loadSequence.current;
    if (id) {
      const d = await request<Detail>(
        `${root}/${id}?${new URLSearchParams({ page: String(page), q, filter, sort })}`,
      );
      if (sequence !== loadSequence.current) return;
      setDetail(d);
      setMapping(d.job.mapping);
    } else {
      const r = await request<{ items: BulkSummary[]; total: number }>(
        `${root}?page=${jobsPage}`,
      );
      if (sequence !== loadSequence.current) return;
      setJobs(r.items);
      setTotal(r.total);
    }
  }, [id, page, q, filter, sort, jobsPage, readOnly]);
  useEffect(() => {
    let active = true;
    if (!readOnly)
      void load()
        .then(() => {
          if (active) setReadResult({ key: readKey, failed: false });
        })
        .catch((error: unknown) => {
          if (active)
            setReadResult({
              key: readKey,
              failed: true,
              missing: Boolean(
                error instanceof Error &&
                "status" in error &&
                error.status === 404,
              ),
            });
        });
    return () => {
      active = false;
    };
  }, [load, readKey, readOnly]);
  useEffect(() => {
    if (readOnly) return;
    let active = true;
    Promise.all([
      request<Definition[]>(root + "/definitions"),
      request<BulkTemplate[]>(root + "/templates"),
      request<{ publishingEnabled: boolean }>("/api/listings/config"),
    ])
      .then(([d, t, c]) => {
        if (active) {
          setDefinitions(d);
          setTemplates(t);
          setCanPublish(c.publishingEnabled);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [readOnly]);
  useEffect(() => {
    if (
      !detail ||
      !["queued", "processing"].includes(detail.job.status) ||
      dirty
    )
      return;
    const timer = setInterval(() => {
      load().catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, [detail, dirty, load]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  async function action(fn: () => Promise<unknown>, message = "Changes saved") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await load();
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const post = (path: string, body: Record<string, unknown> = {}) =>
    request<BulkSummary>(
      `${root}/${id}/${path}`,
      { revision: detail!.job.revision, ...body },
      "POST",
    );
  async function upload(e: FormEvent) {
    e.preventDefault();
    const file = modern ? importFile : input.current?.files?.[0];
    if (!file || viewer || (modern && !validFile)) return;
    await action(async () => {
      const tenant = sessionStorage.getItem("ledgerboard_workspace");
      const r = await fetch(
        `${root}/import?${new URLSearchParams({ filename: file.name, marketplace: market })}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/octet-stream",
            ...(tenant ? { "X-Tenant-ID": tenant } : {}),
          },
          body: file,
        },
      );
      const d = await r.json();
      if (!r.ok) throw Error(d.error ?? "Import failed");
      setId(d.id);
      setPage(1);
      setSelected([]);
    }, "Import saved. Confirm the column mapping before validating.");
  }
  const def = definitions.find((d) => d.id === definition),
    job = detail?.job,
    locked =
      !!job &&
      ([
        "queued",
        "processing",
        "cancelled",
        "requires_reconciliation",
      ].includes(job.status) ||
        !!job.requestId ||
        !!job.feedId);
  const exportButton = (kind: string, label: string) => (
    <button
      type="button"
      disabled={busy || dirty}
      onClick={() =>
        action(
          () => download(`${root}/${id}/export?kind=${kind}`),
          "Export downloaded",
        )
      }
    >
      {label}
    </button>
  );
  function gridChange(row: BulkRow, key: string, v: string) {
    setPending((p) => ({
      ...p,
      [row.row]: { ...(p[row.row] ?? row.data), [key]: v },
    }));
  }
  if (readOnly)
    return (
      <section className="listing-shell panel bulk-shell">
        <h2>Bulk Listing Builder</h2>
        <p>
          The public demo is read-only. Open your own workspace to import and
          save listing jobs.
        </p>
      </section>
    );
  if (detail?.job.mass) {
    const intake = detail.job.mass;
    return (
      <section
        className="listing-shell panel bulk-shell"
        aria-label="Saved Mass Submit intake"
      >
        <h2>Mass Submit intake</h2>
        <p>These are SellerPiece drafts. No Amazon publication is implied.</p>
        <p>
          {Object.keys(intake.accepted).length} drafts accepted ·{" "}
          {intake.cursor} of {intake.total} products processed ·{" "}
          {detail.job.status}
        </p>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <button
          disabled={busy}
          onClick={() => {
            setId("");
            setDetail(null);
          }}
        >
          All bulk jobs
        </button>
        <a href="#Listing Manager">Open saved listing drafts</a>
        <a href="#Local Bulk Builder">Open retained local drafts</a>
        <button
          disabled={
            busy ||
            !intake.sealed ||
            intake.cursor >= intake.total ||
            detail.job.status === "cancelled"
          }
          onClick={() =>
            void action(async () => {
              let response = await request<
                import("../domain/bulk-types").BulkJob
              >(`${root}/mass/${id}/process`, {}, "POST");
              while (response.mass!.cursor < response.rows.length)
                response = await request(
                  `${root}/mass/${id}/process`,
                  {},
                  "POST",
                );
            }, "Saved intake processing acknowledged")
          }
        >
          Resume saved intake processing
        </button>
        <button
          disabled={busy || detail.job.status === "cancelled"}
          onClick={() => {
            if (
              window.confirm(
                "Abandon remaining intake work? Accepted drafts will remain.",
              )
            )
              void action(
                () =>
                  request(
                    `${root}/mass/${id}/abandon`,
                    { confirm: "ABANDON INTAKE" },
                    "POST",
                  ),
                "Intake abandoned; accepted drafts retained",
              );
          }}
        >
          Abandon saved intake
        </button>
        <ul>
          {detail.rows.map((row) => (
            <li key={row.row}>
              {row.data.name} · {row.data.sku} ·{" "}
              {intake.accepted[String(row.row)]
                ? "Draft saved"
                : row.issues.map((i) => i.message).join("; ") ||
                  "Awaiting processing"}
            </li>
          ))}
        </ul>
        <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
          Previous intake products
        </button>
        <button
          disabled={page * 50 >= detail.filteredTotal}
          onClick={() => setPage((p) => p + 1)}
        >
          Next intake products
        </button>
      </section>
    );
  }
  return (
    <section
      className="listing-shell bulk-shell"
      aria-label="Bulk listing workspace"
    >
      <div className="listing-intro">
        <div>
          <span className="listing-eyebrow">LISTINGS / BULK WORKSPACE</span>
          {(!modern || id) && (
            <h2>{id ? "Bulk Listing Builder" : "Bulk Jobs"}</h2>
          )}
          <p>
            Import product facts, confirm mappings and review every row. Drafts
            persist as you work.
          </p>
        </div>
        <span className="listing-safety">
          Live writes {canPublish ? "require confirmation" : "disabled"}
        </span>
        {modern && !id && (
          <button
            type="button"
            className="button primary"
            disabled={viewer}
            onClick={() => input.current?.click()}
          >
            New import
          </button>
        )}
      </div>
      {error && (
        <div className="bulk-message bulk-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="bulk-message" role="status">
          {notice}
        </div>
      )}
      {readFailed && (
        <div
          className="bulk-message bulk-error sp-editor-feedback"
          role="alert"
        >
          <p>
            {jobMissing
              ? "This job is no longer available in the selected workspace."
              : id
                ? "SellerPiece could not load this bulk job."
                : "SellerPiece could not load your bulk jobs."}
          </p>
          {!jobMissing && (
            <button
              type="button"
              onClick={() => setReadAttempt((attempt) => attempt + 1)}
            >
              {id ? "Retry loading this job" : "Retry loading bulk jobs"}
            </button>
          )}
          {id && (
            <button
              type="button"
              onClick={() => {
                setId("");
                setDetail(null);
                setQ("");
                setFilter("all");
              }}
            >
              Back to job history
            </button>
          )}
        </div>
      )}
      {!id ? (
        <>
          {modern && !readPending && !readFailed && (
            <dl
              className="sp-analysis-metrics"
              aria-label="Job counts on this page"
            >
              {[
                ["Active", "queued", "processing"],
                ["Completed", "completed"],
                ["Pending review", "draft", "waiting_authorization"],
                [
                  "Needs attention",
                  "failed",
                  "cancelled",
                  "partially_completed",
                  "requires_reconciliation",
                ],
              ].map(([label, ...states]) => (
                <div className="sp-panel" key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {jobs.filter((job) => states.includes(job.status)).length}
                  </dd>
                  <dd className="sp-metric-note">Jobs on this page</dd>
                </div>
              ))}
            </dl>
          )}
          <div className={modern ? "sp-bulk-import-grid" : undefined}>
            <form className="panel bulk-import" onSubmit={upload}>
              <h3>Import a spreadsheet</h3>
              <p>
                XLSX, CSV or SellerPiece JSON · up to 5,000 rows · 8 MiB
                maximum. Upload a single header row and one worksheet. Files
                remain private to your workspace.
              </p>
              <div className="bulk-controls">
                <label>
                  Marketplace
                  <select
                    value={market}
                    onChange={(e) => setMarket(e.target.value as "IN" | "US")}
                  >
                    <option value="IN">Amazon India</option>
                    <option value="US">Amazon US</option>
                  </select>
                </label>
                {modern ? (
                  <FileDrop
                    input={input}
                    label="Listing file"
                    file={importFile}
                    onFile={setImportFile}
                    disabled={viewer || busy}
                  >
                    {importFile && (
                      <p role="status">
                        {validFile
                          ? `${Math.ceil(importFile.size / 1024)} KiB ready to import`
                          : "Choose a non-empty XLSX, CSV or JSON file up to 8 MiB."}
                      </p>
                    )}
                  </FileDrop>
                ) : (
                  <label>
                    Listing file
                    <input
                      ref={input}
                      type="file"
                      accept=".xlsx,.csv,.json"
                      required
                    />
                  </label>
                )}
                <button
                  className="primary"
                  disabled={busy || viewer || (modern && !validFile)}
                >
                  Import file
                </button>
              </div>
            </form>
            {modern && (
              <aside className="sp-panel sp-analysis-support">
                <h2>Import workflow</h2>
                <ol className="sp-bulk-steps">
                  <li aria-current="step">
                    Upload
                    <small>
                      {validFile
                        ? "File selected and ready"
                        : "Choose a spreadsheet"}
                    </small>
                  </li>
                  <li>
                    Validate<small>Check file limits and row structure</small>
                  </li>
                  <li>
                    Map<small>Match columns to listing fields</small>
                  </li>
                  <li>
                    Review
                    <small>
                      Resolve validation and protected listing issues
                    </small>
                  </li>
                  <li>
                    Submit
                    <small>
                      Requires eligible publishing and explicit confirmation
                    </small>
                  </li>
                </ol>
              </aside>
            )}
          </div>
          <div className="panel bulk-table-wrap">
            <table>
              <caption>Persistent bulk listing jobs</caption>
              <thead>
                <tr>
                  <th>Import</th>
                  <th>Market</th>
                  <th>Rows</th>
                  <th>Valid / invalid</th>
                  <th>Submitted</th>
                  <th>Processed / failed</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Open</th>
                </tr>
              </thead>
              <tbody>
                {!readPending &&
                  !readFailed &&
                  jobs.map((j) => (
                    <tr key={j.id}>
                      <td>{j.filename}</td>
                      <td>{j.marketplace}</td>
                      <td>{j.total}</td>
                      <td>
                        {j.valid} / {j.invalid}
                      </td>
                      <td>{j.submitted}</td>
                      <td>
                        {modern && j.total > 0 && (
                          <progress
                            aria-label="Processed rows"
                            max={j.total}
                            value={Math.min(j.total, j.successful + j.failed)}
                          />
                        )}
                        {j.successful} / {j.failed}
                      </td>
                      <td>
                        <span
                          className={
                            modern
                              ? `sp-job-status sp-job-${j.status}`
                              : undefined
                          }
                        >
                          {j.status.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>{new Date(j.updatedAt).toLocaleString()}</td>
                      <td>
                        <button
                          onClick={() => {
                            setId(j.id);
                            setPage(1);
                            setSelected([]);
                          }}
                        >
                          Open job
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {readPending && (
              <p className="sp-editor-feedback" role="status">
                Loading bulk jobs…
              </p>
            )}
            {!readPending && !readFailed && !jobs.length && (
              <p>No imports yet. Start with your own product facts.</p>
            )}
          </div>
          <div className="listing-pagination">
            <button
              disabled={jobsPage === 1}
              onClick={() => setJobsPage((p) => p - 1)}
            >
              Previous jobs
            </button>
            <span>
              {total} jobs · page {jobsPage}
            </span>
            <button
              disabled={jobsPage * 25 >= total}
              onClick={() => setJobsPage((p) => p + 1)}
            >
              Next jobs
            </button>
          </div>
        </>
      ) : !detail ? (
        readPending && (
          <p className="sp-editor-feedback" role="status">
            Loading bulk job…
          </p>
        )
      ) : viewer ? (
        <section
          className="sp-panel sp-analysis-support"
          aria-label="Bulk job details"
        >
          <h2>{detail.job.filename}</h2>
          <p>
            {detail.job.marketplace} · {detail.job.total} rows ·{" "}
            {detail.job.status.replaceAll("_", " ")}
          </p>
          <p>
            {detail.job.valid} valid · {detail.job.invalid} invalid ·{" "}
            {detail.job.successful} processed · {detail.job.failed} failed
          </p>
          <button
            type="button"
            onClick={() => {
              setId("");
              setDetail(null);
            }}
          >
            Back to job history
          </button>
        </section>
      ) : (
        <>
          <div className="listing-actions sp-bulk-job-header">
            <button
              disabled={dirty || busy}
              onClick={() => {
                setId("");
                setDetail(null);
                setQ("");
                setFilter("all");
              }}
            >
              All jobs
            </button>
            <strong>{job!.filename}</strong>
            <span>
              Revision {job!.revision} · {job!.status.replaceAll("_", " ")} ·{" "}
              {job!.total} rows
            </span>
            <button
              disabled={busy || dirty}
              onClick={() => action(load, "Refreshed")}
            >
              Refresh
            </button>
          </div>
          <section
            className="sp-bulk-job-status"
            aria-label="Bulk job progress"
          >
            <dl>
              <div>
                <dt>Valid rows</dt>
                <dd>{job!.valid}</dd>
              </div>
              <div>
                <dt>Invalid rows</dt>
                <dd>{job!.invalid}</dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>{job!.submitted}</dd>
              </div>
              <div>
                <dt>Accepted by Amazon report</dt>
                <dd>{job!.successful}</dd>
              </div>
              <div>
                <dt>Failed</dt>
                <dd>{job!.failed}</dd>
              </div>
            </dl>
            {job!.submitted > 0 && (
              <progress
                aria-label="Submitted rows with a processing result"
                value={job!.successful + job!.failed}
                max={job!.submitted}
              />
            )}
            <p>Listing availability requires a separate observation.</p>
            {job!.status === "requires_reconciliation" && (
              <p>
                Open Jobs to inspect the processing report and available
                recovery actions.
              </p>
            )}
            {job!.error && <p role="alert">{job!.error}</p>}
          </section>
          <nav className="bulk-tabs" aria-label="Bulk workflow">
            {[
              "Mapping",
              "Rows",
              "Autofill",
              "Variations",
              "Review",
              "Jobs",
            ].map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                disabled={dirty}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </nav>
          {tab === "Mapping" && (
            <div className="panel bulk-section">
              <h3>Confirm column mapping</h3>
              <p>
                Suggestions are unconfirmed. Attribute destinations come from a
                retrieved Amazon definition. Complex and repeatable values
                accept JSON; scalar paths address a specific array position.
              </p>
              <label>
                Product-type definition
                <select
                  value={definition}
                  onChange={(e) => setDefinition(e.target.value)}
                >
                  <option value="">
                    Metadata only · no Amazon schema available
                  </option>
                  {definitions
                    .filter((d) => d.marketplace === job!.marketplace)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.productType} · {d.sellerId} ·{" "}
                        {new Date(d.fetchedAt).toLocaleString()}
                      </option>
                    ))}
                </select>
              </label>
              {!definitions.length && (
                <p>
                  Retrieve a seller-authorized product-type definition in Create
                  Listing first. Unknown requirements stay unresolved.
                </p>
              )}
              <div className="bulk-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Column</th>
                      <th>Preview</th>
                      <th>Destination</th>
                      <th>Input</th>
                      <th>Confirmed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mapping.map((m, i) => (
                      <tr key={m.column}>
                        <td>{m.column}</td>
                        <td className="bulk-source">
                          {detail.rows[0]?.source[m.column] ?? ""}
                        </td>
                        <td>
                          <select
                            aria-label={`Destination for ${m.column}`}
                            value={m.destination}
                            disabled={locked}
                            onChange={(e) =>
                              setMapping((v) =>
                                v.map((r, n) =>
                                  n === i
                                    ? {
                                        ...r,
                                        destination: e.target.value,
                                        confirmed: false,
                                      }
                                    : r,
                                ),
                              )
                            }
                          >
                            <option value="">Unmapped</option>
                            {columns.map((c) => (
                              <option key={c} value={"data." + c}>
                                {labels[c]}
                              </option>
                            ))}
                            {def?.destinations.map((d) => (
                              <option
                                key={d.path}
                                value={"attributes:" + d.path}
                              >
                                {d.required ? "* " : ""}
                                {d.path} · {d.type}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            aria-label={`Input format for ${m.column}`}
                            disabled={locked}
                            value={m.mode}
                            onChange={(e) =>
                              setMapping((v) =>
                                v.map((r, n) =>
                                  n === i
                                    ? {
                                        ...r,
                                        mode: e.target.value as "text" | "json",
                                      }
                                    : r,
                                ),
                              )
                            }
                          >
                            <option value="text">Scalar text</option>
                            <option value="json">JSON</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Confirm ${m.column} mapping`}
                            checked={m.confirmed}
                            disabled={locked || !m.destination}
                            onChange={(e) =>
                              setMapping((v) =>
                                v.map((r, n) =>
                                  n === i
                                    ? { ...r, confirmed: e.target.checked }
                                    : r,
                                ),
                              )
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                {mapping.filter((m) => !m.destination || !m.confirmed).length}{" "}
                columns remain unmapped or unconfirmed.
              </p>
              <div className="listing-actions">
                <button
                  className="primary"
                  disabled={busy || locked}
                  onClick={() =>
                    action(() =>
                      post("mapping", {
                        mapping,
                        definitionId: definition || null,
                        rows: selected,
                      }),
                    )
                  }
                >
                  Apply confirmed mapping
                </button>
                <label>
                  Template name
                  <input
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                  />
                </label>
                <button
                  disabled={!templateName || busy || locked}
                  onClick={() =>
                    action(async () => {
                      await request(
                        root + "/templates",
                        {
                          name: templateName,
                          marketplace: job!.marketplace,
                          productType: def?.productType ?? "",
                          mapping,
                          attributes: {},
                        },
                        "POST",
                      );
                      setTemplates(await request(root + "/templates"));
                    })
                  }
                >
                  Save mapping template
                </button>
              </div>
              <label>
                Saved templates
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const t = templates.find((t) => t.id === e.target.value);
                    if (t) {
                      setMapping(
                        t.mapping
                          .filter((m) => job!.columns.includes(m.column))
                          .map((m) => ({ ...m, confirmed: false })),
                      );
                      setNotice(
                        "Template loaded. Review and confirm each destination.",
                      );
                    }
                  }}
                >
                  <option value="">Choose a workspace template</option>
                  {templates
                    .filter((t) => t.marketplace === job!.marketplace)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          )}
          {tab === "Rows" && (
            <div className="panel">
              <div className="listing-toolbar">
                <label>
                  Search rows
                  <input
                    value={q}
                    disabled={dirty}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <label>
                  Filter
                  <select
                    value={filter}
                    disabled={dirty}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="all">All rows</option>
                    <option value="invalid">Invalid</option>
                    <option value="valid">Valid</option>
                    <option value="family">Variation families</option>
                  </select>
                </label>
                <label>
                  Sort
                  <select
                    value={sort}
                    disabled={dirty}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="row">Original row</option>
                    <option value="sku">SKU</option>
                  </select>
                </label>
              </div>
              <details className="bulk-column-options">
                <summary>Visible columns</summary>
                {columns.map((c) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      checked={visible.includes(c)}
                      onChange={(e) =>
                        setVisible((v) =>
                          e.target.checked
                            ? [...v, c]
                            : v.filter((k) => k !== c),
                        )
                      }
                    />
                    {labels[c]}
                  </label>
                ))}
              </details>
              <div className="bulk-table-wrap bulk-grid-wrap">
                <table className="bulk-grid">
                  <caption>
                    50 rows per page · {selected.length} selected. Paste
                    tab-separated values into a cell. Save edits before changing
                    pages.
                  </caption>
                  <thead>
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          aria-label="Select page"
                          checked={
                            detail.rows.length > 0 &&
                            detail.rows.every((r) => selected.includes(r.row))
                          }
                          onChange={(e) =>
                            setSelected((s) =>
                              e.target.checked
                                ? [
                                    ...new Set([
                                      ...s,
                                      ...detail.rows.map((r) => r.row),
                                    ]),
                                  ]
                                : s.filter(
                                    (n) =>
                                      !detail.rows.some((r) => r.row === n),
                                  ),
                            )
                          }
                        />
                      </th>
                      <th>Row</th>
                      {columns
                        .filter((c) => visible.includes(c))
                        .map((c) => (
                          <th key={c}>{labels[c]}</th>
                        ))}
                      <th>Validation</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.rows.map((r, rowIndex) => (
                      <tr key={r.row}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select row ${r.row}`}
                            checked={selected.includes(r.row)}
                            onChange={(e) =>
                              setSelected((s) =>
                                e.target.checked
                                  ? [...s, r.row]
                                  : s.filter((n) => n !== r.row),
                              )
                            }
                          />
                        </td>
                        <td>{r.row}</td>
                        {columns
                          .filter((c) => visible.includes(c))
                          .map((c) => (
                            <td key={c}>
                              {c === "creationType" ? (
                                <select
                                  aria-label={`${labels[c]} row ${r.row}`}
                                  disabled={locked || busy}
                                  value={(pending[r.row] ?? r.data)[c]}
                                  onChange={(e) =>
                                    gridChange(r, c, e.target.value)
                                  }
                                >
                                  {[
                                    "new",
                                    "offer",
                                    "parent",
                                    "child",
                                    "import",
                                  ].map((v) => (
                                    <option key={v}>{v}</option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  aria-label={`${labels[c]} row ${r.row}`}
                                  disabled={locked || busy}
                                  value={String((pending[r.row] ?? r.data)[c])}
                                  onChange={(e) =>
                                    gridChange(r, c, e.target.value)
                                  }
                                  onPaste={(e) => {
                                    const text =
                                      e.clipboardData.getData("text");
                                    if (!/[\t\n]/.test(text)) return;
                                    e.preventDefault();
                                    const start = columns.indexOf(c);
                                    text
                                      .trimEnd()
                                      .split(/\r?\n/)
                                      .slice(0, 50 - rowIndex)
                                      .forEach((line, n) => {
                                        const row = detail.rows[rowIndex + n];
                                        line
                                          .split("\t")
                                          .slice(0, columns.length - start)
                                          .forEach((v, k) =>
                                            gridChange(
                                              row,
                                              columns[start + k],
                                              v,
                                            ),
                                          );
                                      });
                                  }}
                                />
                              )}
                            </td>
                          ))}
                        <td>
                          <span
                            className={
                              "bulk-status " +
                              (r.issues.length ? "invalid" : "")
                            }
                          >
                            {r.status}
                          </span>
                          {r.issues.length > 0 && (
                            <span> · {r.issues.length} issues</span>
                          )}
                        </td>
                        <td>
                          <button
                            onClick={() =>
                              setExpanded(expanded === r.row ? null : r.row)
                            }
                          >
                            Row {r.row} details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="listing-actions">
                <button
                  className="primary"
                  disabled={!dirty || busy || locked}
                  onClick={() =>
                    action(async () => {
                      await post("paste", {
                        changes: Object.entries(pending).map(([row, data]) => ({
                          row: Number(row),
                          data,
                        })),
                      });
                      setPending({});
                    })
                  }
                >
                  Save grid edits
                </button>
                <button
                  disabled={!dirty || busy}
                  onClick={() => setPending({})}
                >
                  Discard grid edits
                </button>
                <button
                  disabled={busy || dirty || locked || !detail.history.length}
                  onClick={() =>
                    action(() => post("history", { direction: "undo" }))
                  }
                >
                  Undo
                </button>
                <button
                  disabled={busy || dirty || locked || !detail.canRedo}
                  onClick={() =>
                    action(() => post("history", { direction: "redo" }))
                  }
                >
                  Redo
                </button>
                <button onClick={() => setSelected([])}>Clear selection</button>
                <span>
                  {dirty ? "Unsaved grid edits" : "Saved to workspace"}
                </span>
              </div>
              {expanded !== null &&
                detail.rows.find((r) => r.row === expanded) && (
                  <div className="bulk-section">
                    <h3>Row {expanded} details</h3>
                    {detail.rows
                      .find((r) => r.row === expanded)!
                      .issues.map((i, n) => (
                        <p key={n} className="bulk-error">
                          {i.path}: {i.message}
                        </p>
                      ))}
                    <pre>
                      {JSON.stringify(
                        {
                          attributes: detail.rows.find(
                            (r) => r.row === expanded,
                          )!.data.attributes,
                          provenance: detail.rows.find(
                            (r) => r.row === expanded,
                          )!.provenance,
                        },
                        null,
                        2,
                      )}
                    </pre>
                    <button
                      disabled={busy || dirty}
                      onClick={() =>
                        action(
                          () => post("to-draft", { row: expanded }),
                          "Created an independent Listing Manager draft",
                        )
                      }
                    >
                      Copy to Listing Manager
                    </button>
                  </div>
                )}
              <div className="listing-pagination">
                <button
                  disabled={page === 1 || dirty}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous rows
                </button>
                <span>
                  {detail.filteredTotal} matching rows · page {page}
                </span>
                <button
                  disabled={page * 50 >= detail.filteredTotal || dirty}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next rows
                </button>
              </div>
            </div>
          )}
          {tab === "Autofill" && (
            <div className="panel bulk-section">
              <h3>Apply seller-provided values</h3>
              <p>
                {selected.length
                  ? `${selected.length} selected rows`
                  : "All rows in this job"}
                . Choose “Variation families” in Rows to select a family. No
                product facts are inferred.
              </p>
              <div className="bulk-controls">
                <label>
                  Field
                  <select
                    value={field}
                    onChange={(e) => setField(e.target.value)}
                  >
                    {columns.map((c) => (
                      <option key={c} value={"data." + c}>
                        {labels[c]}
                      </option>
                    ))}
                    {(
                      def ??
                      definitions.find(
                        (d) => d.id === detail.rows[0]?.definitionId,
                      )
                    )?.destinations.map((d) => (
                      <option key={d.path} value={"attributes:" + d.path}>
                        {d.path}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Value{field.startsWith("attributes:") ? " (JSON)" : ""}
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
                  Fill empty values only
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={overwrite}
                    onChange={(e) => setOverwrite(e.target.checked)}
                  />
                  I confirm overwriting existing values
                </label>
              </div>
              <button
                disabled={busy || locked || (!emptyOnly && !overwrite)}
                onClick={() =>
                  action(() =>
                    post("edit", {
                      rows: selected,
                      path: field,
                      value: field.startsWith("attributes:")
                        ? JSON.parse(value)
                        : value,
                      emptyOnly,
                      confirmOverwrite: overwrite,
                    }),
                  )
                }
              >
                Apply value
              </button>
              <button
                disabled={!selected.length || busy || locked || !overwrite}
                onClick={() =>
                  action(() =>
                    post("edit", {
                      rows: selected,
                      path: field,
                      value: "",
                      sourceRow: selected[0],
                      emptyOnly: false,
                      confirmOverwrite: overwrite,
                    }),
                  )
                }
              >
                Fill down from first selected row
              </button>
              <div className="bulk-controls">
                <label>
                  Find text
                  <input
                    value={find}
                    onChange={(e) => setFind(e.target.value)}
                  />
                </label>
                <label>
                  Replace with
                  <input
                    value={replace}
                    onChange={(e) => setReplace(e.target.value)}
                  />
                </label>
                <button
                  disabled={!find || !overwrite || busy || locked}
                  onClick={() =>
                    action(() =>
                      post("edit", {
                        rows: selected,
                        path: field,
                        value: "",
                        emptyOnly: false,
                        confirmOverwrite: true,
                        replace: { find, with: replace },
                      }),
                    )
                  }
                >
                  Replace in selected scope
                </button>
              </div>
              <p>Changes include provenance and can be undone from Rows.</p>
              <h3>Attribute presets and existing drafts</h3>
              <p>
                Use seller-approved attributes or copy a draft you own. Every
                destination must exist in each selected row’s schema. Review
                compliance facts yourself.
              </p>
              <label>
                Preset attributes JSON
                <textarea
                  value={presetAttributes}
                  onChange={(e) => setPresetAttributes(e.target.value)}
                  rows={5}
                />
              </label>
              <div className="bulk-controls">
                <label>
                  Preset name
                  <input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                  />
                </label>
                <button
                  disabled={!presetName || busy || locked}
                  onClick={() =>
                    action(async () => {
                      await request(
                        root + "/templates",
                        {
                          name: presetName,
                          marketplace: job!.marketplace,
                          productType:
                            def?.productType ??
                            detail.rows[0]?.data.productType ??
                            "",
                          mapping: [],
                          attributes: JSON.parse(presetAttributes),
                        },
                        "POST",
                      );
                      setTemplates(await request(root + "/templates"));
                    })
                  }
                >
                  Save attribute preset
                </button>
                <button
                  disabled={busy || locked || (!emptyOnly && !overwrite)}
                  onClick={() =>
                    action(() =>
                      post("autofill", {
                        rows: selected,
                        attributes: JSON.parse(presetAttributes),
                        emptyOnly,
                        confirmOverwrite: overwrite,
                      }),
                    )
                  }
                >
                  Apply preset attributes
                </button>
              </div>
              <label>
                Saved attribute presets
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const p = templates.find((t) => t.id === e.target.value);
                    if (p) {
                      setPresetAttributes(
                        JSON.stringify(p.attributes, null, 2),
                      );
                      setPresetName(p.name);
                    }
                  }}
                >
                  <option value="">Choose a reviewed preset</option>
                  {templates
                    .filter(
                      (t) =>
                        t.marketplace === job!.marketplace &&
                        Object.keys(t.attributes).length,
                    )
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
              <div className="bulk-controls">
                <label>
                  Source Listing Manager draft ID
                  <input
                    value={sourceDraft}
                    onChange={(e) => setSourceDraft(e.target.value)}
                  />
                </label>
                <button
                  disabled={
                    !sourceDraft || busy || locked || (!emptyOnly && !overwrite)
                  }
                  onClick={() =>
                    action(() =>
                      post("autofill", {
                        rows: selected,
                        sourceDraftId: sourceDraft,
                        emptyOnly,
                        confirmOverwrite: overwrite,
                      }),
                    )
                  }
                >
                  Copy source draft attributes
                </button>
              </div>
            </div>
          )}
          {tab === "Variations" && (
            <div className="panel bulk-section">
              <h3>Build a variation family</h3>
              <p>
                Select the parent and children in Rows. Set each child’s
                distinguishing attributes first. The actual schema must permit
                the family fields and theme.
              </p>
              <div className="bulk-controls">
                <label>
                  Parent SKU
                  <input
                    value={familyParent}
                    onChange={(e) => setFamilyParent(e.target.value)}
                  />
                </label>
                <label>
                  Variation theme
                  <input
                    value={theme}
                    onChange={(e) => setTheme(e.target.value)}
                    placeholder="Exact schema value"
                  />
                </label>
                <label>
                  Dimension paths
                  <input
                    value={dimensions}
                    onChange={(e) => setDimensions(e.target.value)}
                    placeholder="/size/0/value, /color/0/value"
                  />
                </label>
              </div>
              <button
                disabled={
                  selected.length < 2 ||
                  busy ||
                  locked ||
                  !familyParent ||
                  !theme ||
                  !dimensions
                }
                onClick={() =>
                  action(() =>
                    post("family", {
                      rows: selected,
                      parentSku: familyParent,
                      theme,
                      dimensions: dimensions
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                      confirm: true,
                    }),
                  )
                }
              >
                Create confirmed family
              </button>
              <h3>Family structure on this page</h3>
              {detail.rows
                .filter((r) =>
                  ["parent", "child"].includes(r.data.creationType),
                )
                .map((r) => (
                  <p key={r.row}>
                    {r.data.creationType === "child" ? "↳ " : ""}
                    {r.data.sku || "(missing SKU)"} · {r.data.creationType}
                    {r.data.parentSku ? " → " + r.data.parentSku : ""}
                  </p>
                ))}
              <p>
                To remove a child, change its role and parent reference in Rows
                and clear the relationship attributes through Autofill. Invalid
                families remain blocked.
              </p>
            </div>
          )}
          {tab === "Review" && (
            <div className="panel bulk-section">
              <h3>Validate, review and export</h3>
              <p>
                Validation checks current schemas, duplicates, family
                relationships and protected listings. Missing authorization
                never produces fabricated validation or publication results.
              </p>
              <div className="listing-actions">
                <button
                  className="primary"
                  disabled={busy || locked || dirty}
                  onClick={() =>
                    action(async () => {
                      const j = await post("validate");
                      await request(
                        `${root}/${id}/run`,
                        { revision: j.revision },
                        "POST",
                      );
                    }, "Validation finished. Review row-level results.")
                  }
                >
                  Validate all rows
                </button>
                {exportButton("errors", "Download error report")}
                {exportButton("csv", "Export worksheet")}
                {exportButton("validated", "Download valid rows")}
                {exportButton("json", "Export draft JSON")}
                {exportButton("feed", "Generate feed preview")}
              </div>
              <p>
                Feed export requires every row to pass current validation and a
                seller-bound product-type definition. Export does not send
                anything to Amazon.
              </p>
              <div className="listing-connection">
                <strong>Reviewed research keywords</strong>
                <span>
                  Generate and review keywords in Research, then apply approved
                  phrases to explicit selected draft rows. Choosing library
                  phrases does not make an AI request.
                </span>
              </div>
              <ResearchKeywordPicker
                disabled={busy || locked || dirty || !selected.length}
                onApply={async (_keywords, ids) => {
                  await action(async () => {
                    await post("research-keywords", {
                      rows: selected,
                      keywordIds: ids,
                      confirm: true,
                    });
                  }, "Approved research keywords applied to selected rows");
                }}
              />
              <div className="bulk-controls">
                <label>
                  Submission confirmation
                  <input
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="SUBMIT NEW SKUS"
                    disabled={!canPublish}
                  />
                </label>
                <button
                  disabled={
                    !canPublish ||
                    busy ||
                    locked ||
                    confirm !== "SUBMIT NEW SKUS"
                  }
                  onClick={() =>
                    action(() =>
                      post("submit", {
                        requestId: crypto.randomUUID(),
                        confirm,
                      }),
                    )
                  }
                >
                  Submit new SKUs
                </button>
              </div>
              <p>
                Existing-SKU changes require a separate authorized workflow.
                Autonomous publishing is disabled.
              </p>
            </div>
          )}
          {tab === "Jobs" && (
            <div className="panel bulk-section">
              <h3>Processing and recovery</h3>
              <button
                disabled={
                  busy ||
                  dirty ||
                  !["queued", "processing"].includes(job!.status)
                }
                onClick={() =>
                  action(() => post("run"), "Supported queued work checked")
                }
              >
                Run queued work
              </button>
              <p>
                Status: {job!.status.replaceAll("_", " ")} · Attempts:{" "}
                {job!.attempts} · Feed ID: {job!.feedId ?? "Not submitted"}
              </p>
              <div className="listing-actions">
                <button
                  disabled={
                    busy ||
                    dirty ||
                    !!job!.feedId ||
                    job!.status === "requires_reconciliation"
                  }
                  onClick={() => action(() => post("cancel"), "Job cancelled")}
                >
                  Cancel queued work
                </button>
                <button
                  disabled={
                    busy ||
                    dirty ||
                    job!.status === "processing" ||
                    (!job!.feedId &&
                      (detail.report?.stage === "submit_intent" ||
                        job!.status === "requires_reconciliation"))
                  }
                  onClick={() =>
                    action(
                      () => post("resume"),
                      "Recovery state updated. Review the current job status.",
                    )
                  }
                >
                  Resume / reconcile feed
                </button>
                <button
                  disabled={busy || !job!.feedId || !job!.failed}
                  onClick={() =>
                    action(async () => {
                      const next = await post("retry-failed");
                      setId(next.id);
                      setPage(1);
                      setSelected([]);
                    }, "Failed rows copied into a new reviewable job")
                  }
                >
                  Review failed rows in new job
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    action(
                      () => download(`${root}/${id}/original`),
                      "Original file downloaded",
                    )
                  }
                >
                  Download original import
                </button>
              </div>
              <pre>
                {JSON.stringify(
                  detail.report ?? {
                    message: "No Amazon processing report received",
                  },
                  null,
                  2,
                )}
              </pre>
              <p>
                Uncertain submission attempts are never automatically resent. A
                feed identifier permits read-only processing reconciliation.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
