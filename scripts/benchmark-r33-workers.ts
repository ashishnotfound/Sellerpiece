/** Synthetic native driver benchmark. No Auth/PostgREST/providers/production. */
import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { nativeDatabase, sqlString } from "./fixtures/native-database";
import { qualificationRpc, seedR33 } from "./fixtures/r33-qualification";
import { seedRetainedHistories } from "../tests/fixtures/r325-history";
import { processRecommendationChunk } from "../server/recommendation-worker";
import type { Rpc } from "../server/automation-v3-repository";
const db = await nativeDatabase(),
  name = process.argv[2] ?? "r33-workers";
const fairnessOnly = process.env.R33_FAIRNESS_ONLY === "true";
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  version: db.version,
  scope:
    "Native PostgreSQL with synthetic identities, separate psql connections, existing R1 engine, restricted role; no managed Auth/PostgREST/production",
  method: fairnessOnly
    ? "Fairness-only run: seed 100 and 7500 catalogs with six retained rows/listing, skip all profile warmups/samples, execute one concurrent full sweep with two lanes. Includes psql-per-RPC and after-claim SQL sampling overhead; no production/p95 claim."
    : "One discarded 100-listing job warmup and five 100-listing job samples at each catalog size. Six retained historical rows per listing. Native driver wall time includes spawning psql per RPC; CPU/RSS sample parent computation/driver only, excluding PostgreSQL/child CPU. No p95/peak/production capacity claim. Full 7500 vs100 fairness sweep is a separate single observation.",
};
const user = qualificationRpc(db.sql, "service_role"),
  worker = qualificationRpc(db.sql, "sellerpiece_recommendation_worker");
try {
  const tenants = [];
  for (const count of fairnessOnly
    ? [100, 7500]
    : [100, 500, 1000, 5000, 7500]) {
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
    tenants.push(f);
    const samples = [];
    for (let repeat = 0; repeat < (fairnessOnly ? 0 : 6); repeat++) {
      const job = await user<{ id: string }>("recommendation_job_submit", {
        p_tenant: f.tenant,
        p_actor: f.actor,
        p_key: randomUUID(),
        p_products: Array.from({ length: 100 }, (_, i) => "audit-" + i),
        p_semantics: "independent_batches",
      });
      const start = performance.now(),
        cpu = process.cpuUsage();
      let maxContext = 0,
        rpcs = 0,
        turns = 0,
        rss = process.memoryUsage().rss;
      const measure: Rpc = async <T>(
        rpc: string,
        args: Record<string, unknown>,
      ) => {
        rpcs++;
        const v = await worker<T>(rpc, args);
        if (rpc.endsWith("context"))
          maxContext = Math.max(
            maxContext,
            Buffer.byteLength(JSON.stringify(v)),
          );
        return v;
      };
      for (;;) {
        const result = await processRecommendationChunk(measure, randomUUID());
        assertState(result?.id === job.id, "Unexpected scheduled job");
        turns++;
        rss = Math.max(rss, process.memoryUsage().rss);
        if (result?.state === "completed") break;
        if (turns > 4) throw Error("Unexpected progress");
      }
      if (repeat)
        samples.push({
          ms: performance.now() - start,
          cpuMicros: process.cpuUsage(cpu),
          sampledRss: rss,
          turns,
          rpcs,
          maxContextBytes: maxContext,
        });
    }
    evidence.profiles ??= [] as unknown[] as unknown;
    (evidence.profiles as unknown[]).push({
      catalogListings: count,
      processedPerSample: 100,
      retained,
      samples,
    });
  }
  const large = tenants.at(-1)!,
    small = tenants[0];
  const submit = (f: typeof large) =>
    user<{ id: string }>("recommendation_job_submit", {
      p_tenant: f.tenant,
      p_actor: f.actor,
      p_key: randomUUID(),
      p_products: Array.from({ length: f.count }, (_, i) => "audit-" + i),
      p_semantics: "independent_batches",
    });
  const a = await submit(large),
    b = await submit(small),
    started = performance.now(),
    turns: { id: string; processed: number; state: string; atMs: number }[] =
      [];
  let maxActive = 0;
  let maxPerTenant = 0;
  const observedWorker: Rpc = async <T>(
    rpc: string,
    args: Record<string, unknown>,
  ) => {
    const result = await worker<T>(rpc, args);
    if (rpc.endsWith("claim") && result) {
      const counts = JSON.parse(
        await db.sql(
          "select jsonb_build_object('active',coalesce(sum(n),0),'perTenant',coalesce(max(n),0)) from (select count(*) n from recommendation_jobs where state='processing' and lease_until>clock_timestamp() group by tenant_id) x;",
        ),
      ) as { active: number; perTenant: number };
      maxActive = Math.max(maxActive, counts.active);
      maxPerTenant = Math.max(maxPerTenant, counts.perTenant);
      assertState(
        counts.active <= 4 && counts.perTenant <= 1,
        "Claim concurrency limit exceeded",
      );
    }
    return result;
  };
  await Promise.all(
    Array.from({ length: 2 }, () =>
      (async () => {
        const owner = randomUUID();
        for (let n = 0; n < 400; n++) {
          const result = await processRecommendationChunk(
            observedWorker,
            owner,
          );
          if (!result) break;
          turns.push({
            id: result.id,
            processed: result.processed,
            state: result.state,
            atMs: performance.now() - started,
          });
        }
      })(),
    ),
  );
  const smallDone = turns.find((x) => x.id === b.id && x.state === "completed"),
    largeDone = turns.find((x) => x.id === a.id && x.state === "completed");
  assertState(!!smallDone && !!largeDone, "Incomplete fairness jobs");
  assertState(
    smallDone!.atMs < largeDone!.atMs,
    "Small seller starved until large job finished",
  );
  evidence.fairness = {
    workerLanes: 2,
    largeListings: 7500,
    smallListings: 100,
    smallCompletedMs: smallDone!.atMs,
    largeCompletedMs: largeDone!.atMs,
    largeProcessedWhenSmallCompleted: Math.max(
      0,
      ...turns
        .filter((x) => x.id === a.id && x.atMs <= smallDone!.atMs)
        .map((x) => x.processed),
    ),
    sampledMaxActive: maxActive,
    sampledMaxPerTenant: maxPerTenant,
    turns,
    scope:
      "One full concurrent sweep; lease counts sampled immediately after each claim with an extra SQL round trip included in timing. Two worker lanes; not a production capacity measurement.",
  };
  evidence.fairnessOnly = fairnessOnly;
  evidence.status = "passed";
} catch (e) {
  evidence.status = "failed";
  evidence.error = String(e);
  throw e;
} finally {
  evidence.clusterStopped = await db.stop();
  await writeFile(
    "reports/" + name + ".json",
    JSON.stringify(evidence, null, 2) + "\n",
  );
}
console.log(
  JSON.stringify({
    status: evidence.status,
    report: "reports/" + name + ".json",
  }),
);
function assertState(value: boolean, message: string) {
  if (!value) throw Error(message);
}
