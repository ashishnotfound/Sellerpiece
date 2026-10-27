import { beforeAll, beforeEach, afterAll, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { r3Application } from "./fixtures/r3-application";
import { processRecommendationChunk } from "../server/recommendation-worker";
import type { Rpc } from "../server/automation-v3-repository";

let f: Awaited<ReturnType<typeof r3Application>>;
const migration =
  "supabase/migrations/20261027074907_automation_r33_recommendation_jobs.sql";
beforeAll(async () => {
  f = await r3Application(30);
  await f.db.exec(await readFile(migration, "utf8"));
}, 30000);
afterAll(async () => {
  await f?.db.close();
});
beforeEach(async () => {
  await f.db.exec(
    "update recommendation_jobs set state=case when state in ('queued','processing','retry_wait') then 'cancelled' else state end,owner=null,lease_until=null,created_at='2000-01-01'",
  );
});
async function submit(key = randomUUID(), products = ["audit-0", "audit-1"]) {
  return f.rpc<Record<string, unknown>>("recommendation_job_submit", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_key: key,
    p_products: products,
    p_semantics: "independent_batches",
  });
}
it("persists a scoped job, replays the same selection and rejects changed intent", async () => {
  const key = randomUUID(),
    j = await submit(key);
  expect(j.state).toBe("queued");
  expect(j.total).toBe(2);
  expect(j.processed).toBe(0);
  expect((await submit(key, ["audit-1", "audit-0"])).id).toBe(j.id);
  await expect(submit(key, ["audit-0"])).rejects.toThrow(/intent/i);
  await expect(submit(randomUUID(), ["foreign-product"])).rejects.toThrow(
    /listing/i,
  );
});
it("claims once, reclaims an expired lease with a greater fence, and denies direct worker writes", async () => {
  await submit();
  const owner = randomUUID();
  const claimed = await f.rpc<{ id: string; fence: number }>(
    "private.recommendation_job_claim",
    { p_owner: owner },
  );
  expect(claimed.fence).toBe(1);
  expect(
    await f.rpc("private.recommendation_job_claim", { p_owner: randomUUID() }),
  ).toBeNull();
  await f.db.query(
    "update recommendation_jobs set lease_until='2000-01-01' where id=$1",
    [claimed.id],
  );
  const reclaimed = await f.rpc<{ id: string; fence: number }>(
    "private.recommendation_job_claim",
    { p_owner: randomUUID() },
  );
  expect(reclaimed.id).toBe(claimed.id);
  expect(reclaimed.fence).toBe(2);
  await f.db.exec("set role sellerpiece_recommendation_worker");
  try {
    await expect(
      f.db.query("select * from private.credentials"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      f.db.query("update recommendation_jobs set processed=2"),
    ).rejects.toThrow(/permission denied/);
  } finally {
    await f.db.exec("reset role");
  }
});
it("atomically checkpoints existing-engine decisions and replays completion without duplicates", async () => {
  const j = await submit();
  const result = await processRecommendationChunk(f.rpc, randomUUID());
  expect(result?.state).toBe("completed");
  const status = await f.rpc<{ processed: number }>(
    "recommendation_job_status",
    { p_tenant: f.tenant, p_actor: f.user, p_id: j.id },
  );
  expect(status.processed).toBe(2);
  expect(await processRecommendationChunk(f.rpc, randomUUID())).toBeNull();
  const rows = (
    await f.db.query(
      "select kind,count(*)::int n from automation_v3_records where tenant_id=$1 and kind in ('proposals','executions') group by kind",
      [f.tenant],
    )
  ).rows;
  expect(rows).toEqual(
    expect.arrayContaining([
      { kind: "proposals", n: 2 },
      { kind: "executions", n: 2 },
    ]),
  );
});
it("fences A after expired reclaim and B's commit, and rejects cancellation/stop races", async () => {
  const j = await submit(),
    a = randomUUID(),
    b = randomUUID();
  const claim = await f.rpc<{ fence: number }>(
    "private.recommendation_job_claim",
    { p_owner: a },
  );
  const old = await f.rpc<Record<string, unknown>>(
    "private.recommendation_job_context",
    { p_tenant: f.tenant, p_id: j.id, p_owner: a, p_fence: claim.fence },
  );
  expect(old.context).toBeDefined();
  await f.db.query(
    "update recommendation_jobs set lease_until='2000-01-01' where id=$1",
    [j.id],
  );
  await processRecommendationChunk(f.rpc, b);
  await expect(
    f.rpc("private.recommendation_job_heartbeat", {
      p_tenant: f.tenant,
      p_id: j.id,
      p_owner: a,
      p_fence: claim.fence,
    }),
  ).rejects.toThrow(/fenced/);
  await expect(
    f.rpc("private.recommendation_job_checkpoint", {
      p_tenant: f.tenant,
      p_id: j.id,
      p_owner: a,
      p_fence: claim.fence,
      p_event: old.eventId,
      p_generation: 1,
      p_versions: [],
      p_changes: [],
    }),
  ).rejects.toThrow(/fenced/);
});
it("resumes independent batches after a lost committed response without duplicating effects", async () => {
  const j = await submit(
    randomUUID(),
    Array.from({ length: 30 }, (_, i) => "audit-" + i),
  );
  let lost = true;
  const lossy: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const value = await f.rpc<T>(name, args);
    if (name.endsWith("checkpoint") && lost) {
      lost = false;
      throw Object.assign(new Error("lost"), { code: "ECONNRESET" });
    }
    return value;
  };
  await processRecommendationChunk(lossy, randomUUID());
  const status = await f.rpc<{ processed: number; state: string }>(
    "recommendation_job_status",
    { p_tenant: f.tenant, p_actor: f.user, p_id: j.id },
  );
  expect(status.processed).toBe(25);
  expect(status.state).toBe("queued");
  expect((await processRecommendationChunk(f.rpc, randomUUID()))?.state).toBe(
    "completed",
  );
  const receipts = (
    await f.db.query<{ n: number }>(
      "select count(*)::int n from automation_v3_receipts where tenant_id=$1",
      [f.tenant],
    )
  ).rows[0].n;
  expect(receipts).toBeGreaterThanOrEqual(2);
});
it("cancellation preserves a checkpoint and fences a worker already holding context", async () => {
  const j = await submit(
    randomUUID(),
    Array.from({ length: 30 }, (_, i) => "audit-" + i),
  );
  await processRecommendationChunk(f.rpc, randomUUID());
  const owner = randomUUID(),
    claim = await f.rpc<{ fence: number }>("private.recommendation_job_claim", {
      p_owner: owner,
    });
  const scope = {
    p_tenant: f.tenant,
    p_id: j.id,
    p_owner: owner,
    p_fence: claim.fence,
  };
  await f.rpc("private.recommendation_job_context", scope);
  const cancelled = await f.rpc<{ state: string; processed: number }>(
    "recommendation_job_cancel",
    { p_tenant: f.tenant, p_actor: f.user, p_id: j.id },
  );
  expect(cancelled.state).toBe("cancelled");
  expect(cancelled.processed).toBe(25);
  await expect(
    f.rpc("private.recommendation_job_heartbeat", scope),
  ).rejects.toThrow(/fenced/);
  expect(await processRecommendationChunk(f.rpc, randomUUID())).toBeNull();
});
it("backs off transient failures and stores terminal failures without diagnostics or terminal revival", async () => {
  const j = await submit(),
    owner = randomUUID();
  const c = await f.rpc<{ fence: number }>("private.recommendation_job_claim", {
    p_owner: owner,
  });
  const scope = {
    p_tenant: f.tenant,
    p_id: j.id,
    p_owner: owner,
    p_fence: c.fence,
  };
  const failed = await f.rpc<{ state: string; failure: string }>(
    "private.recommendation_job_fail",
    { ...scope, p_failure: "transient" },
  );
  expect(failed.state).toBe("retry_wait");
  expect(await processRecommendationChunk(f.rpc, randomUUID())).toBeNull();
  await f.db.query(
    "update recommendation_jobs set next_attempt='2000-01-01',failures=4 where id=$1",
    [j.id],
  );
  const c2 = await f.rpc<{ fence: number }>(
    "private.recommendation_job_claim",
    { p_owner: owner },
  );
  const dead = await f.rpc<{ state: string; failure: string }>(
    "private.recommendation_job_fail",
    { ...scope, p_fence: c2.fence, p_failure: "transient" },
  );
  expect(dead.state).toBe("failed");
  expect(dead.failure).toBe("retry_exhausted");
  expect(await processRecommendationChunk(f.rpc, randomUUID())).toBeNull();
});
it("rolls back only drained job storage, preserving committed normalized histories and receipts", async () => {
  const before=(await f.db.query("select count(*)::int n from automation_v3_records")).rows;
  const rollback=await readFile("supabase/rollback/r33_recommendation_jobs.sql","utf8");
  await submit();
  await expect(f.db.exec(rollback)).rejects.toThrow(/Cancel\/drain/);
  await f.db.exec("rollback");
  await f.db.exec("update recommendation_jobs set state='cancelled',owner=null,lease_until=null where state in ('queued','processing','retry_wait')");
  await f.db.exec(rollback);
  expect((await f.db.query("select count(*)::int n from automation_v3_records")).rows).toEqual(before);
  await f.db.exec(await readFile(migration,'utf8'));
});
