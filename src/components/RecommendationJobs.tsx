import { useEffect, useRef, useState } from "react";
import { request } from "../api";
import { useWorkspace } from "../context";
import type { JobProgress } from "../../server/recommendation-worker";
import type { JobReview } from "../../server/recommendation-review";
import { money } from "../domain/finance";

const endpoint = "/api/live/automation/v3/jobs";
const activeStates: JobProgress["state"][] = [
  "queued",
  "processing",
  "retry_wait",
];
const jobFailure: Record<string, string> = {
  contention:
    "Inputs changed while processing. Revalidate before trying again.",
  transient: "The processing service was temporarily unavailable.",
  stopped: "The emergency stop interrupted processing.",
  unauthorized: "The worker no longer has permission to continue this job.",
  invalid_inputs: "Some inputs no longer pass recommendation checks.",
};

export function RecommendationJobs({ selected }: { selected: string[] }) {
  const { workspace, save, busy, stopping, refreshForReview } = useWorkspace();
  const [review, setReview] = useState<JobReview | null>(null);
  const inspection = useRef(0);
  const reviewEpoch = useRef(0);
  const [operations, setOperations] = useState<{
    durable: Record<string, number | boolean>;
    processLocal: { requests: number; failures: number };
  } | null>(null);
  const [jobs, setJobs] = useState<JobProgress[]>([]);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [results, setResults] = useState<{
    id: string;
    checkpoint: number;
    totalCheckpoints: number;
    receipt: {
      changes: {
        kind: string;
        data: {
          entityId: string;
          status: string;
          reason: string;
          rejection?: string;
        };
      }[];
    };
  } | null>(null);
  const scope = {
    tenantId: workspace.tenantId,
    actorId: workspace.automationV3!.actorId!,
  };
  const inspectionKey =
    "sellerpiece:job-inspection:" + scope.tenantId + ":" + scope.actorId;
  useEffect(() => {
    let active = true;
    try {
      const saved = JSON.parse(
        sessionStorage.getItem(inspectionKey) ?? "null",
      ) as { id?: string; checkpoint?: number; review?: boolean } | null;
      if (
        saved &&
        typeof saved.id === "string" &&
        /^[0-9a-f-]{36}$/i.test(saved.id) &&
        Number.isInteger(saved.checkpoint) &&
        saved.checkpoint! >= 0 &&
        saved.checkpoint! <= 7499
      ) {
        void (async () => {
          const restored = await inspect(
            saved.id!,
            saved.checkpoint!,
            !!saved.review,
          );
          if (active && saved.review && restored) await checkCurrent(restored);
        })();
      }
    } catch {
      /* Stored IDs are optional; current server state remains authoritative. */
    }
    return () => {
      active = false;
      inspection.current++;
      reviewEpoch.current++;
    };
  }, [inspectionKey]);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const rows = await request<JobProgress[]>(endpoint, undefined, "GET", {
          tenantId: workspace.tenantId,
          actorId: workspace.automationV3!.actorId!,
        });
        if (!active) return;
        setJobs(rows);
        setJobsLoaded(true);
        setError("");
        if (rows.some((j) => activeStates.includes(j.state)))
          timer = setTimeout(() => void poll(), document.hidden ? 15000 : 2000);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [workspace.tenantId, workspace.automationV3?.actorId, refresh]);
  async function submit() {
    setPending(true);
    setError("");
    try {
      const ids = [...selected].sort();
      const digest = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(JSON.stringify(ids)),
          ),
        ),
      )
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const storageKey =
        "sellerpiece:recommendation-request:" +
        scope.tenantId +
        ":" +
        scope.actorId +
        ":" +
        digest;
      const key = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      await request<JobProgress>(
        endpoint,
        { key, productIds: ids, semantics: "independent_batches" },
        "POST",
        scope,
      );
      sessionStorage.removeItem(storageKey);
      setRefresh((n) => n + 1);
      setConfirmed(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function cancel(id: string) {
    setPending(true);
    try {
      await request(endpoint + "/" + id + "/cancel", {}, "POST", scope);
      setRefresh((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function retry(id: string) {
    setPending(true);
    try {
      const storageKey =
        "sellerpiece:recommendation-retry:" +
        scope.tenantId +
        ":" +
        scope.actorId +
        ":" +
        id;
      const key = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      await request(endpoint + "/" + id + "/retry", { key }, "POST", scope);
      sessionStorage.removeItem(storageKey);
      setRefresh((n) => n + 1);
      setConfirmed(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  async function inspect(id: string, checkpoint = 0, restoreReview = false) {
    const epoch = ++inspection.current;
    reviewEpoch.current++;
    setReview(null);
    setResults(null);
    try {
      sessionStorage.setItem(
        inspectionKey,
        JSON.stringify({ id, checkpoint, review: restoreReview }),
      );
    } catch {
      /* Optional navigation IDs only. */
    }
    try {
      const next = await request<NonNullable<typeof results>>(
        endpoint + "/" + id + "/results?checkpoint=" + checkpoint,
        undefined,
        "GET",
        scope,
      );
      if (inspection.current === epoch) {
        setResults(next);
        return next;
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function checkCurrent(
    target: Pick<
      NonNullable<typeof results>,
      "id" | "checkpoint"
    > | null = results,
  ) {
    if (!target) return;
    try {
      sessionStorage.setItem(
        inspectionKey,
        JSON.stringify({
          id: target.id,
          checkpoint: target.checkpoint,
          review: true,
        }),
      );
    } catch {
      /* Optional navigation IDs only. */
    }
    const epoch = inspection.current;
    const attempt = ++reviewEpoch.current;
    try {
      const next = await request<JobReview>(
        endpoint + "/" + target.id + "/review?checkpoint=" + target.checkpoint,
        undefined,
        "GET",
        scope,
      );
      if (inspection.current === epoch && reviewEpoch.current === attempt)
        setReview(next);
    } catch (e) {
      if (inspection.current === epoch) setError((e as Error).message);
    }
  }
  async function regenerate(row: JobReview["rows"][number]) {
    if (!results) return;
    setPending(true);
    reviewEpoch.current++;
    setError("");
    const storageKey =
      "sellerpiece:job-regeneration:" +
      scope.tenantId +
      ":" +
      scope.actorId +
      ":" +
      results.id +
      ":" +
      row.savedProposalId;
    try {
      const eventId = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      sessionStorage.setItem(storageKey, eventId);
      if (
        await save("automation/job-regenerate", {
          jobId: results.id,
          checkpoint: results.checkpoint,
          proposalId: row.savedProposalId,
          eventId,
        })
      ) {
        sessionStorage.removeItem(storageKey);
        await checkCurrent();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Regeneration could not start");
    } finally {
      setPending(false);
    }
  }
  async function decide(row: JobReview["rows"][number], approve: boolean) {
    if (!row.current) return;
    setPending(true);
    try {
      if (await refreshForReview())
        await save(
          "automation/actions",
          approve
            ? { type: "approve", proposalIds: [row.current.id], confirm: true }
            : { type: "reject", proposalId: row.current.id },
          "POST",
          row.current,
        );
      await checkCurrent();
    } finally {
      setPending(false);
    }
  }
  async function inspectOperations() {
    try {
      setOperations(
        await request(endpoint + "/operations", undefined, "GET", scope),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function archive() {
    setPending(true);
    try {
      await request(endpoint + "/maintenance", {}, "POST", scope);
      setRefresh((n) => n + 1);
      await inspectOperations();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      className="sp-job-workspace"
      aria-label="Background recommendation jobs"
    >
      <div className="sp-job-toolbar">
        <h3>Job activity</h3>
        <div className="actions">
          <button
            className="button"
            disabled={pending}
            onClick={() => setRefresh((n) => n + 1)}
          >
            Refresh jobs
          </button>
          <button className="button" onClick={() => void inspectOperations()}>
            Inspect queue operations
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {operations && (
        <section aria-label="Queue operations">
          <p>
            Durable state: {operations.durable.eligible} eligible ·{" "}
            {operations.durable.processing} processing ·{" "}
            {operations.durable.retryWait} awaiting retry ·{" "}
            {operations.durable.failed} failed ·{" "}
            {operations.durable.activeLeases} active leases ·{" "}
            {operations.durable.expiredLeases} expired leases
          </p>
          <p>
            Process-local diagnostics: {operations.processLocal.requests}{" "}
            observed requests · {operations.processLocal.failures} failures.
            These counters reset or may be evicted; they are separate from
            durable state.
          </p>
          <p>
            Archive only terminal job metadata older than 30 days. Saved
            identities/results remain; archived failures require fresh
            selection. Financial history is preserved.
          </p>
          <button
            className="button"
            disabled={pending || busy || !confirmed}
            onClick={() => void archive()}
          >
            Archive eligible job metadata
          </button>
        </section>
      )}
      <div className="sp-job-grid">
        <div className="sp-job-activity">
          {!jobsLoaded && !error && (
            <p role="status">Loading recommendation jobs…</p>
          )}
          {jobsLoaded && jobs.length === 0 && !error && (
            <p>
              No recent jobs. Processing requires an explicitly enabled
              development worker.
            </p>
          )}
          {(["Active jobs", "Job history"] as const).map((group) => {
            const members = jobs.filter(
              (job) =>
                activeStates.includes(job.state) === (group === "Active jobs"),
            );
            if (!members.length) return null;
            return (
              <section key={group} className="sp-job-lane" aria-label={group}>
                <h4>{group}</h4>
                <ul>
                  {members.map((j) => (
                    <li key={j.id} className="sp-job-record">
                      <div className="sp-job-state">
                        <strong data-job-state={j.state}>
                          {j.state.replaceAll("_", " ")}
                        </strong>
                        <span>
                          {j.processed}/{j.total} listings processed
                        </span>
                      </div>
                      {j.total > 0 && (
                        <progress
                          aria-label="Listings processed"
                          value={j.processed}
                          max={j.total}
                        />
                      )}
                      <p>
                        {j.recommended} recommended · {j.held} held
                      </p>
                      {j.failure && (
                        <p>
                          {jobFailure[j.failure] ??
                            j.failure.replaceAll("_", " ")}
                        </p>
                      )}
                      <div className="actions">
                        {j.checkpointCount > 0 && (
                          <button
                            className="button"
                            onClick={() => void inspect(j.id)}
                          >
                            View saved results
                          </button>
                        )}
                        {activeStates.includes(j.state) && (
                          <button
                            className="button"
                            disabled={pending}
                            onClick={() => void cancel(j.id)}
                          >
                            Cancel job
                          </button>
                        )}
                        {j.state === "failed" && (
                          <button
                            className="button"
                            disabled={pending || !confirmed}
                            onClick={() => void retry(j.id)}
                          >
                            Revalidate unfinished work
                          </button>
                        )}
                      </div>
                      {j.state === "completed" && (
                        <p>
                          Processing complete. Reload the workspace to inspect
                          current recommendations and approval checks. Held
                          listings require corrected inputs.
                        </p>
                      )}
                      {(j.state === "cancelled" || j.state === "failed") && (
                        <p>{j.processed} committed listings remain saved.</p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <div className="sp-job-queue-controls">
          <h4>Queue a new job</h4>
          <p>
            Select products in Products, then queue their recommendations here.
            Each batch commits independently; cancellation preserves completed
            batches. Recommendations still require manual approval. Amazon price
            updates remain disabled.
          </p>
          <p>{selected.length} selected listings</p>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{" "}
            I understand completed batches remain saved if this job stops.
          </label>
          <div className="actions">
            <button
              className="button primary"
              disabled={pending || !confirmed || selected.length === 0}
              onClick={() => void submit()}
            >
              Queue recommendations
            </button>
          </div>
        </div>
      </div>
      {results && (
        <section className="sp-job-results" aria-label="Saved job results">
          <h4>
            Saved batch {results.checkpoint + 1} of {results.totalCheckpoints}
          </h4>
          <p>
            Approval revalidates current inputs. Later changes or checkpoints
            can require regeneration.
          </p>
          <button
            className="button"
            disabled={pending || busy}
            onClick={() => void checkCurrent()}
          >
            Check current recommendations
          </button>
          {review && (
            <section aria-label="Current recommendation review">
              <p>
                Current inspection is a preview. Every approval revalidates at
                commit; Amazon writes remain disabled.
              </p>
              <ul>
                {review.rows.map((row) => (
                  <li key={row.savedProposalId}>
                    {row.productId} · {row.assessment} · {row.reason}
                    {row.current && (
                      <p>
                        {row.current.decision?.binding?.currency ? (
                          <>
                            Current proposal:{" "}
                            {money(
                              row.current.before,
                              row.current.decision.binding.currency,
                            )}{" "}
                            →{" "}
                            {money(
                              row.current.after,
                              row.current.decision.binding.currency,
                            )}{" "}
                            ({row.current.decision.binding.currency})
                          </>
                        ) : (
                          "Current proposal currency unavailable"
                        )}
                        {" · "}
                        {row.current.reason}
                      </p>
                    )}
                    <button
                      className="button"
                      disabled={pending || busy || stopping}
                      onClick={() => void regenerate(row)}
                    >
                      Regenerate this listing
                    </button>
                    {row.current?.status === "Recommended" && (
                      <>
                        <button
                          className="button"
                          disabled={
                            pending ||
                            busy ||
                            stopping ||
                            row.assessment !== "current" ||
                            !row.current.decision?.binding?.currency
                          }
                          onClick={() => void decide(row, true)}
                        >
                          Record individual approval
                        </button>
                        <button
                          className="button"
                          disabled={pending || busy || stopping}
                          onClick={() => void decide(row, false)}
                        >
                          Reject current recommendation
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ul>
            {results.receipt.changes
              .filter((c) => c.kind === "proposals")
              .map((c) => (
                <li key={c.data.entityId}>
                  {c.data.entityId} · {c.data.status} ·{" "}
                  {c.data.rejection ?? c.data.reason}
                </li>
              ))}
          </ul>
          <button
            className="button"
            disabled={results.checkpoint === 0}
            onClick={() => void inspect(results.id, results.checkpoint - 1)}
          >
            Previous saved batch
          </button>
          <button
            className="button"
            disabled={results.checkpoint + 1 === results.totalCheckpoints}
            onClick={() => void inspect(results.id, results.checkpoint + 1)}
          >
            Next saved batch
          </button>
        </section>
      )}
    </section>
  );
}
