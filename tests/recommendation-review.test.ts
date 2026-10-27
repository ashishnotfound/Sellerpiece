import { beforeAll, afterAll, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { r3Application } from "./fixtures/r3-application";
import { processRecommendationChunk } from "../server/recommendation-worker";
import { reprice } from "../src/domain/repricer";
import type { Rpc } from "../server/automation-v3-repository";
import type { DecisionContext } from "../server/automation-v3-actions";
import {
  reviewJobResults,
  regenerateJobResult,
} from "../server/recommendation-review";
let f: Awaited<ReturnType<typeof r3Application>>, job: string;
beforeAll(async () => {
  f = await r3Application(30, undefined, "UTC");
  for (const file of [
    "20261027074907_automation_r33_recommendation_jobs.sql",
    "20261027083913_automation_r33_retry_policy_guard.sql",
    "20261027085251_automation_r33_retained_job_receipts.sql",
  ])
    await f.db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  await f.db.exec(
    "update automation_v3_control set config=jsonb_set(config,'{repricer,mode}','\"Manual approval\"');with fresh as (select tenant_id,entity_id,data,gen_random_uuid()::text id from automation_v3_records where kind='observations') insert into automation_v3_records(tenant_id,kind,id,entity_id,data) select tenant_id,'observations',id,entity_id,jsonb_set(jsonb_set(data,'{observedAt}',to_jsonb(clock_timestamp())),'{id}',to_jsonb(id)) from fresh;",
  );
  const j = await f.rpc<{ id: string }>("recommendation_job_submit", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_key: randomUUID(),
    p_products: Array.from({ length: 30 }, (_, i) => "audit-" + i),
    p_semantics: "independent_batches",
  });
  job = j.id;
  await processRecommendationChunk(f.rpc, randomUUID());
  await processRecommendationChunk(f.rpc, randomUUID());
}, 30000);
afterAll(async () => {
  await f?.db.close();
});
it("identifies old checkpoint proposals as stale without weakening global revision checks", async () => {
  const old = await reviewJobResults(f.rpc, f.tenant, f.user, job, 0);
  expect(old.rows).toHaveLength(25);
  expect(old.rows.every((x) => x.assessment === "stale")).toBe(true);
  const current = await reviewJobResults(f.rpc, f.tenant, f.user, job, 1);
  expect(current.rows).toHaveLength(5);
  expect(current.rows.every((x) => x.assessment === "current")).toBe(true);
  expect(
    (
      await f.db.query<{ n: number }>(
        "select count(*)::int n from automation_v3_records where kind='approvals'",
      )
    ).rows[0].n,
  ).toBe(0);
});
it("regenerates only an explicit saved listing through durable operations and replays lost responses", async () => {
  const source = (await reviewJobResults(f.rpc, f.tenant, f.user, job, 0))
    .rows[0];
  const eventId = randomUUID();
  const first = await regenerateJobResult(
    f.rpc,
    f.tenant,
    f.user,
    job,
    0,
    source.savedProposalId,
    eventId,
  );
  const replay = await regenerateJobResult(
    f.rpc,
    f.tenant,
    f.user,
    job,
    0,
    source.savedProposalId,
    eventId,
  );
  expect(replay).toEqual(first);
  expect(first.changes.filter((x) => x.kind === "proposals")).toHaveLength(1);
  const updated = (
    await reviewJobResults(f.rpc, f.tenant, f.user, job, 0)
  ).rows.find((x) => x.productId === source.productId)!;
  expect(updated.assessment).toBe("current");
  expect(updated.current!.id).not.toBe(source.savedProposalId);
  expect(
    (
      await f.db.query<{ n: number }>(
        "select count(*)::int n from automation_v3_records where kind='approvals'",
      )
    ).rows[0].n,
  ).toBe(0);
});
it("rejects forged saved identities, actor/tenant substitution and cross-product intent replay", async () => {
  await expect(
    regenerateJobResult(
      f.rpc,
      f.tenant,
      f.user,
      job,
      0,
      randomUUID(),
      randomUUID(),
    ),
  ).rejects.toThrow();
  await expect(
    reviewJobResults(f.rpc, randomUUID(), f.user, job, 0),
  ).rejects.toThrow();
  await expect(
    reviewJobResults(f.rpc, f.tenant, randomUUID(), job, 0),
  ).rejects.toThrow();
  const rows = (await reviewJobResults(f.rpc, f.tenant, f.user, job, 0)).rows;
  const event = randomUUID();
  await regenerateJobResult(
    f.rpc,
    f.tenant,
    f.user,
    job,
    0,
    rows[1].savedProposalId,
    event,
  );
  await expect(
    regenerateJobResult(
      f.rpc,
      f.tenant,
      f.user,
      job,
      0,
      rows[2].savedProposalId,
      event,
    ),
  ).rejects.toThrow(/intent/i);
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
  "explicit regeneration preserves R1 %s output",
  async (strategy) => {
    await f.db.query(
      "update automation_v3_records set data=jsonb_set(data,'{strategy}',to_jsonb($1::text)) where kind='rules'",
      [strategy],
    );
    const source = (await reviewJobResults(f.rpc, f.tenant, f.user, job, 0))
        .rows[0],
      now = new Date().toISOString();
    let expected: ReturnType<typeof reprice> | undefined;
    const capture: Rpc = async <T>(
      name: string,
      args: Record<string, unknown>,
    ) => {
      const value = await f.rpc<T>(name, args);
      if (name === "automation_v3_decision_context") {
        const context = value as DecisionContext;
        expected = reprice(
          context.workspace,
          context.workspace.products[0],
          now,
        );
      }
      return value;
    };
    const receipt = await regenerateJobResult(
      capture,
      f.tenant,
      f.user,
      job,
      0,
      source.savedProposalId,
      randomUUID(),
      now,
    );
    expect(receipt.changes.find((x) => x.kind === "proposals")!.data).toEqual(
      expect.objectContaining(expected!),
    );
    expect(
      receipt.changes.every((x) =>
        ["proposals", "executions"].includes(x.kind),
      ),
    ).toBe(true);
  },
);
it("uses current protection/financial evidence and blocks emergency-stop regeneration", async () => {
  const source = (await reviewJobResults(f.rpc, f.tenant, f.user, job, 0))
    .rows[0];
  await f.db.query(
    "update automation_v3_records set data=jsonb_set(data,'{protected}','true') where kind='assignments' and id=$1",
    [source.productId],
  );
  const receipt = await regenerateJobResult(
    f.rpc,
    f.tenant,
    f.user,
    job,
    0,
    source.savedProposalId,
    randomUUID(),
  );
  const proposal = receipt.changes.find((x) => x.kind === "proposals")!
    .data as { status: string };
  expect(proposal.status).toBe("Rejected");
  await f.db.exec(
    "update automation_v3_control set config=jsonb_set(config,'{repricer,emergencyStop}','true')",
  );
  await expect(
    regenerateJobResult(
      f.rpc,
      f.tenant,
      f.user,
      job,
      0,
      source.savedProposalId,
      randomUUID(),
    ),
  ).rejects.toThrow(/stop/i);
});
