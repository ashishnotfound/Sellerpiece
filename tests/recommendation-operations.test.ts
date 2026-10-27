import { beforeAll, afterAll, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { r3Application } from "./fixtures/r3-application";
import { processRecommendationChunk } from "../server/recommendation-worker";
let f: Awaited<ReturnType<typeof r3Application>>;
const migration =
  "supabase/migrations/20261027135757_automation_r335_operations.sql";
beforeAll(async () => {
  f = await r3Application(30, undefined, "UTC");
  for (const file of [
    "20261027074907_automation_r33_recommendation_jobs.sql",
    "20261027083913_automation_r33_retry_policy_guard.sql",
    "20261027085251_automation_r33_retained_job_receipts.sql",
  ])
    await f.db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  await f.db.exec(await readFile(migration, "utf8"));
}, 30000);
afterAll(async () => {
  await f?.db.close();
});
const metrics = () =>
  f.rpc<Record<string, number>>("recommendation_job_operations", {
    p_tenant: f.tenant,
    p_actor: f.user,
  });
it("reports bounded durable queue/lease/retry/timing summaries without financial records", async () => {
  await f.rpc("recommendation_job_submit", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_key: randomUUID(),
    p_products: ["audit-0"],
    p_semantics: "independent_batches",
  });
  const before = await metrics();
  expect(before.eligible).toBe(1);
  expect(before.activeLeases).toBe(0);
  await processRecommendationChunk(f.rpc, randomUUID());
  const after = await metrics();
  expect(after.completed).toBe(1);
  expect(after.totalAttempts).toBe(1);
  expect(after.processingMs).toBeGreaterThanOrEqual(0);
  expect(after.queueWaitMaxMs).toBeGreaterThanOrEqual(0);
  expect(JSON.stringify(after)).not.toMatch(
    /seller|binding|price|audit-0|proposals/,
  );
});
it("denies another actor and direct browser/worker operational access", async () => {
  await expect(
    f.rpc("recommendation_job_operations", {
      p_tenant: f.tenant,
      p_actor: randomUUID(),
    }),
  ).rejects.toThrow();
  for (const role of [
    "authenticated",
    "anon",
    "sellerpiece_recommendation_worker",
  ]) {
    await f.db.exec("set role " + role);
    try {
      await expect(metrics()).rejects.toThrow(/permission denied/);
    } finally {
      await f.db.exec("reset role");
    }
  }
});
it("counts future retries separately from currently eligible work", async () => {
  await f.rpc("recommendation_job_submit", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_key: randomUUID(),
    p_products: ["audit-1"],
    p_semantics: "independent_batches",
  });
  const c = await f.rpc<{
    tenant: string;
    id: string;
    fence: number;
    owner: string;
  }>("private.recommendation_job_claim", { p_owner: randomUUID() });
  await f.rpc("private.recommendation_job_fail", {
    p_tenant: c.tenant,
    p_id: c.id,
    p_fence: c.fence,
    p_owner: c.owner,
    p_failure: "transient",
  });
  const m = await metrics();
  expect(m.retryWait).toBe(1);
  expect(m.eligible).toBe(0);
  expect(m.totalFailures).toBe(1);
});
it("rollback removes only operational additions and preserves job/history/receipts", async () => {
  const before = (
    await f.db.query<{ n: number }>(
      "select count(*)::int n from recommendation_jobs",
    )
  ).rows[0].n;
  await f.db.exec(
    await readFile("supabase/rollback/r335_operations.sql", "utf8"),
  );
  expect(
    (
      await f.db.query<{ n: number }>(
        "select count(*)::int n from recommendation_jobs",
      )
    ).rows[0].n,
  ).toBe(before);
  await expect(metrics()).rejects.toThrow(/does not exist/);
  await f.db.exec(await readFile(migration, "utf8"));
});
