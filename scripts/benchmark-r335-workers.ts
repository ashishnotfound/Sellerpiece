/** Synthetic native comparison; run alone. No managed services/providers. */
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { nativeDatabase, sqlString } from "./fixtures/native-database";
import { qualificationRpc, seedR33 } from "./fixtures/r33-qualification";
import { seedRetainedHistories } from "../tests/fixtures/r325-history";
import { runDevelopmentWorker } from "../server/recommendation-worker-runtime";
import type { ResidentEvent } from "../server/recommendation-resident";
const db = await nativeDatabase(),
  name = process.argv[2] ?? "r335-workers-trial";
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  version: db.version,
  scope:
    "Disposable PostgreSQL, synthetic retained histories, actual restricted login. No managed Auth/PostgREST/production.",
  method:
    "For each transport/catalog: one discarded 100-product warmup then five 100-product jobs. Each transport uses a separate populated tenant with identical fixture/history protocol. Full 7500+four100 multi-tenant sweeps are separate single observations. Wall time includes startup, RPC, computation and shutdown. CPU/RSS are parent samples excluding PostgreSQL/psql child CPU, not total peaks. PG calls include enqueue and one profiling lookup plus nested statements; client SQL request attempts are separate. Run alone.",
};
const user = qualificationRpc(db.sql, "service_role");
const env = {
  ...process.env,
  NODE_ENV: "development",
  SELLERPIECE_R3_ENABLED: "true",
  SELLERPIECE_R33_ENABLED: "true",
  SELLERPIECE_R33_WORKER: "true",
  SELLERPIECE_R335_RESIDENT: "true",
  PGHOST: "127.0.0.1",
  PGPORT: "55442",
  PGUSER: "r335_benchmark_worker",
  PGDATABASE: "postgres",
  SELLERPIECE_R33_PSQL: ".testdata/r3-pg-runtime/pgsql/bin/psql.exe",
  SELLERPIECE_R335_IDLE_MIN_MS: "500",
  SELLERPIECE_R335_IDLE_MAX_MS: "10000",
  SELLERPIECE_R335_MAX_RUNTIME_MS: "900000",
};
async function seed(count: number) {
  const f = await seedR33(db.sql, randomUUID(), randomUUID(), count);
  const retained = await seedRetainedHistories({
    tenant: f.tenant,
    db: {
      query: async <T>(query: string, params: unknown[] = []) => {
        const sql = query.replaceAll("$1", sqlString(String(params[0])));
        if (/^\s*select/i.test(sql))
          return {
            rows: JSON.parse(
              await db.sql(
                "select coalesce(jsonb_agg(r),'[]') from (" + sql + ") r;",
              ),
            ) as T[],
          };
        await db.sql(sql);
        return { rows: [] as T[] };
      },
    },
  });
  return { ...f, retained };
}
const submit = (f: Awaited<ReturnType<typeof seed>>, count: number) =>
  user<{ id: string }>("recommendation_job_submit", {
    p_tenant: f.tenant,
    p_actor: f.actor,
    p_key: randomUUID(),
    p_products: Array.from({ length: count }, (_, i) => "audit-" + i),
    p_semantics: "independent_batches",
  });
try {
  await db.sql(
    "create role r335_benchmark_worker login;grant sellerpiece_recommendation_worker to r335_benchmark_worker;",
  );
  const profiles = [];
  for (const count of [100, 500, 1000, 5000, 7500])
    for (const transport of ["spawn", "persistent"] as const) {
      const f = await seed(count),
        samples = [];
      for (let repeat = 0; repeat < 6; repeat++) {
        await db.sql("select pg_stat_statements_reset();");
        const job = await submit(f, 100),
          control = new AbortController();
        const started = performance.now(),
          cpu = process.cpuUsage();
        const rpc: Record<string, number[]> = {
          claim: [],
          context: [],
          heartbeat: [],
          checkpoint: [],
          fail: [],
        };
        let transportStats: ResidentEvent | undefined,
          completionMs = 0,
          firstClaimMs = 0,
          sampledRss = process.memoryUsage().rss;
        await runDevelopmentWorker(
          { ...env, SELLERPIECE_R335_TRANSPORT: transport },
          control.signal,
          {
            resident: true,
            emit: (e) => {
              sampledRss = Math.max(sampledRss, process.memoryUsage().rss);
              if (e.event === "worker_rpc" && e.phase && rpc[e.phase]) {
                rpc[e.phase].push(e.elapsedMs!);
                if (e.phase === "claim" && !firstClaimMs)
                  firstClaimMs = performance.now() - started;
              }
              if (e.event === "worker_transport") transportStats = e;
              if (e.event === "resident_turn" && e.state === "completed") {
                completionMs = performance.now() - started;
                control.abort();
              }
            },
          },
        );
        const elapsedMs = performance.now() - started,
          parentCpu = process.cpuUsage(cpu);
        const state = JSON.parse(
          await db.sql(
            `select jsonb_build_object('state',state,'processed',processed,'queueWaitMs',extract(epoch from (first_claimed_at-created_at))*1000,'claimedLeaseWallMs',processing_ms) from recommendation_jobs where id=${sqlString(job.id)};`,
          ),
        );
        if (state.state !== "completed" || state.processed !== 100)
          throw Error("Incomplete profile");
        const pgStatementCalls = Number(
          await db.sql(
            "select coalesce(sum(calls),0) from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database());",
          ),
        );
        if (repeat)
          samples.push({
            completionMs,
            lifecycleMs: elapsedMs,
            firstClaimIncludingStartupMs: firstClaimMs,
            rpcMs: rpc,
            transportStats,
            parentCpuMicros: parentCpu,
            sampledParentRss: sampledRss,
            pgStatementCalls,
            ...state,
          });
      }
      profiles.push({
        transport,
        catalogProducts: count,
        processedPerSample: 100,
        retained: f.retained,
        samples,
      });
    }
  evidence.profiles = profiles;
  const fairness = [];
  for (const transport of ["spawn", "persistent"] as const) {
    const tenants = [];
    for (const count of [7500, 100, 100, 100, 100])
      tenants.push(await seed(count));
    const jobs = [];
    for (const f of tenants) jobs.push(await submit(f, f.count));
    const control = new AbortController(),
      started = performance.now(),
      cpu = process.cpuUsage(),
      turns: { id: string; state: string; atMs: number }[] = [];
    let maximumActive = 0,
      maximumPerTenant = 0,
      doneSampling = false,
      transportStats: ResidentEvent | undefined,
      sampledRss = process.memoryUsage().rss;
    const sampler = (async () => {
      while (!doneSampling) {
        const counts = JSON.parse(
          await db.sql(
            "select jsonb_build_object('active',coalesce(sum(n),0),'perTenant',coalesce(max(n),0)) from (select count(*) n from recommendation_jobs where state='processing' and lease_until>clock_timestamp() group by tenant_id) x;",
          ),
        ) as { active: number; perTenant: number };
        maximumActive = Math.max(maximumActive, counts.active);
        maximumPerTenant = Math.max(maximumPerTenant, counts.perTenant);
        if (counts.active > 4 || counts.perTenant > 1) {
          control.abort();
          throw Error("Concurrency limit violated");
        }
        await delay(250);
      }
    })();
    sampler.catch(() => control.abort());
    try {
      await runDevelopmentWorker(
        {
          ...env,
          SELLERPIECE_R335_TRANSPORT: transport,
          SELLERPIECE_R33_CONCURRENCY: "4",
        },
        control.signal,
        {
          resident: true,
          emit: (e) => {
            sampledRss = Math.max(sampledRss, process.memoryUsage().rss);
            if (e.event === "resident_turn") {
              turns.push({
                id: e.jobId!,
                state: e.state!,
                atMs: performance.now() - started,
              });
              if (turns.filter((x) => x.state === "completed").length === 5)
                control.abort();
            }
            if (e.event === "worker_transport") transportStats = e;
          },
        },
      );
    } finally {
      doneSampling = true;
      await sampler;
    }
    const completions = jobs.map((j) =>
      turns.find((t) => t.id === j.id && t.state === "completed"),
    );
    if (
      completions.some((x) => !x) ||
      completions[1]!.atMs >= completions[0]!.atMs
    )
      throw Error("Incomplete/starved fairness jobs");
    fairness.push({
      transport,
      lanes: 4,
      products: [7500, 100, 100, 100, 100],
      completionMs: completions.map((x) => x!.atMs),
      lifecycleMs: performance.now() - started,
      sampledMaximumActive: maximumActive,
      sampledMaximumPerTenant: maximumPerTenant,
      transportStats,
      parentCpuMicros: process.cpuUsage(cpu),
      sampledParentRss: sampledRss,
      method:
        "One concurrent full sweep; lease sampling every250ms adds SQL/spawn overhead, parent resources include sampler. Not peak/global capacity proof.",
    });
  }
  evidence.fairness = fairness;
  const idleControl = new AbortController(),
    idleStart = performance.now(),
    idleCpu = process.cpuUsage(),
    idleSamples: { ms: number; rss: number; heap: number }[] = [];
  let polls = 0;
  const idle = await runDevelopmentWorker(
    {
      ...env,
      SELLERPIECE_R335_TRANSPORT: "persistent",
      SELLERPIECE_R335_MAX_RUNTIME_MS: "120000",
    },
    idleControl.signal,
    {
      resident: true,
      emit: (e) => {
        if (e.event === "resident_idle") {
          polls++;
          idleSamples.push({
            ms: performance.now() - idleStart,
            rss: process.memoryUsage().rss,
            heap: process.memoryUsage().heapUsed,
          });
        }
      },
    },
  );
  evidence.idleSoak = {
    durationMs: performance.now() - idleStart,
    parentCpuMicros: process.cpuUsage(idleCpu),
    idlePolls: polls,
    samples: idleSamples,
    stats: idle,
    scope:
      "Two-minute explicit idle run after extended fairness workloads. Parent samples only; no claim of multi-hour/hosted soak.",
  };
  evidence.status = "passed";
} catch (error) {
  evidence.status = "failed";
  evidence.error = String(error);
  throw error;
} finally {
  evidence.clusterStopped = await db.stop();
  await writeFile(
    "reports/" + name + ".json",
    JSON.stringify(evidence, null, 2) + "\n",
  );
}
console.log(JSON.stringify({ status: evidence.status, report: name }));
