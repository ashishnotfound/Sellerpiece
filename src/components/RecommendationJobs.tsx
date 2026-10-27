import { useEffect, useState } from "react";
import { request } from "../api";
import { useWorkspace } from "../context";
import type { JobProgress } from "../../server/recommendation-worker";

const endpoint = "/api/live/automation/v3/jobs";
export function RecommendationJobs({ selected }: { selected: string[] }) {
  const { workspace } = useWorkspace();
  const [jobs, setJobs] = useState<JobProgress[]>([]);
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
        setError("");
        if (
          rows.some((j) =>
            ["queued", "processing", "retry_wait"].includes(j.state),
          )
        )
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
  async function inspect(id: string, checkpoint = 0) {
    try {
      setResults(
        await request(
          endpoint + "/" + id + "/results?checkpoint=" + checkpoint,
          undefined,
          "GET",
          scope,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section aria-label="Background recommendation jobs">
      <h3>Background recommendations</h3>
      <p>
        Select products in Products, then queue their recommendations here. Each
        batch commits independently; cancellation preserves completed batches.
        Recommendations still require manual approval. Amazon price updates
        remain disabled.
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
        <button
          className="button"
          disabled={pending}
          onClick={() => setRefresh((n) => n + 1)}
        >
          Refresh jobs
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {jobs.length === 0 && !error && (
        <p>
          No recent jobs. Processing requires an explicitly enabled development
          worker.
        </p>
      )}
      <ul>
        {jobs.map((j) => (
          <li key={j.id}>
            <strong>{j.state.replaceAll("_", " ")}</strong> · {j.processed}/
            {j.total} processed · {j.recommended} recommended · {j.held} held
            {j.failure && <span> · {j.failure.replaceAll("_", " ")}</span>}
            {j.checkpointCount > 0 && (
              <button className="button" onClick={() => void inspect(j.id)}>
                View saved results
              </button>
            )}
            {["queued", "processing", "retry_wait"].includes(j.state) && (
              <button
                className="button"
                disabled={pending}
                onClick={() => void cancel(j.id)}
              >
                Cancel job
              </button>
            )}
            {j.state === "completed" && (
              <p>
                Processing complete. Reload the workspace to inspect current
                recommendations and approval checks. Held listings require
                corrected inputs.
              </p>
            )}
            {(j.state === "cancelled" || j.state === "failed") && (
              <p>{j.processed} committed listings remain saved.</p>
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
          </li>
        ))}
      </ul>
      {results && (
        <section aria-label="Saved job results">
          <h4>
            Saved batch {results.checkpoint + 1} of {results.totalCheckpoints}
          </h4>
          <p>
            Approval revalidates current inputs. Later changes or checkpoints
            can require regeneration.
          </p>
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
