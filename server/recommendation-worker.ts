import type { Rpc } from "./automation-v3-repository";
import {
  executeNormalizedAction,
  type DecisionContext,
} from "./automation-v3-actions";

export type JobProgress = {
  id: string;
  state:
    | "queued"
    | "processing"
    | "retry_wait"
    | "completed"
    | "failed"
    | "cancelled";
  semantics: "independent_batches";
  processed: number;
  total: number;
  recommended: number;
  held: number;
  attempts: number;
  failures: number;
  failure: string | null;
  receipt: string | null;
  lastEvent: string | null;
  checkpointCount: number;
};
type Claim = { id: string; tenant: string; owner: string; fence: number };
export function recommendationFailure(error: unknown) {
  const e = error as { code?: string; message?: string };
  if (/^(40001|40P01|55P03|57014)$/.test(e.code ?? "")) return "contention";
  if (e.message === "Decision inputs changed; reload") return "contention";
  if (
    /^(08|57P0[1235]|ECONN|ETIMEDOUT)/.test(e.code ?? "") ||
    error instanceof TypeError
  )
    return "transient";
  if (/emergency stop/i.test(e.message ?? "")) return "stopped";
  if (/access denied/i.test(e.message ?? "")) return "unauthorized";
  return "invalid_inputs";
}
/** One bounded database-backed turn. No providers, timers or process-local locks.
 * A crash leaves the lease to expire. A lost commit response is reconciled by
 * authoritative progress on the next claim; failure reports are themselves fenced.
 */
export async function processRecommendationChunk(
  rpc: Rpc,
  owner: string,
  signal?: AbortSignal,
): Promise<JobProgress | null> {
  if (signal?.aborted) return null;
  const claim = await rpc<Claim | null>("private.recommendation_job_claim", {
    p_owner: owner,
  });
  if (!claim) return null;
  const scope = {
    p_tenant: claim.tenant,
    p_id: claim.id,
    p_owner: owner,
    p_fence: claim.fence,
  };
  try {
    const input = await rpc<{
      context: DecisionContext;
      eventId: string;
      actor: string;
      now: string;
    }>("private.recommendation_job_context", scope);
    if (signal?.aborted)
      throw Object.assign(new Error("Shutdown"), { code: "ECONNABORTED" });
    const context = input.context;
    const request = {
      eventId: input.eventId,
      generation: context.generation,
      configVersion: context.configVersion,
      listingVersions: context.listingVersions,
      action: {
        type: "run" as const,
        module: "repricer" as const,
        productIds: context.listingVersions.map((v) => v.productId),
      },
    };
    const result = executeNormalizedAction(
      context,
      request,
      input.actor,
      input.now,
    );
    // Bounded computation occurs outside SQL transactions. Renewal rechecks stop,
    // membership, configuration and the lease before the commit does so again.
    await rpc("private.recommendation_job_heartbeat", scope);
    if (signal?.aborted)
      throw Object.assign(new Error("Shutdown"), { code: "ECONNABORTED" });
    return await rpc<JobProgress>("private.recommendation_job_checkpoint", {
      ...scope,
      p_event: input.eventId,
      p_generation: context.generation,
      p_versions: context.listingVersions,
      p_changes: result.changes,
    });
  } catch (error) {
    try {
      return await rpc<JobProgress>("private.recommendation_job_fail", {
        ...scope,
        p_failure: recommendationFailure(error),
      });
    } catch {
      // Cancel, reclaim, authoritative stop, or an ambiguous committed checkpoint.
      // Never retry an unfenced direct decision write from a local checkpoint.
      return null;
    }
  }
}
