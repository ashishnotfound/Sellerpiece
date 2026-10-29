import { useCallback, useEffect, useState } from "react";
import { request } from "../api";
type Status = {
  configured: boolean;
  eligible: boolean;
  connected: boolean;
  marketplace?: string;
  verifiedAt?: string | null;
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
};
/** The browser never accepts or stores Amazon credentials. Every step is authorized again. */
export function OwnerAmazonConnection({
  onImported,
}: {
  onImported?: () => Promise<void>;
}) {
  const [status, setStatus] = useState<Status | null>(null),
    [run, setRun] = useState<Run | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [start, setStart] = useState(() =>
      new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10),
    ),
    [end, setEnd] = useState(() =>
      new Date(Date.now() - 86400000).toISOString().slice(0, 10),
    );
  const refresh = useCallback(async () => {
    const state = await request<Status>("/api/live/amazon/private/status");
    setStatus(state);
    const receipts = await request<{
      jobs: { id: string; checkpoint?: { version?: string } }[];
    }>("/api/live/amazon/status");
    const latest = receipts.jobs.find((j) => j.checkpoint?.version === "r40a");
    if (latest && state.eligible)
      setRun(await request<Run>("/api/live/amazon/private/sync/" + latest.id));
  }, []);
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
  }, [refresh]);
  async function perform(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Connect your Amazon account</h2>
      <p>
        Owner private application · read-only listings, inventory, orders and
        financial records. The public SellerPiece application is pending Amazon
        approval.
      </p>
      {!status ? (
        <p role="status">Checking connection…</p>
      ) : !status.configured ? (
        <p role="status">
          Private connection setup is pending. Configure the owner’s LWA
          credentials and self-authorized refresh token securely on the server.
          You can skip this step and connect later.
        </p>
      ) : (
        <>
          <p role="status">
            {status.connected
              ? `Listings access verified · ${status.marketplace}`
              : "Private configuration available; verify Amazon access to continue."}
            {status.verifiedAt &&
              ` · ${new Date(status.verifiedAt).toLocaleString()}`}
          </p>
          <button
            className="button primary"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                await request("/api/live/amazon/private/connect", {}, "POST");
                await refresh();
              })
            }
          >
            {busy
              ? "Please wait…"
              : status.connected
                ? "Recheck private connection"
                : "Verify private connection"}
          </button>
          {status.connected && (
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
                className="button"
                disabled={
                  busy || run?.status === "running" || run?.status === "queued"
                }
                onClick={() =>
                  void perform(async () => {
                    setRun(
                      await request<Run>(
                        "/api/live/amazon/private/sync",
                        { start, end },
                        "POST",
                      ),
                    );
                  })
                }
              >
                Start read-only import
              </button>
            </div>
          )}
        </>
      )}
      {run && (
        <div>
          <p role="status">
            Import: {run.status}
            {run.partial ? " · partial data; review warnings" : ""} ·{" "}
            {run.phase} · {run.pages} pages saved
          </p>
          {run.warnings.length > 0 && (
            <p role="alert">{run.warnings.join(". ")}</p>
          )}
          {["queued", "running"].includes(run.status) && (
            <>
              <p>
                Each Continue request imports one bounded page. Progress
                persists across refreshes. Amazon rate limits may require
                waiting until {new Date(run.readyAt).toLocaleTimeString()}. No
                background worker runs.
              </p>
              <button
                className="button"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    const result = await request<Run>(
                      `/api/live/amazon/private/sync/${run.id}/step`,
                      {},
                      "POST",
                    );
                    setRun({ ...run, ...result });
                    if (!result.waiting) await onImported?.();
                  })
                }
              >
                Continue import
              </button>
              <button
                className="button"
                disabled={busy}
                onClick={() =>
                  void perform(async () => {
                    setRun(
                      await request<Run>(
                        `/api/live/amazon/private/sync/${run.id}/cancel`,
                        {},
                        "POST",
                      ),
                    );
                  })
                }
              >
                Stop import
              </button>
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <p>
        Financial data can lag 48 hours. Missing costs, unavailable datasets and
        unmapped transactions need review; imports do not prove reconciled
        profit. Amazon writes, PPC spending and paid AI remain disabled.
      </p>
    </section>
  );
}
