import { useCallback, useEffect, useRef, useState } from "react";
import { request, config as appConfig } from "../api";
import { useWorkspace } from "../context";
import {
  productFacts,
  backendTerms,
  type ProductFacts,
  type ResearchProduct,
  type ResearchSession,
  type VisionOutput,
} from "../domain/research";
import "./listings.css";
import "./bulk-listings.css";
import "./research.css";
type Row = Record<string, unknown>;
type Library = { items: Row[]; total: number; pageSize: number };
type Configuration = {
  aiEnabled: boolean;
  canWrite: boolean;
  reason: string;
  limits: { enabled: boolean } | null;
  providers: {
    id: string;
    model: string;
    enabled: boolean;
    pricingConfigured: boolean;
    tasks: string[];
  }[];
};
const blank: ProductFacts = {
  title: "",
  description: "",
  bullets: [],
  attributes: {},
  category: "",
  marketplace: "IN",
  competitorInfo: "",
};
const panes = [
  ["analyze", "Analyze product"],
  ["products", "Saved Products"],
  ["keywords", "Saved Keywords"],
  ["sessions", "Research Sessions"],
  ["groups", "Keyword Groups"],
  ["history", "Research History"],
] as const;
const text = (v: unknown) =>
  v === null || v === undefined
    ? ""
    : typeof v === "object"
      ? JSON.stringify(v)
      : String(v);
const tagList = (v: string) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
export function Research() {
  const { workspace } = useWorkspace();
  return (
    <ResearchWorkspace
      demo={workspace.mode === "fixture" && appConfig.mode === "live"}
    />
  );
}

export function ScopedResearch() {
  return (
    <div className="sp-embedded-app sp-bulk-operations">
      <ResearchWorkspace demo={false} modern />
    </div>
  );
}

function ResearchWorkspace({
  demo,
  modern = false,
}: {
  demo: boolean;
  modern?: boolean;
}) {
  const [configuration, setConfiguration] = useState<Configuration | null>(
      null,
    ),
    [pane, setPane] = useState("analyze"),
    [facts, setFacts] = useState<ProductFacts>({ ...blank }),
    [attributes, setAttributes] = useState("{}"),
    [tags, setTags] = useState(""),
    [product, setProduct] = useState<{ id: string; revision: number } | null>(
      null,
    ),
    [images, setImages] = useState<string[]>([]),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [libraryResult, setLibraryResult] = useState<
      { key: string; data: Library } | { key: string; failed: true }
    >(),
    [libraryRetry, setLibraryRetry] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [session, setSession] = useState<ResearchSession | null>(null),
    [reviewedVision, setReviewedVision] = useState<number[]>([]),
    [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [decision, setDecision] = useState(""),
    [tag, setTag] = useState(""),
    [groupFilter, setGroupFilter] = useState(""),
    [sessionFilter, setSessionFilter] = useState(""),
    [refresh, setRefresh] = useState(0),
    [configurationRetry, setConfigurationRetry] = useState(0),
    [manualPhrase, setManualPhrase] = useState(""),
    [groupName, setGroupName] = useState(""),
    [groupTags, setGroupTags] = useState(""),
    [manualGroup, setManualGroup] = useState(""),
    [groups, setGroups] = useState<Row[]>([]),
    [keywordEdits, setKeywordEdits] = useState<
      Record<
        string,
        { phrase: string; decision: string; tags: string; groupId: string }
      >
    >({}),
    [selected, setSelected] = useState<string[]>([]);
  const requestId = useRef(crypto.randomUUID()),
    generation = useRef(0);
  const imageInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!demo)
      void request<Configuration>("/api/research/config")
        .then(setConfiguration)
        .catch(() => setError("Research availability could not be checked."));
  }, [demo, configurationRetry]);
  const params = new URLSearchParams({
    page: String(page),
    q: query,
    decision,
    tag,
    group: groupFilter,
    session: sessionFilter,
  }).toString();
  const libraryKey = JSON.stringify([pane, params, refresh, libraryRetry]);
  const currentLibrary =
    libraryResult?.key === libraryKey ? libraryResult : undefined;
  const library =
    currentLibrary && "data" in currentLibrary
      ? currentLibrary.data
      : { items: [], total: 0, pageSize: 50 };
  const libraryLoading = !currentLibrary;
  const libraryFailed = currentLibrary && "failed" in currentLibrary;
  useEffect(() => {
    if (pane === "analyze" || demo) return;
    let active = true;
    void request<Library>(`/api/research/library/${pane}?${params}`)
      .then((data) => {
        if (active) {
          setLibraryResult({ key: libraryKey, data });
          setSelected([]);
          setKeywordEdits({});
        }
      })
      .catch(() => {
        if (active) setLibraryResult({ key: libraryKey, failed: true });
      });
    return () => {
      active = false;
    };
  }, [pane, params, libraryKey, demo]);
  useEffect(() => {
    if (!demo)
      void request<Library>("/api/research/library/groups?page=1")
        .then((r) => setGroups(r.items))
        .catch(() => {});
  }, [refresh, demo]);
  useEffect(() => {
    requestId.current = crypto.randomUUID();
  }, [facts, images]);
  const act = useCallback(async (fn: () => Promise<void>, message: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(message);
      setRefresh((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  const canWrite = !!configuration?.canWrite && !demo;
  function inputFacts() {
    return productFacts.parse({ ...facts, attributes: JSON.parse(attributes) });
  }
  async function saveProduct() {
    const f = inputFacts();
    const r = await request<ResearchProduct>(
      "/api/research/products",
      {
        id: product?.id ?? crypto.randomUUID(),
        revision: product?.revision ?? 0,
        name: f.title,
        facts: f,
        tags: tagList(tags),
      },
      "POST",
    );
    setProduct({ id: r.id, revision: r.revision });
    setFacts(r.data);
  }
  async function loadProduct(id: string) {
    const r = await request<ResearchProduct>(
      "/api/research/records/products/" + id,
    );
    setProduct({ id: r.id, revision: r.revision });
    setFacts(r.data);
    setAttributes(JSON.stringify(r.data.attributes, null, 2));
    setTags(r.tags.join(", "));
    setImages([]);
    setConsent(false);
    setPane("analyze");
  }
  async function generate(task: "keywords" | "vision") {
    const f = inputFacts(),
      epoch = ++generation.current;
    const r = await request<{
      sessionId: string;
      cached: boolean;
      provider: string;
      model: string;
    }>(
      "/api/research/generate",
      {
        requestId: requestId.current,
        task,
        facts: f,
        productId: product?.id ?? null,
        images: task === "vision" ? images : [],
        consent,
      },
      "POST",
    );
    if (epoch !== generation.current) return;
    setSession(
      await request<ResearchSession>(
        "/api/research/records/sessions/" + r.sessionId,
      ),
    );
    setReviewedVision([]);
    setImages([]);
    setSessionFilter(r.sessionId);
    setNotice(
      (r.cached ? "Reused existing research" : "Generated research") +
        " · " +
        r.provider +
        " · " +
        r.model +
        ". Review every suggestion.",
    );
    if (task === "keywords") {
      setPane("keywords");
      setPage(1);
      setDecision("");
    }
  }
  async function imageFiles(files: FileList | null) {
    if (!files) return;
    setImages([]);
    if (files.length > 2) throw Error("Choose at most two images");
    const output: string[] = [];
    for (const file of Array.from(files)) {
      if (
        !["image/png", "image/jpeg"].includes(file.type) ||
        file.size > 5000000
      )
        throw Error("Upload PNG/JPEG images under 5 MB");
      const bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > 20000000) {
        bitmap.close();
        throw Error("Image dimensions are too large");
      }
      const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height)),
        canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas
        .getContext("2d")!
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const data = canvas.toDataURL("image/png");
      if (data.length > 170000)
        throw Error(
          "Image is too detailed for the 128 KB analysis limit. Crop it locally and retry.",
        );
      output.push(data);
    }
    setImages(output);
  }
  async function exportPage() {
    const r = await fetch(`/api/research/export/${pane}?${params}`, {
      credentials: "same-origin",
      headers: {
        ...(sessionStorage.getItem("ledgerboard_workspace")
          ? { "X-Tenant-ID": sessionStorage.getItem("ledgerboard_workspace")! }
          : {}),
      },
    });
    if (!r.ok) throw Error("Export failed");
    download(`research-${pane}-page.csv`, await r.blob());
  }
  function download(name: string, blob: Blob) {
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (demo)
    return (
      <section className="panel listing-shell">
        <h1>Research</h1>
        <p>
          The public demo is read-only. Sign in to your own workspace to save
          research or request AI suggestions.
        </p>
      </section>
    );
  const observations =
    session?.task === "vision"
      ? (session.result_data as VisionOutput).observations
      : [];
  return (
    <div className="listing-shell bulk-shell research-shell">
      <header className="listing-heading">
        <div>
          {!modern && (
            <span className="listing-eyebrow">SELLERPIECE · RESEARCH</span>
          )}
          {modern ? (
            <h2>Keyword and product intelligence</h2>
          ) : (
            <h1>Keyword Intelligence</h1>
          )}
          <p>
            AI suggestions from your product facts. Search volume, organic rank,
            CPC and sales are not verified marketplace data.
          </p>
        </div>
      </header>
      <nav className="listing-tabs" aria-label="Research sections">
        {panes.map(([id, label]) => (
          <button
            key={id}
            aria-current={pane === id ? "page" : undefined}
            onClick={() => {
              setPane(id);
              setPage(1);
              setQuery("");
              setDecision("");
              setTag("");
              setGroupFilter("");
              setSessionFilter("");
              setError("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <div className="bulk-message bulk-error" role="alert">
          <p>
            {error === "Request failed"
              ? "SellerPiece could not complete this research request."
              : error}
          </p>
          {error === "Research availability could not be checked." && (
            <button
              type="button"
              className="button"
              onClick={() => {
                setError("");
                setConfigurationRetry((attempt) => attempt + 1);
              }}
            >
              Check availability again
            </button>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Working…</p>}
      {pane === "analyze" ? (
        <>
          <section className="panel bulk-section sp-research-product">
            <h2>Product facts</h2>
            <fieldset
              disabled={!canWrite || busy}
              className={`listing-fieldset research-fields ${modern ? "sp-research-fieldset" : ""}`}
            >
              <div className="sp-research-facts">
                <label>
                  Product title
                  <input
                    value={facts.title}
                    onChange={(e) =>
                      setFacts({ ...facts, title: e.target.value })
                    }
                    maxLength={500}
                  />
                </label>
                <div className="bulk-controls sp-research-identity">
                  <label>
                    Product category
                    <input
                      value={facts.category}
                      onChange={(e) =>
                        setFacts({ ...facts, category: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Research marketplace
                    <select
                      value={facts.marketplace}
                      onChange={(e) =>
                        setFacts({
                          ...facts,
                          marketplace: e.target.value as "IN" | "US",
                        })
                      }
                    >
                      <option value="IN">India</option>
                      <option value="US">United States</option>
                    </select>
                  </label>
                  <label>
                    Product tags, comma separated
                    <input
                      value={tags}
                      onChange={(e) => setTags(e.target.value)}
                    />
                  </label>
                </div>
                <label>
                  Product description
                  <textarea
                    aria-label="Product description"
                    value={facts.description}
                    onChange={(e) =>
                      setFacts({ ...facts, description: e.target.value })
                    }
                    rows={4}
                  />
                </label>
                <label>
                  Bullet points — one per line
                  <textarea
                    aria-label="Bullet points — one per line"
                    value={facts.bullets.join("\n")}
                    onChange={(e) =>
                      setFacts({
                        ...facts,
                        bullets: e.target.value.split("\n"),
                      })
                    }
                    rows={3}
                  />
                </label>
                <details
                  className={modern ? "sp-research-advanced" : undefined}
                  open={modern ? undefined : true}
                >
                  <summary hidden={!modern}>Advanced research context</summary>
                  <label>
                    Product attributes JSON
                    <textarea
                      aria-label="Product attributes JSON"
                      value={attributes}
                      onChange={(e) => setAttributes(e.target.value)}
                      rows={3}
                    />
                    <small>
                      Use string values for facts you know. Hidden
                      specifications are never inferred from images.
                    </small>
                  </label>
                  <label>
                    Supplied competitor context
                    <textarea
                      aria-label="Supplied competitor context"
                      value={facts.competitorInfo}
                      onChange={(e) =>
                        setFacts({ ...facts, competitorInfo: e.target.value })
                      }
                      rows={2}
                    />
                    <small>
                      Competitor claims do not become facts about your product.
                    </small>
                  </label>
                </details>
                <div className="bulk-controls">
                  <button
                    onClick={() =>
                      void act(saveProduct, "Product saved in this workspace")
                    }
                  >
                    Save research product
                  </button>
                  <button
                    onClick={() => {
                      setProduct(null);
                      setFacts({ ...blank });
                      setAttributes("{}");
                      setTags("");
                      setSession(null);
                      setImages([]);
                      setConsent(false);
                    }}
                  >
                    New research product
                  </button>
                </div>
              </div>
              <aside className="sp-research-context">
                {modern && <h3>Images and provider consent</h3>}
                {configuration?.reason && (
                  <p className="sp-research-availability">
                    {configuration.reason}
                  </p>
                )}
                {!!configuration?.providers.length && (
                  <details className="sp-research-provider-details">
                    <summary>Provider availability</summary>
                    <dl>
                      {configuration.providers.map((provider) => (
                        <div key={provider.id}>
                          <dt>
                            {provider.id} · {provider.model}
                          </dt>
                          <dd>
                            {provider.enabled ? "Enabled" : "Disabled"} ·{" "}
                            {provider.pricingConfigured
                              ? "Pricing configured"
                              : "Pricing required"}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                )}
                <label>
                  Product images for visible attributes
                  <input
                    ref={imageInput}
                    hidden={modern}
                    type="file"
                    accept="image/png,image/jpeg"
                    multiple
                    onChange={(e) =>
                      void act(
                        () => imageFiles(e.target.files),
                        "Images prepared locally. They are sent only when you request image analysis.",
                      )
                    }
                  />
                </label>
                {modern && (
                  <button
                    type="button"
                    className="sp-research-upload"
                    onClick={() => imageInput.current?.click()}
                  >
                    Choose PNG or JPEG images
                  </button>
                )}
                <p>
                  {images.length} image(s) prepared. Images are resized and
                  metadata removed locally; image bytes are not retained in the
                  research library.
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  I allow these product facts or images to be sent to the
                  configured AI providers for this request.
                </label>
                <div className="bulk-controls">
                  <button
                    disabled={
                      !configuration?.aiEnabled ||
                      !configuration?.limits?.enabled ||
                      !consent
                    }
                    onClick={() =>
                      void act(
                        () => generate("keywords"),
                        "Keyword research is ready for review",
                      )
                    }
                  >
                    Generate keyword suggestions
                  </button>
                  <button
                    disabled={
                      !configuration?.aiEnabled ||
                      !configuration?.limits?.enabled ||
                      !consent ||
                      !images.length
                    }
                    onClick={() =>
                      void act(
                        () => generate("vision"),
                        "Visible-attribute suggestions are ready for review",
                      )
                    }
                  >
                    Analyze visible attributes
                  </button>
                </div>
              </aside>
            </fieldset>
          </section>
          {session?.task === "vision" && (
            <section className="panel bulk-section">
              <h2>Visible-attribute review</h2>
              <p>
                Suggestions, not verified specifications. Select only
                observations you have checked. Material, dimensions, weight,
                certification and manufacturer must be supplied separately.
              </p>
              {observations.map((o, n) => (
                <label className="research-observation" key={n}>
                  <input
                    type="checkbox"
                    checked={reviewedVision.includes(n)}
                    onChange={(e) =>
                      setReviewedVision(
                        e.target.checked
                          ? [...reviewedVision, n]
                          : reviewedVision.filter((i) => i !== n),
                      )
                    }
                  />
                  <span>
                    <strong>
                      {o.type}: {o.value}
                    </strong>
                    <br />
                    {o.confidence} confidence · {o.uncertainty}
                  </span>
                </label>
              ))}
              <button
                disabled={!canWrite || !reviewedVision.length}
                onClick={() => {
                  setFacts({
                    ...facts,
                    description: [
                      facts.description,
                      ...reviewedVision.map(
                        (n) =>
                          "Seller-reviewed visual note: " +
                          observations[n].value,
                      ),
                    ]
                      .filter(Boolean)
                      .join("\n"),
                  });
                  setNotice(
                    "Selected visual notes added to the product description. Save the product to retain your reviewed changes.",
                  );
                }}
              >
                Apply reviewed visible notes to product
              </button>
            </section>
          )}
        </>
      ) : (
        <section className="panel bulk-section">
          <h2>{panes.find(([id]) => id === pane)?.[1]}</h2>
          <div className="bulk-controls">
            <label>
              Search research
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            {["products", "keywords", "groups"].includes(pane) && (
              <label>
                Filter by tag
                <input
                  value={tag}
                  onChange={(e) => {
                    setTag(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
            )}
            {pane === "keywords" && (
              <>
                <label>
                  Keyword decision
                  <select
                    value={decision}
                    onChange={(e) => {
                      setDecision(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All decisions</option>
                    <option>suggested</option>
                    <option>approved</option>
                    <option>rejected</option>
                  </select>
                </label>
                <label>
                  Keyword group
                  <select
                    value={groupFilter}
                    onChange={(e) => {
                      setGroupFilter(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All groups</option>
                    {groups.map((g) => (
                      <option key={text(g.id)} value={text(g.id)}>
                        {text(g.name)}
                      </option>
                    ))}
                  </select>
                </label>
                {sessionFilter && (
                  <button onClick={() => setSessionFilter("")}>
                    Show all sessions
                  </button>
                )}
              </>
            )}
            <button
              disabled={busy || libraryLoading || libraryFailed}
              onClick={() =>
                void act(exportPage, "Current library page exported")
              }
            >
              Export current research page
            </button>
          </div>
          {pane === "keywords" && (
            <>
              <div className="bulk-controls">
                <label>
                  Provided keyword
                  <input
                    value={manualPhrase}
                    onChange={(e) => setManualPhrase(e.target.value)}
                    maxLength={120}
                  />
                </label>
                <label>
                  Provided keyword group
                  <select
                    value={manualGroup}
                    onChange={(e) => setManualGroup(e.target.value)}
                  >
                    <option value="">No group</option>
                    {groups.map((g) => (
                      <option key={text(g.id)} value={text(g.id)}>
                        {text(g.name)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  disabled={!canWrite || busy || !manualPhrase.trim()}
                  onClick={() =>
                    void act(async () => {
                      await request(
                        "/api/research/keywords",
                        {
                          phrase: manualPhrase,
                          tags: [],
                          groupId: manualGroup || null,
                          confirm: "SAVE PROVIDED KEYWORD",
                        },
                        "POST",
                      );
                      setManualPhrase("");
                    }, "Provided keyword saved as seller-approved")
                  }
                >
                  Save provided keyword
                </button>
              </div>
              <p>
                AI-generated phrases start as suggestions. Review relevance,
                edit them if needed, then explicitly approve or reject.
                Marketplace metrics remain unavailable.
              </p>
            </>
          )}
          {pane === "groups" && (
            <div className="bulk-controls">
              <label>
                Group name
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                />
              </label>
              <label>
                Group tags
                <input
                  value={groupTags}
                  onChange={(e) => setGroupTags(e.target.value)}
                />
              </label>
              <button
                disabled={!canWrite || busy || !groupName.trim()}
                onClick={() =>
                  void act(async () => {
                    await request(
                      "/api/research/groups",
                      { name: groupName, tags: tagList(groupTags) },
                      "POST",
                    );
                    setGroupName("");
                  }, "Keyword group saved")
                }
              >
                Save keyword group
              </button>
            </div>
          )}
          {libraryLoading ? (
            <p role={busy || notice ? undefined : "status"}>
              Loading research records…
            </p>
          ) : libraryFailed ? (
            <div className="sp-editor-feedback" role="alert">
              <p>SellerPiece could not load this research library.</p>
              <button
                type="button"
                onClick={() => setLibraryRetry((attempt) => attempt + 1)}
              >
                Retry library
              </button>
            </div>
          ) : (
            <>
              <fieldset className="listing-fieldset" disabled={busy}>
                <div className="bulk-table-wrap">
                  <table>
                    <caption>
                      {library.total} records · page {page}
                    </caption>
                    <thead>
                      <tr>
                        {(pane === "keywords"
                          ? [
                              "Select",
                              "Keyword",
                              "Decision",
                              "Intent / relevance",
                              "Tags / group",
                              "Review",
                            ]
                          : pane === "products"
                            ? ["Product", "Marketplace", "Tags", "Actions"]
                            : pane === "sessions"
                              ? ["Task", "Model", "Updated", "Actions"]
                              : pane === "groups"
                                ? ["Group", "Tags", "Updated"]
                                : ["Action", "Target", "Time"]
                        ).map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {library.items.map((row) => {
                        const id = text(row.id),
                          k = keywordEdits[id] ?? {
                            phrase: text(row.phrase),
                            decision: text(row.decision),
                            tags:
                              (row.tags as string[] | undefined)?.join(", ") ??
                              "",
                            groupId: text(row.group_id),
                          };
                        const update = (v: Partial<typeof k>) =>
                          setKeywordEdits({
                            ...keywordEdits,
                            [id]: { ...k, ...v },
                          });
                        return (
                          <tr key={id}>
                            {pane === "keywords" ? (
                              <>
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={
                                      "Select keyword " + text(row.phrase)
                                    }
                                    checked={selected.includes(id)}
                                    onChange={(e) =>
                                      setSelected(
                                        e.target.checked
                                          ? [...selected, id]
                                          : selected.filter((i) => i !== id),
                                      )
                                    }
                                  />
                                </td>
                                <td>
                                  <input
                                    aria-label={"Keyword phrase " + id}
                                    value={k.phrase}
                                    onChange={(e) =>
                                      update({ phrase: e.target.value })
                                    }
                                  />
                                  <small>
                                    {text(row.origin ?? "ai_suggestion")}
                                  </small>
                                </td>
                                <td>
                                  <select
                                    aria-label={"Review decision " + id}
                                    value={k.decision}
                                    onChange={(e) =>
                                      update({ decision: e.target.value })
                                    }
                                  >
                                    <option>suggested</option>
                                    <option>approved</option>
                                    <option>rejected</option>
                                  </select>
                                </td>
                                <td>
                                  {text(row.intent)}
                                  <br />
                                  {text(row.explanation)}
                                  <small>Evidence: {text(row.evidence)}</small>
                                </td>
                                <td>
                                  <input
                                    aria-label={"Keyword tags " + id}
                                    value={k.tags}
                                    onChange={(e) =>
                                      update({ tags: e.target.value })
                                    }
                                  />
                                  <select
                                    aria-label={"Keyword group " + id}
                                    value={k.groupId}
                                    onChange={(e) =>
                                      update({ groupId: e.target.value })
                                    }
                                  >
                                    <option value="">No group</option>
                                    {groups.map((g) => (
                                      <option
                                        key={text(g.id)}
                                        value={text(g.id)}
                                      >
                                        {text(g.name)}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td>
                                  <button
                                    disabled={!canWrite || busy}
                                    onClick={() =>
                                      void act(async () => {
                                        await request(
                                          "/api/research/keywords/" + id,
                                          {
                                            phrase: k.phrase,
                                            decision: k.decision,
                                            tags: tagList(k.tags),
                                            groupId: k.groupId || null,
                                          },
                                          "PATCH",
                                        );
                                      }, "Keyword review saved")
                                    }
                                  >
                                    Save keyword review
                                  </button>
                                </td>
                              </>
                            ) : pane === "products" ? (
                              <>
                                <td>{text(row.name)}</td>
                                <td>{text(row.marketplace)}</td>
                                <td>{text(row.tags)}</td>
                                <td>
                                  <button
                                    onClick={() =>
                                      void act(
                                        () => loadProduct(id),
                                        "Product loaded",
                                      )
                                    }
                                  >
                                    Open research product
                                  </button>
                                  <button
                                    disabled={!canWrite || busy}
                                    onClick={() =>
                                      void act(async () => {
                                        await request(
                                          "/api/research/archive/products/" +
                                            id,
                                          { confirm: true },
                                          "POST",
                                        );
                                      }, "Product archived")
                                    }
                                  >
                                    Archive product
                                  </button>
                                </td>
                              </>
                            ) : pane === "sessions" ? (
                              <>
                                <td>{text(row.task)}</td>
                                <td>{text(row.model)}</td>
                                <td>{text(row.updated_at)}</td>
                                <td>
                                  <button
                                    onClick={() =>
                                      void act(async () => {
                                        const r =
                                          await request<ResearchSession>(
                                            "/api/research/records/sessions/" +
                                              id,
                                          );
                                        setSession(r);
                                        setReviewedVision([]);
                                        if (r.task === "vision") {
                                          setFacts(r.input_data);
                                          setAttributes(
                                            JSON.stringify(
                                              r.input_data.attributes,
                                            ),
                                          );
                                          setProduct(null);
                                          setPane("analyze");
                                        } else {
                                          setSessionFilter(id);
                                          setPane("keywords");
                                        }
                                        setPage(1);
                                      }, "Research session restored without another AI request")
                                    }
                                  >
                                    Open research session
                                  </button>
                                  <button
                                    disabled={!canWrite || busy}
                                    onClick={() =>
                                      void act(async () => {
                                        await request(
                                          "/api/research/archive/sessions/" +
                                            id,
                                          { confirm: true },
                                          "POST",
                                        );
                                      }, "Session archived")
                                    }
                                  >
                                    Archive session
                                  </button>
                                </td>
                              </>
                            ) : pane === "groups" ? (
                              <>
                                <td>{text(row.name)}</td>
                                <td>{text(row.tags)}</td>
                                <td>{text(row.updated_at)}</td>
                              </>
                            ) : (
                              <>
                                <td>{text(row.action)}</td>
                                <td>{text(row.target_id)}</td>
                                <td>{text(row.created_at)}</td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </fieldset>
              {!library.items.length && (
                <p>No research records match these filters.</p>
              )}
              {pane === "keywords" && (
                <div className="research-approved">
                  <h3>Backend search-term draft</h3>
                  <p>
                    {backendTerms(
                      library.items
                        .filter(
                          (k) =>
                            selected.includes(text(k.id)) &&
                            k.decision === "approved",
                        )
                        .map((k) => text(k.phrase)),
                    ) ||
                      "Select approved phrases to prepare a deduplicated, bounded draft."}
                  </p>
                  <p>
                    Open a Listing Builder and choose approved research keywords
                    to apply them. Backend attributes still require
                    marketplace-specific review and validation.
                  </p>
                  <a href="#Create Listing">Open single Listing Builder</a> ·{" "}
                  <a href="#Local Bulk Builder">Open Local Bulk Builder</a> ·{" "}
                  <a href="#Bulk Jobs">Open cloud Bulk Jobs</a>
                </div>
              )}
              <div className="bulk-controls">
                <button
                  disabled={page <= 1 || busy}
                  onClick={() => setPage(page - 1)}
                >
                  Previous research page
                </button>
                <button
                  disabled={page * 50 >= library.total || busy}
                  onClick={() => setPage(page + 1)}
                >
                  Next research page
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
