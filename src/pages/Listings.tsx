import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Plus,
  ArrowLeft,
  Copy,
  Save,
  FileCheck,
  Download,
  ShieldCheck,
  Archive,
  RefreshCw,
} from "lucide-react";
import { request, config as appConfig } from "../api";
import { useWorkspace } from "../context";
import type { FrontendRecordMap } from "../domain/frontend-contract";
import { useRead, type Scope } from "../ui/frontend";
import type {
  ListingData,
  ListingDraft,
  ProductDefinition,
  ListingValidation,
  ListingSubmission,
} from "../domain/listing-types";
import "./listings.css";
import { ResearchKeywordPicker } from "../components/ResearchKeywordPicker";
import { ListingFields } from "../components/ListingFields";
import { SchemaListingForm } from "../components/SchemaListingForm";
import { ListingImageManager } from "../components/ListingImageManager";
import { DraftAssistance } from "../components/DraftAssistance";
import { putField } from "../domain/mass-editor";
type Settings = {
  canWrite: boolean;
  connection: { sellerId: string; marketplace: string } | null;
  authorizationVerified: boolean;
  publishingEnabled: boolean;
  autopilotEnabled: false;
};
type Revision = {
  revision: number;
  data: ListingData;
  createdAt: string;
  definitionId: string | null;
};
const empty = (): ListingData => ({
  name: "",
  sku: "",
  marketplace: "IN",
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
function textValue(attributes: Record<string, unknown>, name: string) {
  const v = attributes[name];
  return Array.isArray(v)
    ? String((v[0] as { value?: unknown } | undefined)?.value ?? "")
    : "";
}
function JsonField({
  name,
  value,
  onValue,
  description,
  requiredObject = false,
}: {
  name: string;
  value: unknown;
  onValue: (v: unknown) => void;
  description?: string;
  requiredObject?: boolean;
}) {
  const [text, setText] = useState(() =>
    value === undefined ? "" : JSON.stringify(value, null, 2),
  );
  return (
    <label>
      {name}
      <textarea
        rows={5}
        value={text}
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          try {
            if (requiredObject) {
              const value = JSON.parse(e.target.value);
              if (!value || typeof value !== "object" || Array.isArray(value))
                throw new Error("Object required");
            } else if (e.target.value.trim()) JSON.parse(e.target.value);
            e.currentTarget.setCustomValidity("");
          } catch {
            e.currentTarget.setCustomValidity(
              "Enter valid JSON before saving.",
            );
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.checkValidity()) return;
          try {
            onValue(
              e.target.value.trim() ? JSON.parse(e.target.value) : undefined,
            );
          } catch {
            /* Native validity preserves incomplete input. */
          }
        }}
      />
      <small>
        {description ??
          "Use the value structure required by this Amazon attribute."}
      </small>
    </label>
  );
}
type CatalogObservation = Pick<
  FrontendRecordMap["inventory"],
  "id" | "sku" | "asin" | "name" | "amazonObservedAt" | "amazonMissing"
>;

export function Listings({
  page,
  embedded = false,
}: {
  page: string;
  embedded?: boolean;
}) {
  const { workspace } = useWorkspace();
  return (
    <ListingWorkspace
      page={page}
      embedded={embedded}
      observations={workspace.products}
      readOnlyDemo={workspace.mode === "fixture" && appConfig.mode === "live"}
    />
  );
}

export function ScopedListings({
  page,
  scope,
}: {
  page: string;
  scope: Scope;
}) {
  const { read } = useRead<FrontendRecordMap["inventory"][]>(
    page === "Listing Manager" ? "/records/inventory?limit=12" : null,
    scope,
  );
  return (
    <div className="sp-embedded-app sp-bulk-operations">
      <ListingWorkspace
        page={page}
        embedded
        readOnlyDemo={false}
        observations={read.state === "ready" ? read.data : []}
      />
    </div>
  );
}

function ListingWorkspace({
  page,
  embedded,
  readOnlyDemo,
  observations,
}: {
  page: string;
  embedded: boolean;
  readOnlyDemo: boolean;
  observations: CatalogObservation[];
}) {
  const [settings, setSettings] = useState<Settings | null>(null),
    [items, setItems] = useState<ListingDraft[]>([]),
    [total, setTotal] = useState(0),
    [pageNumber, setPageNumber] = useState(1),
    [query, setQuery] = useState(""),
    [archived, setArchived] = useState(false),
    [refresh, setRefresh] = useState(0);
  const [draftRead, setDraftRead] = useState<{
    key: string;
    failed: boolean;
  }>();
  const draftKey = JSON.stringify([pageNumber, query, archived, refresh]);
  const draftReadPending = !readOnlyDemo && draftRead?.key !== draftKey;
  const draftReadFailed = !draftReadPending && draftRead?.failed;
  const [saved, setSaved] = useState<ListingDraft | null>(null),
    [data, setData] = useState<ListingData | null>(
      page === "Create Listing" ? empty : null,
    ),
    [definition, setDefinition] = useState<ProductDefinition | null>(null),
    [revisions, setRevisions] = useState<Revision[]>([]),
    [submissions, setSubmissions] = useState<ListingSubmission[]>([]),
    [tab, setTab] = useState("Details"),
    [validation, setValidation] = useState<ListingValidation | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [preview, setPreview] = useState<unknown>(null),
    [confirmSku, setConfirmSku] = useState(""),
    [image, setImage] = useState("");
  const form = useRef<HTMLFormElement>(null),
    publishKey = useRef(crypto.randomUUID());
  const pendingImages = useRef(new Map<string, Blob>());
  const readImage = useCallback(async (hash: string) => {
    const local = pendingImages.current.get(hash);
    if (local) return local;
    const tenant = sessionStorage.getItem("ledgerboard_workspace");
    const r = await fetch("/api/listings/media/" + hash, {
      credentials: "same-origin",
      headers: tenant ? { "X-Tenant-ID": tenant } : {},
    });
    if (!r.ok) throw Error("Saved image could not be read");
    return r.blob();
  }, []);
  const storeImage = useCallback(async (hash: string, blob: Blob) => {
    pendingImages.current.set(hash, blob);
  }, []);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (pendingImages.current.size) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, []);
  useEffect(() => {
    if (page === "Create Listing") {
      setSaved(null);
      setData(empty());
      setDefinition(null);
      setRevisions([]);
      setSubmissions([]);
      setValidation(null);
      setTab("Details");
      setError("");
    }
  }, [page]);
  useEffect(() => {
    if (readOnlyDemo) return;
    let current = true;
    const q = new URLSearchParams({
      page: String(pageNumber),
      limit: "25",
      q: query,
      archived: String(archived),
    });
    void Promise.all([
      request<Settings>("/api/listings/config"),
      request<{ items: ListingDraft[]; total: number }>("/api/listings/?" + q),
    ])
      .then(([c, list]) => {
        if (current) {
          setSettings(c);
          setItems(list.items);
          setTotal(list.total);
          setDraftRead({ key: draftKey, failed: false });
        }
      })
      .catch(() => {
        if (current) setDraftRead({ key: draftKey, failed: true });
      });
    return () => {
      current = false;
    };
  }, [readOnlyDemo, pageNumber, query, archived, draftKey]);
  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit<K extends keyof ListingData>(key: K, value: ListingData[K]) {
    setData((d) => (d ? { ...d, [key]: value } : d));
    setValidation(null);
    setPreview(null);
    if (["marketplace", "productType", "creationType"].includes(key))
      setDefinition(null);
  }
  function attribute(name: string, value: unknown) {
    setData((d) => {
      if (!d) return d;
      const attributes = { ...d.attributes };
      if (value === undefined) delete attributes[name];
      else attributes[name] = value;
      return { ...d, attributes };
    });
    setValidation(null);
    setPreview(null);
  }
  function copyText(name: string, value: string) {
    const values = Array.isArray(data?.attributes[name])
      ? (data!.attributes[name] as Record<string, unknown>[])
      : [];
    attribute(name, [{ ...values[0], value }, ...values.slice(1)]);
  }
  async function open(id: string) {
    const result = await request<{
      draft: ListingDraft;
      definition: ProductDefinition | null;
      revisions: Revision[];
      submissions: ListingSubmission[];
    }>("/api/listings/" + id);
    setSaved(result.draft);
    pendingImages.current.clear();
    setData(structuredClone(result.draft.data));
    setDefinition(result.definition);
    setRevisions(result.revisions);
    setSubmissions(result.submissions);
    setValidation(null);
    setPreview(null);
    setConfirmSku("");
    publishKey.current = crypto.randomUUID();
  }
  async function persist() {
    if (!data) throw new Error("Open a draft first.");
    if (!form.current?.reportValidity())
      throw new Error("Check the highlighted fields before saving.");
    const definitionId = definition?.id ?? null;
    if (
      saved &&
      JSON.stringify(saved.data) === JSON.stringify(data) &&
      (saved.definitionId ?? null) === definitionId
    )
      return saved;
    let d = await request<ListingDraft>(
      "/api/listings/" + (saved?.id ?? ""),
      {
        data: {
          ...data,
          ...(data.imageAssets
            ? {
                imageAssets: data.imageAssets.filter(
                  (hash) => !pendingImages.current.has(hash),
                ),
              }
            : {}),
        },
        revision: saved?.revision ?? 0,
        definitionId,
      },
      saved ? "PATCH" : "POST",
    );
    setSaved(d);
    if (data.imageAssets?.some((hash) => pendingImages.current.has(hash))) {
      for (const hash of data.imageAssets) {
        const blob = pendingImages.current.get(hash);
        if (!blob) continue;
        const tenant = sessionStorage.getItem("ledgerboard_workspace");
        const response = await fetch(
          `/api/listings/${d.id}/media/${hash}?revision=${d.revision}`,
          {
            method: "PUT",
            credentials: "same-origin",
            headers: {
              "Content-Type": "application/octet-stream",
              "X-Confirm-Image-Upload": "SAVE DRAFT IMAGE",
              ...(tenant ? { "X-Tenant-ID": tenant } : {}),
            },
            body: blob,
          },
        );
        if (!response.ok)
          throw Error(
            (await response.json()).error ??
              "Image upload failed. Your selected images remain available in this tab.",
          );
      }
      d = await request<ListingDraft>(
        "/api/listings/" + d.id,
        { data, revision: d.revision, definitionId },
        "PATCH",
      );
      setSaved(d);
      pendingImages.current.clear();
    }
    setRefresh((n) => n + 1);
    publishKey.current = crypto.randomUUID();
    return d;
  }
  async function save(event?: FormEvent) {
    event?.preventDefault();
    await act(async () => {
      const d = await persist();
      await open(d.id);
      setNotice("Draft saved to your workspace.");
      if (page === "Create Listing") window.location.hash = "Listing Manager";
    });
  }
  async function validate() {
    await act(async () => {
      const d = await persist();
      setValidation(
        await request<ListingValidation>(
          `/api/listings/${d.id}/validate`,
          { revision: d.revision },
          "POST",
        ),
      );
      setTab("Review");
    });
  }
  function exportDraft() {
    if (!data) return;
    if (!form.current?.reportValidity()) {
      setError("Correct the highlighted fields before exporting.");
      return;
    }
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              format: "SellerPiece listing draft v1",
              draft: saved ? { ...saved, data } : data,
              definition: definition
                ? {
                    id: definition.id,
                    version: definition.version,
                    fetchedAt: definition.fetchedAt,
                    checksum: definition.checksum,
                  }
                : null,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download =
      (data.sku || "listing-draft").replace(/[^a-z0-9_-]/gi, "_") + ".json";
    a.click();
    URL.revokeObjectURL(url);
  }
  const remoteReady = Boolean(
      settings?.connection && settings.authorizationVerified,
    ),
    canWrite = Boolean(settings?.canWrite && !readOnlyDemo),
    properties = definition?.schema.properties as
      Record<string, { title?: string; description?: string }> | undefined,
    required = Array.isArray(definition?.schema.required)
      ? (definition!.schema.required as string[])
      : [];
  if (readOnlyDemo)
    return (
      <section className="panel listing-shell">
        <h2>Listing workspace</h2>
        <p>
          The public demo is read-only. Sign in to your own workspace to create
          and save listing drafts.
        </p>
        <a className="button" href="/signup">
          Create your account
        </a>
      </section>
    );
  return (
    <section className="listing-shell" aria-label="Listing workspace">
      <div className="listing-intro">
        <div>
          {!embedded && <p className="listing-eyebrow">CATALOG WORKSPACE</p>}
          <h2>
            {data
              ? embedded
                ? data.name || "Untitled draft"
                : "Build with verified product facts"
              : embedded
                ? "Listing drafts"
                : "Your listings, from the first draft"}
          </h2>
          <p>
            Keep product facts, listing copy and Amazon feedback together. A
            saved draft never changes your live catalog.
          </p>
        </div>
        <span className="listing-safety">
          <ShieldCheck size={16} />
          Autopilot off
        </span>
      </div>
      {error && (
        <p className="listing-error" role="alert">
          {error}
        </p>
      )}
      {draftReadFailed && (
        <div className="listing-error sp-editor-feedback" role="alert">
          <p>
            SellerPiece could not load your listing drafts and connection
            settings.
          </p>
          <button type="button" onClick={() => setRefresh((n) => n + 1)}>
            Retry loading listings
          </button>
        </div>
      )}
      {notice && (
        <p className="listing-notice" role="status">
          {notice}
        </p>
      )}
      <div className="listing-connection">
        <strong>
          {remoteReady
            ? "Authorized Amazon connection"
            : "Amazon connection required"}
        </strong>
        <span>
          {remoteReady
            ? `${settings!.connection!.marketplace} · ${settings!.connection!.sellerId}`
            : "Current product requirements, Amazon preview and status checks need verified seller authorization."}
        </span>
        {!draftReadPending && !draftReadFailed && (
          <span>
            {canWrite
              ? "Draft editing is available in this workspace."
              : "Draft editing is unavailable for your workspace access."}
          </span>
        )}
        <span>
          Live publishing{" "}
          {settings?.publishingEnabled
            ? "enabled with manual confirmation"
            : "disabled"}
        </span>
      </div>
      {!data ? (
        <div className="panel">
          <div className="panel-heading">
            <h2>
              Listing Manager{" "}
              {!draftReadPending && !draftReadFailed && (
                <span className="listing-muted">{total} drafts</span>
              )}
            </h2>
            <button
              className="button primary"
              disabled={!canWrite || busy}
              onClick={() => {
                setSaved(null);
                setData(empty());
                setDefinition(null);
                setRevisions([]);
                setSubmissions([]);
                setValidation(null);
                setTab("Details");
              }}
            >
              <Plus size={14} />
              Create listing
            </button>
          </div>
          <div className="listing-toolbar">
            <button
              type="button"
              disabled={!canWrite || busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Remove up to 25 unreferenced images older than 48 hours? Images needed by saved revisions or active intakes are retained.",
                  )
                )
                  void act(async () => {
                    const r = await request<{ removed: number }>(
                      "/api/listings/media-cleanup",
                      {
                        confirm:
                          "REMOVE UNREFERENCED IMAGES OLDER THAN 48 HOURS",
                      },
                      "POST",
                    );
                    setNotice(r.removed + " unreferenced images removed.");
                  });
              }}
            >
              Clean up abandoned images
            </button>
            <label>
              Search drafts
              <input
                value={query}
                placeholder="Product name or SKU"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPageNumber(1);
                }}
              />
            </label>
            <label>
              Show
              <select
                value={String(archived)}
                onChange={(e) => {
                  setArchived(e.target.value === "true");
                  setPageNumber(1);
                }}
              >
                <option value="false">Active drafts</option>
                <option value="true">Archived drafts</option>
              </select>
            </label>
            <button
              className="button"
              disabled={busy}
              onClick={() => setRefresh((n) => n + 1)}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
          <div className="listing-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product / SKU</th>
                  <th>Marketplace</th>
                  <th>Product type</th>
                  <th>Revision</th>
                  <th>Updated</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {!draftReadPending &&
                  !draftReadFailed &&
                  items.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <strong>{d.data.name}</strong>
                        <small>{d.data.sku || "SKU not chosen"}</small>
                      </td>
                      <td>{d.data.marketplace}</td>
                      <td>{d.data.productType || "Not selected"}</td>
                      <td>{d.revision}</td>
                      <td>{new Date(d.updatedAt).toLocaleDateString()}</td>
                      <td>
                        <button
                          className="button small"
                          onClick={() => void act(() => open(d.id))}
                        >
                          Open draft
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {draftReadPending && (
            <p className="sp-editor-feedback" role="status">
              Loading listing drafts…
            </p>
          )}
          {!draftReadPending && !draftReadFailed && !items.length && (
            <div className="listing-empty">
              <FileCheck size={32} />
              <h3>
                {query ? "No matching drafts" : "Start with the facts you know"}
              </h3>
              <p>
                {query
                  ? "Try another product name or SKU."
                  : "Create a draft, choose Amazon India or the US, and save your product information. No Amazon statistics are invented."}
              </p>
            </div>
          )}
          <div className="listing-pagination">
            <span>
              {total} drafts · page {pageNumber}
            </span>
            <button
              className="button"
              disabled={pageNumber === 1}
              onClick={() => setPageNumber((n) => n - 1)}
            >
              Previous
            </button>
            <button
              className="button"
              disabled={pageNumber * 25 >= total}
              onClick={() => setPageNumber((n) => n + 1)}
            >
              Next
            </button>
          </div>
        </div>
      ) : (
        <form
          ref={form}
          onSubmit={save}
          className={embedded ? "sp-listing-workspace" : undefined}
        >
          <div
            className="listing-actions sp-draft-actions"
            role="group"
            aria-label="Draft actions"
          >
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => {
                if (
                  (saved
                    ? JSON.stringify(data) !== JSON.stringify(saved.data)
                    : JSON.stringify(data) !== JSON.stringify(empty())) &&
                  !window.confirm("Leave without saving the latest edits?")
                )
                  return;
                setData(null);
                setSaved(null);
                window.location.hash = "Listing Manager";
              }}
            >
              <ArrowLeft size={14} />
              All drafts
            </button>
            <span className="sp-draft-revision">
              {saved ? `Revision ${saved.revision}` : "Unsaved draft"}
            </span>
            <button className="button" type="button" onClick={exportDraft}>
              <Download size={14} />
              Export draft
            </button>
            <button className="button primary" disabled={!canWrite || busy}>
              <Save size={14} />
              {busy ? "Working…" : "Save draft"}
            </button>
          </div>
          <nav className="listing-tabs" aria-label="Listing editor">
            {[
              "Details",
              "Copy",
              "Images",
              "Attributes",
              "Review",
              "History",
            ].map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={tab === t}
                className={tab === t ? "active" : ""}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </nav>
          <fieldset disabled={!canWrite || busy} className="listing-fieldset">
            {tab === "Details" && (
              <div className="panel listing-editor">
                <section
                  className="sp-listing-edit-section"
                  aria-labelledby="draft-identity"
                >
                  <h3 id="draft-identity">Product identity</h3>
                  <div className="listing-form-grid">
                    <label>
                      Draft name
                      <input
                        required
                        maxLength={200}
                        value={data.name}
                        onChange={(e) => edit("name", e.target.value)}
                      />
                    </label>
                    <label>
                      Seller SKU
                      <input
                        maxLength={200}
                        value={data.sku}
                        onChange={(e) => edit("sku", e.target.value)}
                      />
                      <small>
                        A distinct SKU is required before Amazon validation.
                      </small>
                    </label>
                    <label>
                      Marketplace
                      <select
                        value={data.marketplace}
                        onChange={(e) =>
                          edit("marketplace", e.target.value as "IN" | "US")
                        }
                      >
                        <option value="IN">Amazon India</option>
                        <option value="US">Amazon United States</option>
                      </select>
                    </label>
                    <label>
                      Creation type
                      <select
                        value={data.creationType}
                        onChange={(e) =>
                          edit(
                            "creationType",
                            e.target.value as ListingData["creationType"],
                          )
                        }
                      >
                        <option value="new">New product</option>
                        <option value="offer">Offer on an existing ASIN</option>
                        <option value="parent">
                          Variation parent (draft only)
                        </option>
                        <option value="child">
                          Variation child (draft only)
                        </option>
                        <option value="import">
                          Import a seller-owned listing
                        </option>
                      </select>
                    </label>
                    <label>
                      Amazon product type
                      <input
                        value={data.productType}
                        maxLength={100}
                        placeholder="Amazon product type identifier"
                        onChange={(e) =>
                          edit("productType", e.target.value.toUpperCase())
                        }
                      />
                      <small>
                        Requirements are specific to your seller, marketplace
                        and product type.
                      </small>
                    </label>
                  </div>
                </section>
                <section
                  className="sp-listing-edit-section"
                  aria-labelledby="draft-relationships"
                >
                  <h3 id="draft-relationships">Catalog relationships</h3>
                  <div className="listing-form-grid">
                    <label>
                      Existing ASIN
                      <input
                        value={data.asin}
                        maxLength={10}
                        onChange={(e) =>
                          edit("asin", e.target.value.toUpperCase())
                        }
                      />
                    </label>
                    <label>
                      Parent SKU
                      <input
                        value={data.parentSku}
                        maxLength={200}
                        onChange={(e) => edit("parentSku", e.target.value)}
                      />
                      <small>
                        Variation eligibility must be confirmed by the product
                        type definition.
                      </small>
                    </label>
                  </div>
                </section>
                <section
                  className="sp-listing-edit-section"
                  aria-labelledby="draft-product-facts"
                >
                  <h3 id="draft-product-facts">Source facts</h3>
                  <label>
                    Product facts and provenance
                    <textarea
                      rows={4}
                      maxLength={10000}
                      value={data.notes}
                      onChange={(e) => edit("notes", e.target.value)}
                    />
                  </label>
                  <ListingFields
                    data={data}
                    shared
                    onChange={(field, value) => {
                      const next = structuredClone(data);
                      putField(next, field, value);
                      setData(next);
                      setValidation(null);
                    }}
                  />
                </section>
                <p className="sp-listing-batch-link">
                  Preparing several products?{" "}
                  <a href="#Local Bulk Builder">Open Local Bulk Builder</a>.
                </p>
                {data.creationType === "import" && (
                  <div className="listing-connection">
                    <p>
                      Read an existing seller-owned SKU into this draft. This
                      does not update Amazon; publishing over an existing SKU is
                      blocked.
                    </p>
                    <button
                      className="button"
                      type="button"
                      disabled={!remoteReady || !data.sku}
                      onClick={() =>
                        void act(async () => {
                          const d = await persist();
                          await request(
                            `/api/listings/${d.id}/import`,
                            { revision: d.revision },
                            "POST",
                          );
                          await open(d.id);
                          setNotice(
                            "Seller-owned listing attributes imported into the draft.",
                          );
                        })
                      }
                    >
                      Load seller-owned listing
                    </button>
                  </div>
                )}
              </div>
            )}
            {tab === "Images" && (
              <div className="panel listing-editor">
                <p>
                  Selected images remain in this tab until Save draft uploads
                  them to private workspace storage. Use Bulk Listing for
                  refresh-safe local image drafts.
                </p>
                <ListingImageManager
                  ids={data.imageAssets ?? []}
                  read={readImage}
                  store={storeImage}
                  disabled={!canWrite || busy}
                  onChange={(ids) => edit("imageAssets", ids)}
                />
                <section className="sp-listing-edit-section">
                  <h3>Reference images</h3>
                  <p className="listing-muted">
                    First image is the draft main image. URLs are references;
                    Amazon acceptance and image compliance are not assumed. Add
                    the required image attributes in the definition before
                    submission.
                  </p>
                  <div className="listing-toolbar">
                    <label>
                      Image HTTPS URL
                      <input
                        type="url"
                        value={image}
                        onChange={(e) => setImage(e.target.value)}
                      />
                    </label>
                    <button
                      className="button"
                      type="button"
                      disabled={!image || data.images.length >= 20}
                      onClick={() => {
                        try {
                          const u = new URL(image);
                          if (
                            u.protocol !== "https:" ||
                            u.username ||
                            u.password
                          )
                            throw new Error();
                          edit("images", [...data.images, image]);
                          setImage("");
                        } catch {
                          setError(
                            "Use a public HTTPS image URL without credentials.",
                          );
                        }
                      }}
                    >
                      Add image reference
                    </button>
                  </div>
                  <ol className="listing-images">
                    {data.images.map((url, i) => (
                      <li key={i}>
                        <a href={url} target="_blank" rel="noopener noreferrer">
                          {i === 0 ? "Main image" : `Image ${i + 1}`}
                        </a>
                        <span>{url}</span>
                        <button
                          type="button"
                          className="button small"
                          disabled={!i}
                          onClick={() => {
                            const images = [...data.images];
                            [images[i - 1], images[i]] = [
                              images[i],
                              images[i - 1],
                            ];
                            edit("images", images);
                          }}
                        >
                          Move up
                        </button>
                        <button
                          type="button"
                          className="button small"
                          onClick={() =>
                            edit(
                              "images",
                              data.images.filter((_, j) => j !== i),
                            )
                          }
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ol>
                </section>
              </div>
            )}
            {tab === "Copy" && (
              <div className="panel listing-editor">
                <h3>Write from your product facts</h3>
                <p className="listing-muted">
                  Manual copy is always editable. Limits come from the retrieved
                  Amazon definition; a count by itself does not prove
                  compliance. Optional AI suggestions require consent and an
                  approved workspace allowance.
                </p>
                {[
                  ["item_name", "Product title"],
                  ["product_description", "Description"],
                  ["generic_keyword", "Backend search terms"],
                ].map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <textarea
                      rows={key === "product_description" ? 5 : 2}
                      value={textValue(data.attributes, key)}
                      onChange={(e) => copyText(key, e.target.value)}
                    />
                    <small>
                      {Array.from(textValue(data.attributes, key)).length}{" "}
                      characters ·{" "}
                      {
                        new TextEncoder().encode(
                          textValue(data.attributes, key),
                        ).length
                      }{" "}
                      UTF-8 bytes
                    </small>
                  </label>
                ))}
                <label>
                  Bullet points — one per line
                  <textarea
                    rows={6}
                    value={
                      Array.isArray(data.attributes.bullet_point)
                        ? (data.attributes.bullet_point as { value?: string }[])
                            .map((v) => v.value ?? "")
                            .join("\n")
                        : ""
                    }
                    onChange={(e) =>
                      attribute(
                        "bullet_point",
                        e.target.value.split("\n").map((value) => ({ value })),
                      )
                    }
                  />
                </label>
                <label>
                  Research keywords — one per line
                  <textarea
                    aria-label="Research keywords — one per line"
                    rows={5}
                    value={data.keywords.join("\n")}
                    onChange={(e) =>
                      edit("keywords", e.target.value.split("\n"))
                    }
                    onBlur={() =>
                      edit("keywords", [
                        ...new Set(
                          data.keywords.map((k) => k.trim()).filter(Boolean),
                        ),
                      ])
                    }
                  />
                  <small>
                    These are your supplied terms. Search volumes and ranks are
                    unavailable without a provider.
                  </small>
                </label>
                <DraftAssistance
                  data={data}
                  disabled={!canWrite || busy}
                  readImage={
                    data.imageAssets?.[0]
                      ? () => readImage(data.imageAssets![0])
                      : undefined
                  }
                  onApply={(changes) => {
                    const next = structuredClone(data);
                    for (const [field, value] of Object.entries(changes))
                      putField(next, field, value);
                    setData(next);
                    setValidation(null);
                  }}
                />
                <ResearchKeywordPicker
                  disabled={!canWrite || busy}
                  onApply={(keywords) =>
                    edit("keywords", [
                      ...new Set([...data.keywords, ...keywords]),
                    ])
                  }
                />
              </div>
            )}
            {tab === "Attributes" && (
              <div className="panel listing-editor">
                <div className="panel-heading">
                  <h3>Marketplace-specific attributes</h3>
                  <button
                    className="button"
                    type="button"
                    disabled={!remoteReady}
                    onClick={() =>
                      void act(async () => {
                        const d = await persist();
                        await request(
                          `/api/listings/${d.id}/definition`,
                          { revision: d.revision },
                          "POST",
                        );
                        await open(d.id);
                        setNotice(
                          "Amazon product definition retrieved and attached.",
                        );
                      })
                    }
                  >
                    <RefreshCw size={14} />
                    Retrieve Amazon requirements
                  </button>
                </div>
                {definition ? (
                  <p className="listing-notice">
                    Amazon definition · {definition.marketplace} ·{" "}
                    {definition.productType} · version {definition.version} ·
                    collected {new Date(definition.fetchedAt).toLocaleString()}
                  </p>
                ) : (
                  <p className="listing-muted">
                    Amazon requirements are unavailable until an authorized
                    seller connection can retrieve this product type. You can
                    still preserve your supplied attributes as a draft.
                  </p>
                )}
                <SchemaListingForm
                  definition={definition}
                  data={data}
                  onChange={attribute}
                />
                <details open={!properties}>
                  <summary>Advanced product attributes JSON</summary>
                  {properties ? (
                    Object.entries(properties).map(([name, property]) => (
                      <JsonField
                        key={`${saved?.id}-${definition?.id}-${name}`}
                        name={`${property.title ?? name} (${name})${required.includes(name) ? " — required" : " — optional or conditional"}`}
                        value={data.attributes[name]}
                        description={property.description}
                        onValue={(v) => attribute(name, v)}
                      />
                    ))
                  ) : (
                    <JsonField
                      key={saved?.id ?? "new"}
                      name="Product attributes JSON"
                      requiredObject
                      value={data.attributes}
                      onValue={(v) => {
                        if (v && typeof v === "object" && !Array.isArray(v))
                          edit("attributes", v as Record<string, unknown>);
                        else
                          setError("Product attributes must be a JSON object.");
                      }}
                    />
                  )}
                </details>
              </div>
            )}
            {tab === "Review" && (
              <div className="panel listing-editor">
                <h3>Review before any live action</h3>
                <div className="listing-review">
                  <div>
                    <strong>{data.name || "Untitled draft"}</strong>
                    <p>
                      {data.sku || "No SKU"} · {data.marketplace} ·{" "}
                      {data.productType || "No product type"}
                    </p>
                    <h4>
                      {textValue(data.attributes, "item_name") ||
                        "Product title not supplied"}
                    </h4>
                    <p>
                      {textValue(data.attributes, "product_description") ||
                        "Description not supplied"}
                    </p>
                    <ul>
                      {Array.isArray(data.attributes.bullet_point) &&
                        (
                          data.attributes.bullet_point as { value?: string }[]
                        ).map((v, i) => <li key={i}>{v.value}</li>)}
                    </ul>
                  </div>
                  <aside>
                    <strong>Submission readiness</strong>
                    <p>
                      {validation?.ready
                        ? "Local schema checks passed. Amazon preview and manual approval are still required."
                        : "Not yet validated for Amazon."}
                    </p>
                    <button className="button" type="button" onClick={validate}>
                      <FileCheck size={14} />
                      Validate listing
                    </button>
                  </aside>
                </div>
                {validation && (
                  <div role="status">
                    {validation.ready ? (
                      <p>
                        Current schema checks passed. This does not mean the
                        listing is live.
                      </p>
                    ) : (
                      <ul className="listing-issues">
                        {validation.issues.map((issue, i) => (
                          <li key={i}>
                            <strong>{issue.path}</strong> {issue.message}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <div className="listing-actions">
                  <button
                    className="button"
                    type="button"
                    disabled={!remoteReady || !validation?.ready}
                    onClick={() =>
                      void act(async () => {
                        const d = await persist();
                        const response = await request(
                          `/api/listings/${d.id}/preview`,
                          { revision: d.revision },
                          "POST",
                        );
                        setPreview(response);
                      })
                    }
                  >
                    Amazon validation preview
                  </button>
                  <span>
                    Publishing{" "}
                    {settings?.publishingEnabled
                      ? "requires the exact SKU below"
                      : "is disabled until independently authorized"}
                    .
                  </span>
                </div>
                {preview !== null && (
                  <pre className="listing-json">
                    {JSON.stringify(preview, null, 2)}
                  </pre>
                )}
                <label>
                  Confirm exact SKU for live publishing
                  <input
                    value={confirmSku}
                    onChange={(e) => setConfirmSku(e.target.value)}
                    autoComplete="off"
                  />
                </label>
                <button
                  className="button primary"
                  type="button"
                  disabled={
                    !settings?.publishingEnabled ||
                    !validation?.ready ||
                    !data.sku ||
                    confirmSku !== data.sku
                  }
                  onClick={() =>
                    void act(async () => {
                      const d = await persist();
                      const result = await request<{ message: string }>(
                        `/api/listings/${d.id}/publish`,
                        {
                          revision: d.revision,
                          requestId: publishKey.current,
                          confirmSku,
                        },
                        "POST",
                      );
                      setNotice(result.message);
                      await open(d.id);
                    })
                  }
                >
                  Publish to Amazon
                </button>
              </div>
            )}
            {tab === "History" && (
              <div className="panel listing-editor">
                <h3>Saved revisions</h3>
                <p className="listing-muted">
                  Latest 20 revisions. Restoring creates a new revision and
                  keeps the history.
                </p>
                {revisions.map((r) => (
                  <div className="listing-history-row" key={r.revision}>
                    <span>
                      Revision {r.revision} ·{" "}
                      {new Date(r.createdAt).toLocaleString()} · {r.data.name}
                    </span>
                    <button
                      className="button small"
                      type="button"
                      onClick={() => {
                        setData(structuredClone(r.data));
                        if (r.definitionId !== definition?.id)
                          setDefinition(null);
                        setValidation(null);
                        setNotice(
                          "Revision loaded into the editor. Save to create a new revision.",
                        );
                      }}
                    >
                      Load revision
                    </button>
                  </div>
                ))}
                <h3>Amazon submission history</h3>
                {!submissions.length && (
                  <p>No submissions have been sent for this draft.</p>
                )}
                {submissions.map((s) => (
                  <div className="listing-history-row" key={s.id}>
                    <div>
                      <strong>{s.status}</strong> · revision {s.revision}
                      <pre className="listing-json">
                        {JSON.stringify(s.result, null, 2)}
                      </pre>
                    </div>
                    <button
                      className="button small"
                      type="button"
                      disabled={!remoteReady}
                      onClick={() =>
                        void act(async () => {
                          const d = await persist();
                          await request(
                            `/api/listings/${d.id}/status`,
                            { submissionId: s.id },
                            "POST",
                          );
                          await open(d.id);
                        })
                      }
                    >
                      Check Amazon status
                    </button>
                  </div>
                ))}
              </div>
            )}
          </fieldset>
          {embedded && (
            <aside
              className="sp-panel sp-analysis-support sp-listing-preview"
              aria-label="Draft preview"
            >
              <h2>Draft preview</h2>
              <p className="sp-draft-title">
                {textValue(data.attributes, "item_name") ||
                  data.name ||
                  "Unnamed draft"}
              </p>
              <span className="sp-job-status">
                {saved ? `Saved revision ${saved.revision}` : "Unsaved draft"}
              </span>
              <dl className="sp-statement">
                <div>
                  <dt>Marketplace</dt>
                  <dd>
                    {data.marketplace === "IN" ? "Amazon India" : "Amazon US"}
                  </dd>
                </div>
                {data.sku && (
                  <div>
                    <dt>SKU</dt>
                    <dd>{data.sku}</dd>
                  </div>
                )}
                {data.asin && (
                  <div>
                    <dt>ASIN</dt>
                    <dd>{data.asin}</dd>
                  </div>
                )}
                {data.productType && (
                  <div>
                    <dt>Product type</dt>
                    <dd>{data.productType}</dd>
                  </div>
                )}
                <div>
                  <dt>Image references</dt>
                  <dd>
                    {(data.imageAssets?.length ?? 0) + data.images.length}
                  </dd>
                </div>
              </dl>
            </aside>
          )}
          {saved && (
            <div className="listing-actions">
              <button
                className="button"
                type="button"
                disabled={!canWrite || busy}
                onClick={() =>
                  void act(async () => {
                    const d = await persist();
                    const copy = await request<ListingDraft>(
                      `/api/listings/${d.id}/duplicate`,
                      { revision: d.revision },
                      "POST",
                    );
                    await open(copy.id);
                    setRefresh((n) => n + 1);
                    setNotice("Duplicated draft. Choose a distinct SKU.");
                  })
                }
              >
                <Copy size={14} />
                Duplicate draft
              </button>
              <button
                className="button"
                type="button"
                disabled={!canWrite || busy}
                onClick={() =>
                  void act(async () => {
                    const d = await persist();
                    await request(
                      `/api/listings/${d.id}`,
                      {
                        revision: d.revision,
                        data: { ...d.data, archived: !d.data.archived },
                        definitionId: d.definitionId ?? null,
                      },
                      "PATCH",
                    );
                    setData(null);
                    setSaved(null);
                    setRefresh((n) => n + 1);
                    setNotice(
                      d.data.archived
                        ? "Draft restored."
                        : "Draft archived. Amazon was not changed.",
                    );
                  })
                }
              >
                <Archive size={14} />
                {data.archived ? "Restore draft" : "Archive draft"}
              </button>
            </div>
          )}
        </form>
      )}
      {!data && observations.some((p) => p.amazonObservedAt) && (
        <details className="panel sp-listing-observations">
          <summary>Imported Amazon listings · read-only</summary>
          <p>
            These observations are separate from editable listing drafts.
            Publishing remains disabled.
          </p>
          <div
            className="listing-table-wrap"
            tabIndex={0}
            aria-label="Imported catalog observations"
          >
            <table>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>ASIN</th>
                  <th>Title</th>
                  <th>Observed</th>
                  <th>Missing data</th>
                </tr>
              </thead>
              <tbody>
                {observations
                  .filter((p) => p.amazonObservedAt)
                  .slice(0, 100)
                  .map((p) => (
                    <tr key={p.id}>
                      <td>{p.sku}</td>
                      <td>{p.asin}</td>
                      <td>{p.name}</td>
                      <td>{new Date(p.amazonObservedAt!).toLocaleString()}</td>
                      <td>
                        {p.amazonMissing?.join(", ") ||
                          "Review source completeness"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p>
            {embedded ? (
              <a className="sp-text-link" href="#Stock">
                View paginated stock observations ↗
              </a>
            ) : (
              "Showing up to 100 observations; use Products for the complete loaded catalog."
            )}
          </p>
        </details>
      )}
    </section>
  );
}
