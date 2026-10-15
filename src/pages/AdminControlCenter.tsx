import { useCallback, useEffect, useState } from "react";
import { request } from "../api";
import "./listings.css";
import "./bulk-listings.css";
import "./platform-admin.css";
import { AiAdminControls } from "../components/AiAdminControls";
type Session = {
  userId: string;
  aal: "aal1" | "aal2";
  mfaRequired: boolean;
  deployment: string;
};
type PageData = {
  items: Record<string, unknown>[];
  total: number;
  pageSize: number;
};
type Snapshot = {
  asOf: string;
  observedFrom: string | null;
  timezone: string;
  users: Record<string, unknown>;
  platform: Record<string, unknown>;
  traffic: Record<string, unknown>;
  api: Record<string, unknown>;
  database: Record<string, unknown>;
  worker: Record<string, unknown> | null;
  providerUsage: Record<string, unknown>;
  lastSuccessfulProcessing: string | null;
  requestLatencyMs: number;
  deployment: string;
  telemetry: string;
  amazonAuthorizationVerified: boolean;
  visitorTrend: Record<string, unknown>[];
  registrationTrend: Record<string, unknown>[];
  activeTrend: Record<string, unknown>[];
  conversionTrend: Record<string, unknown>[];
};
const sections = [
  ["Overview", "overview"],
  ["User Management", "users"],
  ["Organizations", "organizations"],
  ["Login Activity", "logins"],
  ["Visitors", "visitors"],
  ["AI Providers", "providers"],
  ["Amazon API Health", "amazon"],
  ["API Usage", "usage"],
  ["Background Jobs", "jobs"],
  ["System Health", "health"],
  ["Error Logs", "events"],
  ["Operational Reports", "reports"],
  ["Export History", "exports"],
  ["Security & Audit", "audit"],
  ["Retention Policy", "retention"],
] as const;
const defaults = {
  enabled: false,
  model: "",
  tasks: [] as string[],
  priority: 0,
  dailyTokenLimit: 100000,
  maxRequestTokens: 4096,
  estimatedInputPricePerMillion: null as number | null,
  estimatedOutputPricePerMillion: null as number | null,
  currency: null as "USD" | "INR" | null,
  pricingSource: "",
};
function value(v: unknown): string {
  if (v === null || v === undefined) return "Not observed";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
function Metrics({ data }: { data: Record<string, unknown> }) {
  return (
    <dl className="admin-metrics">
      {Object.entries(data).map(([key, v]) => (
        <div key={key}>
          <dt>{key.replace(/([A-Z])/g, " $1")}</dt>
          <dd>{value(v)}</dd>
        </div>
      ))}
    </dl>
  );
}
function Trend({
  title,
  rows,
  field,
}: {
  title: string;
  rows: Record<string, unknown>[];
  field: string;
}) {
  const maximum = Math.max(1, ...rows.map((r) => Number(r[field] ?? 0)));
  return (
    <figure className="admin-chart">
      <figcaption>{title}</figcaption>
      {!rows.length ? (
        <p>No observed records in this date window.</p>
      ) : (
        <div>
          {rows.map((r, i) => (
            <div className="admin-trend-row" key={i}>
              <span>{String(r.bucket)}</span>
              <span
                className="admin-bar"
                style={{ width: `${(Number(r[field] ?? 0) / maximum) * 65}%` }}
              />
              <strong>{String(r[field] ?? 0)}</strong>
            </div>
          ))}
        </div>
      )}
    </figure>
  );
}
export function AdminControlCenter() {
  const [session, setSession] = useState<Session | null>(null),
    [denied, setDenied] = useState(""),
    [section, setSection] = useState("overview"),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [data, setData] = useState<PageData>({ items: [], total: 0, pageSize: 50 }),
    [page, setPage] = useState(1),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [start, setStart] = useState(() =>
      new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
    ),
    [end, setEnd] = useState(() => new Date().toISOString().slice(0, 10)),
    [timezone, setTimezone] = useState("Asia/Calcutta"),
    [grain, setGrain] = useState("day"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [providerCheck, setProviderCheck] = useState(""),
    [busy, setBusy] = useState(false),
    [factors, setFactors] = useState<
      { id: string; status: string; friendlyName: string }[]
    >([]),
    [factor, setFactor] = useState(""),
    [qr, setQr] = useState(""),
    [code, setCode] = useState(""),
    [retention, setRetention] = useState<Record<string, unknown> | null>(null),
    [provider, setProvider] = useState("nvidia"),
    [settings, setSettings] = useState({ ...defaults }),
    [apiKey, setApiKey] = useState(""),
    [revoke, setRevoke] = useState(false),
    [providerConfirm, setProviderConfirm] = useState(false),
    [account, setAccount] = useState(""),
    [accountAction, setAccountAction] = useState("suspend"),
    [accountConfirm, setAccountConfirm] = useState(""),
    [format, setFormat] = useState("CSV"),
    [referrals, setReferrals] = useState<PageData>({
      items: [],
      total: 0,
      pageSize: 50,
    });
  const windowQuery = new URLSearchParams({
    start,
    end,
    timezone,
    grain,
  }).toString();
  const loadSession = useCallback(async () => {
    try {
      const s = await request<Session>("/api/admin/session");
      setSession(s);
      setDenied("");
      if (s.mfaRequired) {
        const r = await request<{ factors: typeof factors }>("/api/admin/mfa");
        setFactors(r.factors);
        if (r.factors[0]) setFactor(r.factors[0].id);
      }
    } catch (e) {
      setDenied((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void loadSession();
  }, [loadSession]);
  const load = useCallback(async () => {
    if (!session || session.mfaRequired) return;
    setBusy(true);
    setError("");
    try {
      if (
        ["overview", "visitors", "usage", "health", "reports"].includes(section)
      ) {
        setSnapshot(
          await request<Snapshot>("/api/admin/overview?" + windowQuery),
        );
        if (section === "visitors") {
          const [p, r] = await Promise.all([
            request<PageData>(
              `/api/admin/data/pages?${windowQuery}&page=${page}`,
            ),
            request<PageData>(
              `/api/admin/data/referrals?${windowQuery}&page=${page}`,
            ),
          ]);
          setData(p);
          setReferrals(r);
        }
      } else if (section === "retention")
        setRetention(await request("/api/admin/retention"));
      else {
        const r = await request<PageData>(
          `/api/admin/data/${section}?${windowQuery}&${new URLSearchParams({ page: String(page), q: query, status })}`,
        );
        setData(r);
        if (section === "providers")
          setSettings({
            ...defaults,
            ...(r.items.find((v) => v.id === provider)?.settings as object),
          });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [session, section, windowQuery, page, query, status, provider]);
  useEffect(() => {
    void load();
  }, [load]);
  async function act(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
      setNotice(message);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function table(p: PageData) {
    const fields = [...new Set(p.items.flatMap(Object.keys))];
    return (
      <div className="bulk-table-wrap">
        <table>
          <caption>
            {p.total} observed records · page {page}
          </caption>
          <thead>
            <tr>
              {fields.map((f) => (
                <th key={f}>{f.replaceAll("_", " ")}</th>
              ))}
              {section === "events" && <th>Resolution</th>}
            </tr>
          </thead>
          <tbody>
            {p.items.map((row, i) => (
              <tr key={String(row.id ?? row.user_id ?? i)}>
                {fields.map((f) => (
                  <td key={f}>{value(row[f])}</td>
                ))}
                {section === "events" && (
                  <td>
                    <button
                      disabled={busy || row.resolved === true}
                      onClick={() =>
                        act(
                          () =>
                            request(
                              "/api/admin/events/" + row.id + "/resolve",
                              { confirm: true },
                              "POST",
                            ),
                          "Event marked resolved",
                        )
                      }
                    >
                      Mark resolved
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!p.items.length && <p>No observed records match this view.</p>}
      </div>
    );
  }
  const dateFilters = (
    <div className="bulk-controls">
      <label>
        Admin start date
        <input
          type="date"
          value={start}
          onChange={(e) => {
            setStart(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <label>
        Admin end date
        <input
          type="date"
          value={end}
          onChange={(e) => {
            setEnd(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <label>
        Reporting timezone
        <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
          <option>Asia/Calcutta</option>
          <option>UTC</option>
          <option>America/New_York</option>
        </select>
      </label>
      <label>
        Report grouping
        <select value={grain} onChange={(e) => setGrain(e.target.value)}>
          <option value="day">Day</option>
          <option value="week">Week</option>
          <option value="month">Month</option>
        </select>
      </label>
      <button disabled={busy} onClick={() => void load()}>
        Refresh observations
      </button>
    </div>
  );
  if (denied)
    return (
      <div className="platform-admin listing-shell bulk-shell">
        <section className="panel bulk-section">
          <h1>SellerPiece Administration</h1>
          <h2>Owner sign-in required</h2>
          <p role="alert">{denied}</p>
          <p>
            Seller workspace admins do not receive platform-owner permissions.
          </p>
          <a href="/login">Sign in</a> · <a href="/app">Seller workspace</a>
        </section>
      </div>
    );
  if (!session)
    return (
      <div className="platform-admin">
        <p role="status">Checking platform-owner authorization…</p>
      </div>
    );
  if (session.mfaRequired)
    return (
      <div className="platform-admin listing-shell bulk-shell">
        <section className="panel bulk-section">
          <h1>Protect platform administration</h1>
          <p>
            Owner identity verified. Complete an authenticator challenge before
            accessing platform data.
          </p>
          {error && <p role="alert">{error}</p>}
          <button
            disabled={busy}
            onClick={() =>
              act(async () => {
                const r = await request<{ factorId: string; qr: string }>(
                  "/api/admin/mfa/enroll",
                  { confirm: "ENROLL AUTHENTICATOR" },
                  "POST",
                );
                setFactor(r.factorId);
                setQr(r.qr);
              }, "Scan the QR code in your authenticator, then verify a code.")
            }
          >
            Enroll authenticator
          </button>
          {qr && (
            <img
              className="admin-qr"
              alt="Scan this private authenticator enrollment code"
              src={
                qr.startsWith("data:image/")
                  ? qr
                  : "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr)
              }
            />
          )}
          <label>
            Authenticator factor
            <select value={factor} onChange={(e) => setFactor(e.target.value)}>
              <option value="">Choose a factor</option>
              {factors.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.friendlyName ?? f.id} · {f.status}
                </option>
              ))}
              {factor && !factors.some((f) => f.id === factor) && (
                <option value={factor}>New authenticator</option>
              )}
            </select>
          </label>
          <label>
            Authenticator code
            <input
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={6}
            />
          </label>
          <button
            disabled={busy || code.length !== 6 || !factor}
            onClick={() =>
              act(async () => {
                await request(
                  "/api/admin/mfa/verify",
                  { factorId: factor, code },
                  "POST",
                );
                setCode("");
                setQr("");
                await loadSession();
              }, "Authenticator verified")
            }
          >
            Verify authenticator
          </button>
          <a href="/app">Back to seller workspace</a>
        </section>
      </div>
    );
  return (
    <div className="platform-admin listing-shell bulk-shell">
      <header className="admin-header">
        <div>
          <span className="listing-eyebrow">PLATFORM OWNER · MFA VERIFIED</span>
          <h1>SellerPiece Control Center</h1>
          <p>
            Operational metadata and observed usage. Customer financial records
            and credentials are excluded.
          </p>
        </div>
        <a href="/app">Seller workspace ↗</a>
      </header>
      <div className="admin-layout">
        <nav aria-label="Platform administration">
          {sections.map(([label, key]) => (
            <button
              key={key}
              aria-current={section === key ? "page" : undefined}
              onClick={() => {
                setSection(key);
                setPage(1);
                setQuery("");
                setStatus("");
                setError("");
                setNotice("");
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        <main>
          <h2>{sections.find(([, key]) => key === section)?.[0]}</h2>
          {dateFilters}
          {busy && <p role="status">Loading observed platform data…</p>}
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
          {section === "overview" && snapshot && (
            <>
              <p>
                As of {snapshot.asOf} · Collection observed since{" "}
                {snapshot.observedFrom ?? "no events yet"}. Historical
                login/visitor data is not inferred.
              </p>
              <h3>User growth and authenticated activity</h3>
              <Metrics data={snapshot.users} />
              <h3>Platform operations</h3>
              <Metrics data={snapshot.platform} />
              <Trend
                title="Registrations"
                rows={snapshot.registrationTrend}
                field="registrations"
              />
              <Trend
                title="Observed active accounts"
                rows={snapshot.activeTrend}
                field="active"
              />
            </>
          )}
          {section === "visitors" && snapshot && (
            <>
              <p>
                Public marketing traffic is counted only after consent.
                Returning visitors use the same retained browser identifier;
                these are not unique people.
              </p>
              <Metrics data={snapshot.traffic} />
              <Trend
                title="Daily visitor trend"
                rows={snapshot.visitorTrend}
                field="visitors"
              />
              <Trend
                title="Consented signup conversions"
                rows={snapshot.conversionTrend}
                field="signups"
              />
              <h3>Popular pages and session landings</h3>
              {table(data)}
              <h3>Referral sources</h3>
              {table(referrals)}
            </>
          )}
          {section === "usage" && snapshot && (
            <>
              <h3>Observed application API activity</h3>
              <Metrics data={snapshot.api} />
              <p>{snapshot.telemetry}</p>
              <h3>Provider observations</h3>
              <Metrics data={snapshot.providerUsage} />
              <p>
                AI request details and quotas are in AI Providers. Provider
                billing access is not configured; estimated costs are not
                invoices.
              </p>
            </>
          )}
          {section === "health" && snapshot && (
            <>
              <Metrics
                data={{
                  ...snapshot.database,
                  requestLatencyMs: snapshot.requestLatencyMs,
                  deployment: snapshot.deployment,
                  lastSuccessfulProcessing: snapshot.lastSuccessfulProcessing,
                }}
              />
              <h3>Dispatcher heartbeat</h3>
              {snapshot.worker ? (
                <Metrics data={snapshot.worker} />
              ) : (
                <p>
                  No successful Cron/dispatcher execution has been observed.
                  Deployment and scheduling remain inactive.
                </p>
              )}
              <p>
                Amazon authorization:{" "}
                {snapshot.amazonAuthorizationVerified
                  ? "independently verified"
                  : "pending"}
                . Live Amazon writes remain disabled.
              </p>
            </>
          )}
          {section === "retention" && retention && (
            <>
              <Metrics data={retention} />
              <p>
                Preview only. No seller data, unresolved feed, audit record or
                source file is deleted automatically.
              </p>
            </>
          )}
          {![
            "overview",
            "visitors",
            "usage",
            "health",
            "reports",
            "retention",
          ].includes(section) && (
            <>
              <div className="bulk-controls">
                <label>
                  Admin search
                  <input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <label>
                  Admin status filter
                  <input
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
              </div>
              {table(data)}
            </>
          )}
          {section === "users" && (
            <section className="panel bulk-section">
              <h3>Controlled account action</h3>
              <p>
                Account suspension blocks seller data access. Self-actions and
                changes to platform-owner accounts are rejected.
              </p>
              <div className="bulk-controls">
                <label>
                  Target account UUID
                  <input
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                  />
                </label>
                <label>
                  Account action
                  <select
                    value={accountAction}
                    onChange={(e) => setAccountAction(e.target.value)}
                  >
                    <option value="suspend">Suspend</option>
                    <option value="restore">Restore</option>
                  </select>
                </label>
                <label>
                  Exact action confirmation
                  <input
                    value={accountConfirm}
                    onChange={(e) => setAccountConfirm(e.target.value)}
                    placeholder={accountAction.toUpperCase() + " " + account}
                  />
                </label>
              </div>
              <button
                disabled={
                  busy ||
                  !account ||
                  accountConfirm !== accountAction.toUpperCase() + " " + account
                }
                onClick={() =>
                  act(
                    () =>
                      request(
                        "/api/admin/users/" + account + "/action",
                        { action: accountAction, confirmation: accountConfirm },
                        "POST",
                      ),
                    "Audited account action completed",
                  )
                }
              >
                Apply account action
              </button>
              <p>
                Billing plans: not configured. Customer impersonation is
                unavailable.
              </p>
            </section>
          )}
          {section === "providers" && (
            <section className="panel bulk-section">
              <h3>Provider configuration</h3>
              <AiAdminControls />
              {providerCheck && <p role="status">{providerCheck}</p>}
              <p>
                Credentials are encrypted on the server. A saved configuration
                does not establish availability, model capability or account
                billing access.
              </p>
              <div className="bulk-controls">
                <label>
                  Provider
                  <select
                    value={provider}
                    onChange={(e) => {
                      setProvider(e.target.value);
                      const existing = data.items.find(
                        (v) => v.id === e.target.value,
                      );
                      setSettings({
                        ...defaults,
                        ...(existing?.settings as object),
                      });
                      setApiKey("");
                    }}
                  >
                    <option value="nvidia">
                      NVIDIA · planned primary text provider
                    </option>
                    <option value="groq">
                      Groq · model-dependent fast inference / vision
                    </option>
                  </select>
                </label>
                <label>
                  Model identifier
                  <input
                    value={settings.model}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, model: e.target.value }))
                    }
                  />
                </label>
                <label>
                  New provider API key
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                </label>
              </div>
              <div className="bulk-controls">
                <label>
                  Daily token limit
                  <input
                    type="number"
                    min={1}
                    value={settings.dailyTokenLimit}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        dailyTokenLimit: Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <label>
                  Maximum request tokens
                  <input
                    type="number"
                    min={1}
                    value={settings.maxRequestTokens}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        maxRequestTokens: Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <label>
                  Fallback priority
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={settings.priority}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        priority: Number(e.target.value),
                      }))
                    }
                  />
                </label>
              </div>
              <div className="bulk-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, enabled: e.target.checked }))
                    }
                  />
                  Enable configuration for future routing
                </label>
                {[
                  "listing_copy",
                  "keywords",
                  "analysis",
                  "assistant",
                  "vision",
                ].map((task) => (
                  <label key={task}>
                    <input
                      type="checkbox"
                      checked={settings.tasks.includes(task)}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          tasks: e.target.checked
                            ? [...s.tasks, task]
                            : s.tasks.filter((t) => t !== task),
                        }))
                      }
                    />
                    {task}
                  </label>
                ))}
              </div>
              <p>
                Vision support depends on a verified model. Task preferences do
                not enable inference.
              </p>
              <div className="bulk-controls">
                <label>
                  Estimated input price / million tokens
                  <input
                    type="number"
                    min={0}
                    step="0.0001"
                    value={settings.estimatedInputPricePerMillion ?? ""}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        estimatedInputPricePerMillion:
                          e.target.value === "" ? null : Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <label>
                  Estimated output price / million tokens
                  <input
                    type="number"
                    min={0}
                    step="0.0001"
                    value={settings.estimatedOutputPricePerMillion ?? ""}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        estimatedOutputPricePerMillion:
                          e.target.value === "" ? null : Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <label>
                  Estimate currency
                  <select
                    value={settings.currency ?? ""}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        currency: (e.target.value || null) as
                          "USD" | "INR" | null,
                      }))
                    }
                  >
                    <option value="">Unknown</option>
                    <option>USD</option>
                    <option>INR</option>
                  </select>
                </label>
                <label>
                  Pricing source
                  <input
                    value={settings.pricingSource}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        pricingSource: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>
              <div className="bulk-checks">
                <label>
                  <input
                    type="checkbox"
                    checked={revoke}
                    onChange={(e) => setRevoke(e.target.checked)}
                  />
                  Revoke stored credential
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={providerConfirm}
                    onChange={(e) => setProviderConfirm(e.target.checked)}
                  />
                  Confirm provider configuration change
                </label>
              </div>
              <button
                disabled={busy || !providerConfirm}
                onClick={() =>
                  act(async () => {
                    await request(
                      "/api/admin/providers/" + provider,
                      {
                        settings,
                        apiKey: apiKey || undefined,
                        revoke,
                        confirm: "SAVE PROVIDER CONFIGURATION",
                      },
                      "PUT",
                    );
                    setApiKey("");
                    setProviderConfirm(false);
                  }, "Configuration saved. Connection and inference availability are not assumed.")
                }
              >
                Save provider configuration
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  act(
                    () =>
                      request(
                        "/api/admin/providers/" + provider + "/check",
                        { confirm: "CHECK PROVIDER CONNECTION" },
                        "POST",
                      ).then((r) => setProviderCheck(JSON.stringify(r))),
                    "Provider check recorded; inference remains untested",
                  )
                }
              >
                Check provider connection
              </button>
            </section>
          )}
          {section === "reports" && (
            <section className="panel bulk-section">
              <p>
                Exports contain aggregate operational observations, with audit
                and export history. Scheduling is unavailable until a secure
                scheduler is explicitly deployed.
              </p>
              <label>
                Operational report format
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                >
                  <option>CSV</option>
                  <option>XLSX</option>
                  <option>PDF</option>
                </select>
              </label>
              <button
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await fetch("/api/admin/reports", {
                      method: "POST",
                      credentials: "same-origin",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        window: { start, end, timezone, grain },
                        format,
                      }),
                    });
                    if (!r.ok)
                      throw Error(
                        (await r.json()).error ?? "Report generation failed",
                      );
                    const blob = await r.blob(),
                      url = URL.createObjectURL(blob),
                      a = document.createElement("a");
                    a.href = url;
                    a.download =
                      "sellerpiece-operations." + format.toLowerCase();
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }, "Operational report generated and audited")
                }
              >
                Generate operational report
              </button>
            </section>
          )}
          {[
            "users",
            "organizations",
            "jobs",
            "events",
            "logins",
            "audit",
            "providers",
            "exports",
            "amazon",
            "visitors",
          ].includes(section) && (
            <div className="listing-pagination">
              <button
                disabled={page === 1 || busy}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous admin page
              </button>
              <span>Page {page} · 50 records per page</span>
              <button
                disabled={
                  page * 50 >=
                    Math.max(
                      data.total,
                      section === "visitors" ? referrals.total : 0,
                    ) || busy
                }
                onClick={() => setPage((p) => p + 1)}
              >
                Next admin page
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
