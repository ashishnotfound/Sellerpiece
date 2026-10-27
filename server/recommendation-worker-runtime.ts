import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { Rpc } from "./automation-v3-repository";
import {
  processRecommendationChunk,
  recommendationFailure,
} from "./recommendation-worker";
import { persistentPsql, safeWorkerError } from "./recommendation-psql";
import {
  diagnosticCategory,
  categories,
  type JobDiagnostic,
} from "./recommendation-diagnostics";
import {
  residentPolicy,
  runResidentLoop,
  type ResidentEvent,
} from "./recommendation-resident";

/** Explicit developer invocation only. No dotenv or worker import side effects. */
export function workerDevelopmentConfig(env: NodeJS.ProcessEnv) {
  if (
    env.NODE_ENV !== "development" ||
    [
      "SELLERPIECE_R3_ENABLED",
      "SELLERPIECE_R33_ENABLED",
      "SELLERPIECE_R33_WORKER",
    ].some((k) => env[k] !== "true")
  )
    throw Error("Explicit development worker activation required");
  const host = env.PGHOST ?? "",
    lab = env.SELLERPIECE_R33_LAB_PROJECT;
  const local = ["127.0.0.1", "localhost", "::1"].includes(host);
  if (
    !local &&
    (!["cciccdynztlmujiudkcu", "cmveqcqjfhwlpcgwqhks"].includes(lab ?? "") ||
      host !== `db.${lab}.supabase.co` ||
      env.PGSSLMODE !== "verify-full")
  )
    throw Error(
      "Only loopback or verified development lab connections allowed",
    );
  if (!env.PGUSER || !env.PGDATABASE)
    throw Error("Dedicated worker database login required");
  if (
    !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(env.PGDATABASE) ||
    env.PGHOSTADDR ||
    env.PGSERVICE ||
    env.PGSERVICEFILE
  )
    throw Error("Connection overrides are unavailable for development workers");
  const concurrency = Number(env.SELLERPIECE_R33_CONCURRENCY ?? 1),
    turns = Number(env.SELLERPIECE_R33_TURNS ?? 100);
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 4 ||
    !Number.isInteger(turns) ||
    turns < 1 ||
    turns > 1000
  )
    throw Error("Invalid bounded worker limits");
  return {
    host,
    concurrency,
    turns,
    program: env.SELLERPIECE_R33_PSQL ?? "psql",
  };
}
export async function runDevelopmentWorker(
  env: NodeJS.ProcessEnv,
  signal: AbortSignal,
  options: { resident?: boolean; emit?: (event: ResidentEvent) => void } = {},
) {
  const config = workerDevelopmentConfig(env);
  const policy = options.resident ? residentPolicy(env) : null;
  const transport = options.resident
    ? (env.SELLERPIECE_R335_TRANSPORT ?? "spawn")
    : "spawn";
  if (!["spawn", "persistent"].includes(transport))
    throw Error("Invalid worker transport");
  if (signal.aborted) return;
  let spawnedQueries = 0;
  const rpcFailures = Object.fromEntries(
    categories.map((category) => [category, 0]),
  ) as Record<JobDiagnostic, number>;
  const spawnSql = (query: string): Promise<string> =>
    new Promise((resolve, reject) => {
      spawnedQueries++;
      const child = spawn(
        config.program,
        [
          "-X",
          "-qAt",
          "-h",
          config.host,
          "-U",
          env.PGUSER!,
          "-d",
          env.PGDATABASE!,
          "-p",
          env.PGPORT ?? "5432",
          "-v",
          "ON_ERROR_STOP=1",
          "-v",
          "VERBOSITY=verbose",
          "-f",
          "-",
        ],
        {
          windowsHide: true,
          env: {
            ...env,
            PGOPTIONS: "-c statement_timeout=15000 -c lock_timeout=5000",
          },
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      let out = "",
        err = "";
      const timeout = setTimeout(() => child.kill(), 20000);
      child.stdout.on("data", (b) => {
        out += b;
        if (out.length > 8 * 1024 * 1024) child.kill();
      });
      child.stderr.on("data", (b) => {
        if (err.length < 65536) err += b;
      });
      child.on("error", () => {
        clearTimeout(timeout);
        reject(
          Object.assign(new Error("Worker database unavailable"), {
            code: "ECONNRESET",
          }),
        );
      });
      child.on("close", (code) => {
        clearTimeout(timeout);
        if (code === 0) resolve(out.trim());
        else reject(safeWorkerError(err));
      });
      child.stdin.on("error", () => {});
      child.stdin.end(query);
    });
  const verify = async (query: (sql: string) => Promise<string>) => {
    const identity = JSON.parse(
      await query(
        "select json_build_object('database',current_database(),'super',rolsuper,'bypass',rolbypassrls,'service',pg_has_role(current_user,'service_role','MEMBER'),'worker',pg_has_role(current_user,'sellerpiece_recommendation_worker','MEMBER'),'extraRoles',exists(select 1 from pg_auth_members m join pg_roles r on r.oid=m.roleid where m.member=pg_roles.oid and r.rolname<>'sellerpiece_recommendation_worker'),'directData',has_table_privilege(current_user,'public.recommendation_jobs','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege(current_user,'public.automation_v3_records','SELECT,INSERT,UPDATE,DELETE') or has_column_privilege(current_user,'private.credentials','encrypted_token','SELECT')) from pg_roles where rolname=current_user;",
      ),
    );
    if (
      identity.super ||
      identity.bypass ||
      identity.service ||
      !identity.worker ||
      identity.database !== env.PGDATABASE ||
      identity.extraRoles ||
      identity.directData
    )
      throw Error("Restricted worker login required");
  };
  const sessions =
    transport === "persistent"
      ? Array.from({ length: config.concurrency }, () =>
          persistentPsql(env, config, verify),
        )
      : [];
  let nextSession = 0;
  const sql = sessions.length
    ? (query: string) => sessions[nextSession++ % sessions.length].query(query)
    : spawnSql;
  try {
    await verify(sql);
    const allowed = new Set(
      ["claim", "context", "heartbeat", "checkpoint", "fail"].map(
        (x) => "private.recommendation_job_" + x,
      ),
    );
    const rpc: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
      if (!allowed.has(name)) throw Error("Worker capability unavailable");
      const values = Object.entries(args).map(([key, value]) => {
        if (!/^p_[a-z_]+$/.test(key)) throw Error("Invalid RPC argument");
        const text =
          typeof value === "object" ? JSON.stringify(value) : String(value);
        return key + "=>'" + text.replaceAll("'", "''") + "'";
      });
      const began = performance.now();
      let category: ReturnType<typeof recommendationFailure> | undefined;
      let diagnostic: JobDiagnostic | undefined;
      try {
        const value = await sql(
          "begin;set local role sellerpiece_recommendation_worker;select to_jsonb(" +
            name +
            "(" +
            values.join(",") +
            "));commit;",
        );
        return (value === "" ? null : JSON.parse(value)) as T;
      } catch (error) {
        category = recommendationFailure(error);
        diagnostic = diagnosticCategory(error);
        rpcFailures[diagnostic]++;
        throw error;
      } finally {
        options.emit?.({
          event: "worker_rpc",
          owner: "development",
          phase: name.split("_").at(-1),
          elapsedMs: performance.now() - began,
          category,
          diagnostic,
        });
      }
    };
    const lanes = Array.from({ length: config.concurrency }, () =>
      randomUUID(),
    );
    const shutdown = new AbortController();
    const stop = () => shutdown.abort();
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    const outcomes = await Promise.allSettled(
      lanes.map(async (owner) => {
        try {
          if (policy)
            return await runResidentLoop(
              (id, s) => processRecommendationChunk(rpc, id, s),
              owner,
              shutdown.signal,
              policy,
              { emit: options.emit },
            );
          for (let n = 0; n < config.turns && !shutdown.signal.aborted; n++)
            if (
              (await processRecommendationChunk(
                rpc,
                owner,
                shutdown.signal,
              )) === null
            )
              break;
        } catch (error) {
          stop();
          throw error;
        }
      }),
    );
    signal.removeEventListener("abort", stop);
    const failure = outcomes.find((x) => x.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
    return outcomes.map((x) =>
      x.status === "fulfilled" ? x.value : undefined,
    );
  } finally {
    await Promise.all(sessions.map((client) => client.close()));
    options.emit?.({
      event: "worker_transport",
      owner: "development",
      transport: transport as "spawn" | "persistent",
      connections: sessions.length
        ? sessions.reduce((n, s) => n + s.stats.connections, 0)
        : spawnedQueries,
      processStarts: sessions.length
        ? sessions.reduce((n, s) => n + s.stats.processStarts, 0)
        : spawnedQueries,
      queries: sessions.length
        ? sessions.reduce((n, s) => n + s.stats.queries, 0)
        : spawnedQueries,
      failureCategories: rpcFailures,
    });
  }
}
