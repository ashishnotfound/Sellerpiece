import { setTimeout as delay } from "node:timers/promises";
import type { JobDiagnostic } from "./recommendation-diagnostics";
import {
  recommendationFailure,
  type JobProgress,
} from "./recommendation-worker";

export function residentPolicy(env: NodeJS.ProcessEnv) {
  if (env.SELLERPIECE_R335_RESIDENT !== "true")
    throw Error("Explicit resident activation required");
  const idleMinMs = Number(env.SELLERPIECE_R335_IDLE_MIN_MS ?? 500),
    idleMaxMs = Number(env.SELLERPIECE_R335_IDLE_MAX_MS ?? 10000),
    maxRuntimeMs = Number(env.SELLERPIECE_R335_MAX_RUNTIME_MS ?? 3600000);
  if (
    ![idleMinMs, idleMaxMs, maxRuntimeMs].every(Number.isInteger) ||
    idleMinMs < 250 ||
    idleMaxMs < idleMinMs ||
    idleMaxMs > 60000 ||
    maxRuntimeMs < 1000 ||
    maxRuntimeMs > 86400000
  )
    throw Error("Invalid resident polling/runtime bounds");
  return { idleMinMs, idleMaxMs, maxRuntimeMs };
}
type Policy = ReturnType<typeof residentPolicy>;
export type ResidentEvent = {
  event:
    | "resident_idle"
    | "resident_turn"
    | "resident_error"
    | "resident_stopped"
    | "worker_transport"
    | "worker_rpc";
  owner: string;
  elapsedMs?: number;
  delayMs?: number;
  jobId?: string;
  state?: JobProgress["state"];
  category?: ReturnType<typeof recommendationFailure>;
  diagnostic?: JobDiagnostic;
  failureCategories?: Record<JobDiagnostic, number>;
  transport?: "spawn" | "persistent";
  connections?: number;
  processStarts?: number;
  queries?: number;
  phase?: string;
};
/** Adaptive polling only; ownership, retry dates and fairness remain database-owned.
 * No queue bodies or histories retained in process-local telemetry.
 */
export async function runResidentLoop(
  turn: (owner: string, signal: AbortSignal) => Promise<JobProgress | null>,
  owner: string,
  signal: AbortSignal,
  policy: Policy,
  hooks: {
    now?: () => number;
    wait?: (ms: number, signal: AbortSignal) => Promise<void>;
    emit?: (event: ResidentEvent) => void;
  } = {},
) {
  const now = hooks.now ?? (() => performance.now()),
    wait =
      hooks.wait ??
      (async (ms, s) => {
        try {
          await delay(ms, undefined, { signal: s });
        } catch (error) {
          if (!s.aborted) throw error;
        }
      });
  const started = now(),
    stats = {
      turns: 0,
      completed: 0,
      failed: 0,
      idlePolls: 0,
      infrastructureErrors: 0,
      contentionErrors: 0,
      sleptMs: 0,
      elapsedMs: 0,
    };
  let idle = policy.idleMinMs;
  while (!signal.aborted && now() - started < policy.maxRuntimeMs) {
    const began = now();
    try {
      const result = await turn(owner, signal);
      if (result) {
        stats.turns++;
        if (result.state === "completed") stats.completed++;
        if (result.state === "failed") stats.failed++;
        hooks.emit?.({
          event: "resident_turn",
          owner,
          jobId: result.id,
          state: result.state,
          elapsedMs: now() - began,
        });
        idle = policy.idleMinMs;
        continue;
      }
      stats.idlePolls++;
    } catch (error) {
      const category = recommendationFailure(error);
      if (category !== "transient" && category !== "contention") throw error;
      if (category === "transient") stats.infrastructureErrors++;
      else stats.contentionErrors++;
      hooks.emit?.({
        event: "resident_error",
        owner,
        category,
        elapsedMs: now() - began,
      });
    }
    const sleep = Math.min(idle, policy.maxRuntimeMs - (now() - started));
    if (signal.aborted || sleep <= 0) break;
    hooks.emit?.({ event: "resident_idle", owner, delayMs: sleep });
    const sleepStarted = now();
    await wait(sleep, signal);
    stats.sleptMs += Math.max(0, now() - sleepStarted);
    idle = Math.min(policy.idleMaxMs, idle * 2);
  }
  stats.elapsedMs = now() - started;
  hooks.emit?.({
    event: "resident_stopped",
    owner,
    elapsedMs: stats.elapsedMs,
  });
  return stats;
}
