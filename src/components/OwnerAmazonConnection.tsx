import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "../api";

type Status = {
  configured: boolean;
  eligible: boolean;
  connected: boolean;
  marketplace?: string;
  seller?: string;
  verifiedAt?: string | null;
  lastCompletedSync?: string | null;
};
type Run = {
  id: string;
  status: string;
  phase: string;
  pages: number;
  readyAt: string;
  warnings: string[];
  partial: boolean;
  waiting?: boolean;
  metrics?: {
    processed: number;
    apiCalls: number;
    retries: number;
    throttles: number;
  };
  startedAt?: string;
  finishedAt?: string;
};
const base = "/api/live/amazon/private";
const datasetNames = {
  listings: "Listings, SKUs and FBM availability",
  inventory: "FBA inventory (if applicable)",
  orders: "Orders and sales",
  finances: "Financial transactions and fees",
};
type Dataset = keyof typeof datasetNames;
const emptyCredentials = {
  clientId: "",
  clientSecret: "",
  refreshToken: "",
  sellerId: "",
  marketplace: "IN",
};
const activeRun = (run: Run | null) =>
  !!run && ["queued", "running"].includes(run.status);
const indiaDayAgo = (days: number) =>
  new Date(Date.now() + (330 - days * 1440) * 60000).toISOString().slice(0, 10);

/** Secrets exist only in current form state and HTTPS submission, never browser storage. */
export function OwnerAmazonConnection({
  onImported,
}: {
  onImported?: () => Promise<void>;
}) {
  const [status, setStatus] = useState<Status | null>(null),
    [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [setup, setSetup] = useState(false),
    [editing, setEditing] = useState(false),
    [disconnecting, setDisconnecting] = useState(false);
  const [credentials, setCredentials] = useState(emptyCredentials),
    [visible, setVisible] = useState<Record<string, boolean>>({});
  const [password, setPassword] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [auto, setAuto] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [datasets, setDatasets] = useState<Dataset[]>([
    "listings",
    "inventory",
    "orders",
    "finances",
  ]);
  const [start, setStart] = useState(() => indiaDayAgo(7));
  const [end, setEnd] = useState(() => indiaDayAgo(1));
  const imported = useRef(onImported);
  useEffect(() => {
    imported.current = onImported;
  }, [onImported]);
  const refresh = useCallback(async () => {
    const state = await request<Status>(base + "/status");
    setStatus(state);
    if (!state.eligible) return;
    setRun(await request<Run | null>(base + "/sync/latest"));
  }, []);
  const checkConnection = useCallback(() => {
    setError("");
    void refresh().catch(() =>
      setError("Amazon connection status is temporarily unavailable."),
    );
  }, [refresh]);
  useEffect(() => {
    checkConnection();
  }, [checkConnection]);
  const trackingRun = activeRun(run);
  useEffect(() => {
    if (!trackingRun) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [trackingRun]);
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  const runId = run?.id;
  useEffect(() => {
    if (!auto || !runId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = async () => {
      const current = runRef.current;
      if (stopped || !activeRun(current) || !current) return;
      const delay = Date.parse(current.readyAt) - Date.now();
      if (delay > 0) {
        timer = setTimeout(() => void step(), Math.min(delay + 100, 60000));
        return;
      }
      try {
        const receipt = await request<Partial<Run>>(
          base + `/sync/${current.id}/step`,
          {},
          "POST",
        );
        if (stopped) return;
        const next = { ...current, ...receipt };
        runRef.current = next;
        setRun(next);
        if (!receipt.waiting) await imported.current?.();
        if (!activeRun(next)) {
          setAuto(false);
          return;
        }
        timer = setTimeout(() => void step(), 1000);
      } catch (e) {
        if (!stopped) {
          setAuto(false);
          setError((e as Error).message);
        }
      }
    };
    void step();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [auto, runId]);
  async function perform(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const waitSeconds = run
    ? Math.max(0, Math.ceil((Date.parse(run.readyAt) - now) / 1000))
    : 0;
  const clearSecrets = () => {
    setCredentials(emptyCredentials);
    setPassword("");
    setVisible({});
    setConfirmed(false);
  };
  const stage = setup
    ? 1
    : status?.lastCompletedSync
      ? 4
      : status?.connected
        ? 3
        : 0;
  return (
    <section className="panel amazon-wizard">
      <h2>Connect your Amazon account</h2>
      <p>
        Private SP-API Connection · restricted to the platform owner’s own
        seller organization. All Amazon operations are read-only.
      </p>
      <p>
        Public Amazon Connection is unavailable until SellerPiece’s public
        application is approved.
      </p>
      {!status ? (
        !error && <p role="status">Checking connection…</p>
      ) : !status.eligible ? (
        <p role="status">
          Private connection setup is pending or restricted to its configured
          owner workspace. Other users cannot enter the owner’s private
          credentials. You can skip this step and connect later.
        </p>
      ) : (
        <>
          <ol
            className="amazon-steps sp-connection-stages"
            aria-label="Amazon connection stages"
          >
            {[
              "Private connection",
              "Credentials",
              "Verification",
              "Initial synchronization",
            ].map((label, index) => (
              <li
                key={label}
                aria-current={stage === index ? "step" : undefined}
                data-complete={index < stage || undefined}
              >
                <span aria-hidden="true">{index + 1}</span>
                {label}
              </li>
            ))}
          </ol>
          <div className="sp-connection-summary">
            <p role="status">
              {status.connected
                ? `Amazon account connected · ${status.marketplace} · Seller ${status.seller ?? "verified"}`
                : "No verified Amazon connection saved."}
            </p>
            <dl>
              <div>
                <dt>Last successful verification</dt>
                <dd>
                  {status.verifiedAt ? (
                    <time dateTime={status.verifiedAt}>
                      {new Date(status.verifiedAt).toLocaleString()}
                    </time>
                  ) : (
                    "No recorded verification"
                  )}
                </dd>
              </div>
              <div>
                <dt>Last completed synchronization</dt>
                <dd>
                  {status.lastCompletedSync ? (
                    <time dateTime={status.lastCompletedSync}>
                      {new Date(status.lastCompletedSync).toLocaleString()}
                    </time>
                  ) : (
                    "Not completed yet"
                  )}
                </dd>
              </div>
            </dl>
          </div>
          <div className="actions">
            {!status.connected && !setup && (
              <button
                className="button primary"
                onClick={() => {
                  clearSecrets();
                  setSetup(true);
                }}
              >
                Connect Account
              </button>
            )}
            {status.connected && (
              <>
                <button
                  className="button"
                  disabled={busy || auto}
                  onClick={() =>
                    void perform(async () => {
                      await request(base + "/test", {}, "POST");
                      setNotice(
                        "Listings access verified. Other dataset permissions are checked during sync.",
                      );
                      await refresh();
                    })
                  }
                >
                  Test Connection
                </button>
                <button
                  className="button"
                  disabled={busy || auto}
                  onClick={() => {
                    clearSecrets();
                    setEditing(true);
                    setSetup(true);
                    setDisconnecting(false);
                  }}
                >
                  Update Credentials
                </button>
                <button
                  className="button"
                  disabled={busy || auto}
                  onClick={() => {
                    clearSecrets();
                    setDisconnecting(true);
                    setSetup(false);
                  }}
                >
                  Disconnect
                </button>
              </>
            )}
            <button
              className="button"
              disabled={busy || auto}
              onClick={() => void perform(refresh)}
            >
              Refresh Status
            </button>
          </div>
          {setup && (
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                void perform(async () => {
                  const body = {
                    ...credentials,
                    ...(editing ? { confirm: confirmed, password } : {}),
                  };
                  clearSecrets();
                  await request(base + "/credentials", body, "POST");
                  setSetup(false);
                  setEditing(false);
                  setNotice(
                    "Amazon account connected. Choose datasets and start the initial sync.",
                  );
                  await refresh();
                });
              }}
            >
              <h3>
                {editing
                  ? "Replace private credentials"
                  : "Enter your authorized private application credentials"}
              </h3>
              <p>
                Self-authorize your private application in Amazon first.
                SellerPiece cannot create Amazon permissions. Never enter your
                Seller Central password or AWS keys.
              </p>
              <a
                href="https://developer-docs.amazon.com/sp-api/docs/self-authorization"
                target="_blank"
                rel="noreferrer"
              >
                Amazon’s official self-authorization guide
              </a>
              <div className="amazon-fields">
                {(
                  [
                    ["clientId", "LWA Client ID", false],
                    ["clientSecret", "LWA Client Secret", true],
                    ["refreshToken", "Self-authorized LWA Refresh Token", true],
                    ["sellerId", "Amazon Seller ID / Merchant Token", false],
                  ] as const
                ).map(([key, label, secret]) => (
                  <label key={key}>
                    {label}
                    <input
                      required
                      name={key}
                      aria-label={label}
                      autoComplete="off"
                      spellCheck={false}
                      autoCapitalize="none"
                      type={secret && !visible[key] ? "password" : "text"}
                      maxLength={
                        key === "sellerId"
                          ? 32
                          : key === "clientId"
                            ? 256
                            : 8192
                      }
                      value={credentials[key]}
                      onChange={(e) =>
                        setCredentials((c) => ({ ...c, [key]: e.target.value }))
                      }
                    />
                    {secret && (
                      <button
                        type="button"
                        className="button"
                        aria-label={`${visible[key] ? "Hide" : "Show"} ${label}`}
                        onClick={() =>
                          setVisible((v) => ({ ...v, [key]: !v[key] }))
                        }
                      >
                        {visible[key] ? "Hide" : "Show"}
                      </button>
                    )}
                  </label>
                ))}
                <label>
                  Marketplace
                  <select
                    value={credentials.marketplace}
                    onChange={(e) =>
                      setCredentials((c) => ({
                        ...c,
                        marketplace: e.target.value,
                      }))
                    }
                  >
                    <option value="IN">
                      Amazon India · Europe SP-API region
                    </option>
                    <option value="US">
                      Amazon United States · North America SP-API region
                    </option>
                  </select>
                </label>
              </div>
              <p>
                Credentials are sent only to SellerPiece over HTTPS, encrypted
                on the server and never shown again. These inputs are cleared
                after submission.
              </p>
              {editing && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      required
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />{" "}
                    Replace the saved connection and stop its in-progress
                    imports.
                  </label>
                  <label>
                    Confirm your SellerPiece password
                    <input
                      required
                      type="password"
                      autoComplete="current-password"
                      maxLength={512}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                </>
              )}
              <div className="actions">
                <button className="button primary" disabled={busy}>
                  {busy ? "Verifying with Amazon…" : "Verify & Connect"}
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    clearSecrets();
                    setSetup(false);
                    setEditing(false);
                  }}
                >
                  Cancel setup
                </button>
              </div>
            </form>
          )}
          {disconnecting && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void perform(async () => {
                  const body = { confirm: confirmed, password };
                  clearSecrets();
                  setAuto(false);
                  await request(base + "/disconnect", body, "POST");
                  setDisconnecting(false);
                  setNotice(
                    "Local credentials removed. Revoke the application separately in Amazon if required.",
                  );
                  await refresh();
                });
              }}
            >
              <p>
                Disconnect removes local credentials and stops imports. It does
                not revoke the application in Amazon or erase imported business
                records.
              </p>
              <label>
                <input
                  required
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />{" "}
                Confirm disconnect
              </label>
              <label>
                Confirm your SellerPiece password
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={512}
                />
              </label>
              <button className="button" disabled={busy}>
                Confirm Disconnect
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  clearSecrets();
                  setDisconnecting(false);
                }}
              >
                Keep connection
              </button>
            </form>
          )}
          {status.connected && !setup && !disconnecting && (
            <div>
              <h3>Initial synchronization</h3>
              <fieldset disabled={busy || activeRun(run)}>
                <legend>Available read datasets</legend>
                {(Object.keys(datasetNames) as Dataset[]).map((key) => (
                  <label className="amazon-dataset" key={key}>
                    <input
                      type="checkbox"
                      checked={datasets.includes(key)}
                      onChange={(e) =>
                        setDatasets((values) =>
                          e.target.checked
                            ? [...values, key]
                            : values.filter((value) => value !== key),
                        )
                      }
                    />
                    {datasetNames[key]}
                  </label>
                ))}
              </fieldset>
              <p>
                Listings include merchant DEFAULT availability, available prices
                and details. DEFAULT does not prove Easy Ship enrollment. FBA
                quantities remain separate. Reporting records are limited to
                these supported source records; no Reports API backfill is
                offered by this bounded importer.
              </p>
              <div className="local-filters">
                <label>
                  Import from
                  <input
                    type="date"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label>
                  Import through
                  <input
                    type="date"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
                <button
                  className="button primary"
                  disabled={busy || activeRun(run) || !datasets.length}
                  onClick={() =>
                    void perform(async () => {
                      const next = await request<Run>(
                        base + "/sync",
                        { start, end, datasets },
                        "POST",
                      );
                      runRef.current = next;
                      setRun(next);
                      setAuto(true);
                    })
                  }
                >
                  Start initial sync
                </button>
              </div>
              <p>
                Choose up to seven completed India days for the first orders and
                finances canary. Listings and inventory are current snapshots,
                independent of that historical window.
              </p>
            </div>
          )}
        </>
      )}
      {run && (
        <div className="amazon-progress" aria-live="polite">
          <h3>
            Import: {run.status}
            {run.partial ? " · partial data" : ""}
          </h3>
          <p>
            Current stage: {datasetNames[run.phase as Dataset] ?? run.phase} ·{" "}
            {run.pages} pages saved
          </p>
          {run.metrics && (
            <p>
              {run.metrics.processed} record operations committed ·{" "}
              {run.metrics.apiCalls} SP-API reads · {run.metrics.retries}{" "}
              retries · {run.metrics.throttles} throttling events
            </p>
          )}
          {activeRun(run) && (
            <>
              <progress aria-label="Amazon import progress" />
              <p>
                {auto
                  ? "Syncing while this page stays open."
                  : "Paused. Resume to continue from saved progress."}{" "}
                {waitSeconds > 0
                  ? `Amazon wait: ${waitSeconds} seconds until the next permitted request.`
                  : "Next request is eligible."}
              </p>
              <p>
                Amazon has not supplied a complete record total, so a reliable
                completion estimate is unavailable. Closing this page pauses
                further requests; a request already in flight may finish.
              </p>
              <button
                className="button"
                disabled={busy || !status?.connected}
                onClick={() => setAuto((v) => !v)}
              >
                {auto ? "Pause sync" : "Resume sync"}
              </button>
              <button
                className="button"
                disabled={busy}
                onClick={() => {
                  setAuto(false);
                  void perform(async () => {
                    setRun(
                      await request<Run>(
                        base + `/sync/${run.id}/cancel`,
                        {},
                        "POST",
                      ),
                    );
                  });
                }}
              >
                Cancel import
              </button>
            </>
          )}
          {run.startedAt && (
            <p>Started: {new Date(run.startedAt).toLocaleString()}</p>
          )}
          {run.finishedAt && (
            <p>Finished: {new Date(run.finishedAt).toLocaleString()}</p>
          )}
          {!!run.warnings?.length && (
            <p role="alert">{run.warnings.join(". ")}</p>
          )}
          {run.status === "failed" && (
            <p>
              Import stopped. Committed records remain available. Review the
              connection and start a new bounded import; duplicates are
              prevented by existing source keys.
            </p>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <div role="alert" className="sp-connection-failure">
          <p>
            {error === "Request failed"
              ? "SellerPiece could not complete this request."
              : error}
          </p>
          {error === "Amazon connection status is temporarily unavailable." && (
            <button
              type="button"
              className="site-button"
              onClick={checkConnection}
            >
              Check connection status again
            </button>
          )}
        </div>
      )}
      <p>
        Financial data can lag 48 hours. Missing costs, unavailable datasets and
        unmapped transactions need review; imports do not prove reconciled
        profit. Amazon writes, PPC spending and paid AI remain disabled.
      </p>
    </section>
  );
}
