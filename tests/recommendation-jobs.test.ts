import { beforeAll, beforeEach, afterAll, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { r3Application } from "./fixtures/r3-application";
import { processRecommendationChunk } from "../server/recommendation-worker";
import type { Rpc } from "../server/automation-v3-repository";
import { reprice } from "../src/domain/repricer";
import type { DecisionContext } from "../server/automation-v3-actions";
import type { Proposal } from "../src/domain/automation-types";
import { emergencyStopOperation } from "../server/automation-v325-operations";

let f: Awaited<ReturnType<typeof r3Application>>;
const migration =
  "supabase/migrations/20261027074907_automation_r33_recommendation_jobs.sql";
beforeAll(async () => {
  f = await r3Application(30, undefined, "UTC");
  await f.db.exec(await readFile(migration, "utf8"));
  await f.db.exec(
    await readFile(
      "supabase/migrations/20261027083913_automation_r33_retry_policy_guard.sql",
      "utf8",
    ),
  );
  await f.db.exec(
    await readFile(
      "supabase/migrations/20261027085251_automation_r33_retained_job_receipts.sql",
      "utf8",
    ),
  );
}, 30000);
afterAll(async () => {
  await f?.db.close();
});
beforeEach(async () => {
  await f.db.exec(
    "update recommendation_jobs set state=case when state in ('queued','processing','retry_wait') then 'cancelled' else state end,owner=null,lease_until=null,created_at='2000-01-01'",
  );
  await f.db.exec(
    "update automation_v3_control set config=jsonb_set(jsonb_set(config,'{repricer,emergencyStop}','false'),'{repricer,enabled}','true')",
  );
  await f.db.exec(
    "with fresh as (select tenant_id,entity_id,data,gen_random_uuid()::text id from automation_v3_records where kind='observations' and id like 'obs-audit-%') insert into automation_v3_records(tenant_id,kind,id,entity_id,data) select tenant_id,'observations',id,entity_id,jsonb_set(jsonb_set(data,'{observedAt}',to_jsonb(clock_timestamp())),'{id}',to_jsonb(id)) from fresh",
  );
});
it("executes through the restricted worker role without direct table rights", async () => {
  await submit();
  await f.db.exec("set role sellerpiece_recommendation_worker");
  try {
    expect((await processRecommendationChunk(f.rpc, randomUUID()))?.state).toBe(
      "completed",
    );
  } finally {
    await f.db.exec("reset role");
  }
});
it("rejects stop activation between context and renewal, preserving stop authority", async () => {
  await submit();
  const stopBeforeRenew: Rpc = async <T>(
    name: string,
    args: Record<string, unknown>,
  ) => {
    if (name.endsWith("heartbeat"))
      await emergencyStopOperation(f.rpc, f.tenant, f.user, randomUUID());
    return f.rpc<T>(name, args);
  };
  const result = await processRecommendationChunk(
    stopBeforeRenew,
    randomUUID(),
  );
  expect(result?.state).toBe("failed");
  expect(result?.failure).toBe("stopped");
  await expect(submit()).rejects.toThrow(/stop/i);
});
it.each([
  "Maximize profit",
  "Maximize sales",
  "Liquidation",
  "Match lowest",
  "Undercut lowest",
  "Featured offer",
  "Sales velocity",
] as const)(
  "worker preserves complete R1 %s output and never approves or applies",
  async (strategy) => {
    await f.db.query(
      "update automation_v3_records set data=jsonb_set(data,'{strategy}',to_jsonb($1::text)) where kind='rules' and tenant_id=$2",
      [strategy, f.tenant],
    );
    await submit();
    let expected: ReturnType<typeof reprice>;
    const capture: Rpc = async <T>(
      name: string,
      args: Record<string, unknown>,
    ) => {
      const value = await f.rpc<T>(name, args);
      if (name.endsWith("context")) {
        const input = value as { context: DecisionContext; now: string };
        expected = reprice(
          input.context.workspace,
          input.context.workspace.products[0],
          input.now,
        );
      }
      return value;
    };
    const result = await processRecommendationChunk(capture, randomUUID());
    expect(result?.state).toBe("completed");
    const receipt = (
      await f.db.query<{
        response: { changes: { kind: string; data: Proposal }[] };
      }>("select response from automation_v3_receipts where id=$1", [
        result!.lastEvent,
      ])
    ).rows[0].response;
    const proposal = receipt.changes.find(
      (c) => c.kind === "proposals" && c.data.entityId === "audit-0",
    )!.data;
    if (strategy === "Match lowest")
      expect(expected!.rejection).toBeUndefined();
    expect(proposal).toEqual(expect.objectContaining(expected!));
    expect(
      receipt.changes.every((c) =>
        ["proposals", "executions"].includes(c.kind),
      ),
    ).toBe(true);
    expect(["Recommended", "Rejected"]).toContain(proposal.status);
  },
);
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
  const before = (
    await f.db.query<{ kind: string; n: number }>(
      "select kind,count(*)::int n from automation_v3_records where tenant_id=$1 and kind in ('proposals','executions') group by kind",
      [f.tenant],
    )
  ).rows;
  const j = await submit();
  const result = await processRecommendationChunk(f.rpc, randomUUID());
  expect(result?.state).toBe("completed");
  const status = await f.rpc<{ processed: number }>(
    "recommendation_job_status",
    { p_tenant: f.tenant, p_actor: f.user, p_id: j.id },
  );
  expect(status.processed).toBe(2);
  const results = await f.rpc<{ receipt: { changes: { kind: string }[] } }>(
    "recommendation_job_results",
    { p_tenant: f.tenant, p_actor: f.user, p_id: j.id, p_checkpoint: 0 },
  );
  expect(
    results.receipt.changes.filter((c) => c.kind === "proposals"),
  ).toHaveLength(2);
  expect(await processRecommendationChunk(f.rpc, randomUUID())).toBeNull();
  const rows = (
    await f.db.query(
      "select kind,count(*)::int n from automation_v3_records where tenant_id=$1 and kind in ('proposals','executions') group by kind",
      [f.tenant],
    )
  ).rows;
  expect(rows).toEqual(
    expect.arrayContaining([
      {
        kind: "proposals",
        n: (before.find((r) => r.kind === "proposals")?.n ?? 0) + 2,
      },
      {
        kind: "executions",
        n: (before.find((r) => r.kind === "executions")?.n ?? 0) + 2,
      },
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
  const before = (
    await f.db.query("select count(*)::int n from automation_v3_records")
  ).rows;
  const rollback = await readFile(
    "supabase/rollback/r33_recommendation_jobs.sql",
    "utf8",
  );
  await submit();
  await expect(f.db.exec(rollback)).rejects.toThrow(/Cancel\/drain/);
  await f.db.exec("rollback");
  await f.db.exec(
    "update recommendation_jobs set state='cancelled',owner=null,lease_until=null where state in ('queued','processing','retry_wait')",
  );
  await f.db.exec(rollback);
  expect(
    (await f.db.query("select count(*)::int n from automation_v3_records"))
      .rows,
  ).toEqual(before);
  await f.db.exec(await readFile(migration, "utf8"));
  await f.db.exec(
    await readFile(
      "supabase/migrations/20261027083913_automation_r33_retry_policy_guard.sql",
      "utf8",
    ),
  );
  await f.db.exec(
    await readFile(
      "supabase/migrations/20261027085251_automation_r33_retained_job_receipts.sql",
      "utf8",
    ),
  );
});
it("authorizes a single idempotent recovery child for failed remaining work without reviving its terminal parent", async () => {
  const j = await submit(),
    owner = randomUUID();
  const c = await f.rpc<{ fence: number }>("private.recommendation_job_claim", {
    p_owner: owner,
  });
  await f.rpc("private.recommendation_job_fail", {
    p_tenant: f.tenant,
    p_id: j.id,
    p_owner: owner,
    p_fence: c.fence,
    p_failure: "invalid_inputs",
  });
  const key = randomUUID(),
    args = { p_tenant: f.tenant, p_actor: f.user, p_id: j.id, p_key: key };
  const retry = await f.rpc<{ id: string; logicalId: string; retryOf: string }>(
    "recommendation_job_retry",
    args,
  );
  expect(retry.id).not.toBe(j.id);
  expect(retry.logicalId).toBe(j.id);
  expect(retry.retryOf).toBe(j.id);
  expect(
    (await f.rpc<{ id: string }>("recommendation_job_retry", args)).id,
  ).toBe(retry.id);
  await expect(
    f.rpc("recommendation_job_retry", { ...args, p_key: randomUUID() }),
  ).rejects.toThrow(/intent/);
  expect(
    (
      await f.rpc<{ state: string }>("recommendation_job_status", {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_id: j.id,
      })
    ).state,
  ).toBe("failed");
});
it("rejects terminal revival and rewriting a durable selection even through the server role", async () => {
  const j = await submit();
  await f.rpc("recommendation_job_cancel", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_id: j.id,
  });
  await expect(
    f.db.query("update recommendation_jobs set state='queued' where id=$1", [
      j.id,
    ]),
  ).rejects.toThrow(/transition/);
  await expect(
    f.db.query("update recommendation_jobs set selection='[]' where id=$1", [
      j.id,
    ]),
  ).rejects.toThrow(/identity/);
});
it("preserves account binding and financial decisions across worker connection timezones", async () => {
  await f.db.query(
    "update automation_v3_records set data=jsonb_set(data,'{strategy}','\"Match lowest\"') where kind='rules'",
  );
  await submit();
  await f.db.exec("set timezone='Asia/Calcutta'");
  try {
    const result = await processRecommendationChunk(f.rpc, randomUUID());
    expect(result?.state).toBe("completed");
    expect(result?.recommended).toBe(2);
  } finally {
    await f.db.exec("set timezone='UTC'");
  }
});
it("pins current listing inputs at commit and does not advance progress after a concurrent cost edit", async () => {
  const job = await submit();
  const edit: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
    if (name.endsWith("heartbeat"))
      await f.db.query(
        "update products set data=jsonb_set(data,'{cost}','4000') where tenant_id=$1 and id='audit-0'",
        [f.tenant],
      );
    return f.rpc<T>(name, args);
  };
  const result = await processRecommendationChunk(edit, randomUUID());
  expect(result?.state).toBe("failed");
  expect(result?.processed).toBe(0);
  const status = await f.rpc<{ checkpointCount: number }>(
    "recommendation_job_status",
    { p_tenant: f.tenant, p_actor: f.user, p_id: job.id },
  );
  expect(status.checkpointCount).toBe(0);
  await f.db.query(
    "update products set data=jsonb_set(data,'{cost}','3000') where tenant_id=$1 and id='audit-0'",
    [f.tenant],
  );
});
it("stops before committing a chunk on shutdown and retains a bounded retry", async () => {
  await submit();
  const controller = new AbortController();
  const shutdown: Rpc = async <T>(
    name: string,
    args: Record<string, unknown>,
  ) => {
    const result = await f.rpc<T>(name, args);
    if (name.endsWith("context")) controller.abort();
    return result;
  };
  const result = await processRecommendationChunk(
    shutdown,
    randomUUID(),
    controller.signal,
  );
  expect(result?.state).toBe("retry_wait");
  expect(result?.processed).toBe(0);
});
it("enforces tenant queue capacity transactionally and preserves idempotent resubmission at capacity", async () => {
  await f.db.exec("update recommendation_job_policy set max_queued=1");
  try {
    const key = randomUUID(),
      job = await submit(key);
    await expect(submit()).rejects.toThrow(/capacity/);
    expect((await submit(key)).id).toBe(job.id);
  } finally {
    await f.db.exec("update recommendation_job_policy set max_queued=20");
  }
});
it("does not install half a migration if a later SQL definition fails", async () => {
  const other = await r3Application(1, undefined, "UTC");
  try {
    const source = await readFile(migration, "utf8");
    await expect(
      other.db.exec(
        source.replace(/commit;\s*$/, "select missing_r33_function();commit;"),
      ),
    ).rejects.toThrow(/does not exist/);
    await other.db.exec("rollback");
    expect(
      (
        await other.db.query(
          "select to_regclass('public.recommendation_jobs') as table_name",
        )
      ).rows,
    ).toEqual([{ table_name: null }]);
  } finally {
    await other.db.close();
  }
});
it("terminates an exhausted queued job after a policy reduction without blocking the scheduler", async () => {
  const job = await submit();
  await f.db.query("update recommendation_jobs set failures=1 where id=$1", [
    job.id,
  ]);
  await f.db.exec("update recommendation_job_policy set max_failures=1");
  try {
    expect(
      await f.rpc("private.recommendation_job_claim", {
        p_owner: randomUUID(),
      }),
    ).toBeNull();
    expect(
      await f.rpc<{ state: string; failure: string }>(
        "recommendation_job_status",
        { p_tenant: f.tenant, p_actor: f.user, p_id: job.id },
      ),
    ).toEqual(
      expect.objectContaining({ state: "failed", failure: "retry_exhausted" }),
    );
  } finally {
    await f.db.exec("update recommendation_job_policy set max_failures=5");
  }
});
it("retains submission identity and checkpoint results after pruning operational metadata", async () => {
  const key = randomUUID(),
    job = await submit(key);
  await processRecommendationChunk(f.rpc, randomUUID());
  await f.db.query(
    "update recommendation_jobs set updated_at='2000-01-01' where id=$1",
    [job.id],
  );
  expect(
    await f.rpc("recommendation_job_prune", {
      p_tenant: f.tenant,
      p_actor: f.user,
    }),
  ).toBe(1);
  expect((await submit(key)).id).toBe(job.id);
  await expect(submit(key, ["audit-0"])).rejects.toThrow(/intent/i);
  expect(
    (
      await f.rpc<{ state: string }>("recommendation_job_status", {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_id: job.id,
      })
    ).state,
  ).toBe("completed");
  const results = await f.rpc<{ receipt: { changes: { kind: string }[] } }>(
    "recommendation_job_results",
    { p_tenant: f.tenant, p_actor: f.user, p_id: job.id, p_checkpoint: 0 },
  );
  expect(
    results.receipt.changes.filter((c) => c.kind === "proposals"),
  ).toHaveLength(2);
});
it("refuses a submission key already owned by a client-operation receipt", async () => {
  const key = randomUUID();
  await emergencyStopOperation(f.rpc, f.tenant, f.user, key);
  await expect(submit(key)).rejects.toThrow(/intent/i);
});
it("bounds the retained archive and rolls the entire prune back at capacity", async () => {
  await f.db.exec("update recommendation_job_policy set max_archive=20");
  try {
    for (let i = 0; i < 20; i++) {
      await f.db.exec("update recommendation_jobs set created_at='2000-01-01'");
      const job = await submit();
      await f.rpc("recommendation_job_cancel", {
        p_tenant: f.tenant,
        p_actor: f.user,
        p_id: job.id,
      });
      await f.db.query(
        "update recommendation_jobs set updated_at='2000-01-01' where id=$1",
        [job.id],
      );
    }
    const before = (
      await f.db.query("select count(*)::int n from recommendation_jobs")
    ).rows;
    await expect(
      f.rpc("recommendation_job_prune", {
        p_tenant: f.tenant,
        p_actor: f.user,
      }),
    ).rejects.toThrow(/archive capacity/);
    expect(
      (await f.db.query("select count(*)::int n from recommendation_jobs"))
        .rows,
    ).toEqual(before);
  } finally {
    await f.db.exec("update recommendation_job_policy set max_archive=10000");
  }
});
