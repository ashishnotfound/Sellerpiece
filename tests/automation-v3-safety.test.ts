import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { r3Application } from "./fixtures/r3-application";
import {
  saveNormalizedAction,
  type DecisionContext,
} from "../server/automation-v3-actions";
import type { AutomationAction } from "../server/automation-validation";
import { AUDIT_NOW } from "./fixtures/repricer-audit";
import { optimizeBudget, ppcGate } from "../src/domain/ppc";
import type { PpcRule } from "../src/domain/automation-types";
let f: Awaited<ReturnType<typeof r3Application>>;
beforeAll(async () => {
  f = await r3Application();
}, 30000);
afterAll(async () => {
  await f?.db.close();
});
beforeEach(async () => {
  await f.db.exec("begin");
});
afterEach(async () => {
  await f.db.exec("rollback");
});
async function perform(action: AutomationAction, ids: string[] = []) {
  const w = await f.workspace(),
    v = w.automationV3;
  return saveNormalizedAction(
    f.rpc,
    f.tenant,
    f.user,
    {
      eventId: randomUUID(),
      generation: v.generation,
      configVersion: v.configVersion,
      listingVersions: ids.map((productId) => ({
        productId,
        version: v.listingVersions[productId],
      })),
      action,
    },
    AUDIT_NOW,
  );
}
it("persists monotonic financial review/history and invalidates the separate PPC estimate", async () => {
  const w = await f.workspace(),
    old = w.automation.models[0];
  const financial = structuredClone(old.financial!);
  financial.revision++;
  await perform(
    {
      type: "financialModel",
      productId: "audit-0",
      expectedRevision: 1,
      financial,
      confirm: true,
    },
    ["audit-0"],
  );
  const next = await f.workspace();
  expect(next.automation.models[0].financial!.revision).toBe(2);
  expect(next.automation.models[0].confirmedAt).toBe("");
  const histories = (
    await f.db.query<{ data: unknown }>(
      "select data from automation_v3_records where tenant_id=$1 and kind='modelHistory'",
      [f.tenant],
    )
  ).rows;
  expect(histories).toEqual([{ data: old }]);
  expect(next.automationV3.listingVersions["audit-0"]).toBe(2);
});
it("records actionable recommendation and revalidates changed inputs before approval", async () => {
  const w = await f.workspace();
  await perform({
    type: "controls",
    module: "repricer",
    control: { ...w.automation.repricer, mode: "Manual approval" },
    confirm: true,
  });
  await perform({ type: "run", module: "repricer", productIds: ["audit-0"] }, [
    "audit-0",
  ]);
  const p = (await f.workspace()).automation.proposals.at(-1)!;
  expect(p.status).toBe("Recommended");
  expect(p.after).not.toBe(p.before);
  // A catalog writer invalidates the listing version. Even without a global
  // proposal revision change, approval must re-evaluate the current COGS.
  await f.db.query(
    "update products set data=jsonb_set(data,'{cost}','4000') where tenant_id=$1 and id='audit-0'",
    [f.tenant],
  );
  await perform({ type: "approve", proposalIds: [p.id], confirm: true }, [
    "audit-0",
  ]);
  expect((await f.workspace()).automation.proposals.at(-1)).toMatchObject({
    status: "Rejected",
    rejection: expect.stringContaining("COGS changed"),
  });
  expect((await f.workspace()).products[0].price).toBe(10000);
});
it("hydrates an old legacy model's prior financial revision without rewriting its historical body", async () => {
  const w = await f.workspace(),
    old = w.automation.models[0],
    legacy = { ...old };
  delete legacy.financial;
  await f.rpc("automation_v3_commit", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_event: randomUUID(),
    p_intent: { type: "synthetic-old-import" },
    p_config_version: 1,
    p_versions: [{ productId: "audit-0", version: 1 }],
    p_changes: [
      { kind: "modelHistory", id: "old-review", expectedVersion: 0, data: old },
      { kind: "models", id: "audit-0", expectedVersion: 1, data: legacy },
    ],
  });
  const hydrated = await f.workspace();
  expect(hydrated.automationV3.financialRevisions?.["audit-0"]).toBe(1);
  const financial = { ...old.financial!, revision: 2 };
  await perform(
    {
      type: "financialModel",
      productId: "audit-0",
      expectedRevision: 1,
      financial,
      confirm: true,
    },
    ["audit-0"],
  );
  expect((await f.workspace()).automation.models[0].financial!.revision).toBe(
    2,
  );
});
it("persists provider-shaped observations with immutable retry receipts without invoking a provider", async () => {
  const w = await f.workspace(),
    v = w.automationV3,
    observation = {
      ...w.automation.observations[0],
      id: "new-synthetic-observation",
    };
  const input = {
    eventId: randomUUID(),
    generation: v.generation,
    configVersion: v.configVersion,
    listingVersions: [
      { productId: "audit-0", version: v.listingVersions["audit-0"] },
    ],
    action: { type: "run", module: "repricer", productIds: ["audit-0"] },
  };
  const first = await saveNormalizedAction(
    f.rpc,
    f.tenant,
    f.user,
    input,
    AUDIT_NOW,
    observation,
  );
  expect(first.changes.filter((c) => c.kind === "observations")).toHaveLength(
    1,
  );
  expect(first.listingVersions["audit-0"]).toBe(2);
  expect(
    await saveNormalizedAction(
      f.rpc,
      f.tenant,
      f.user,
      input,
      AUDIT_NOW,
      observation,
    ),
  ).toEqual(first);
  expect(
    (
      await f.db.query(
        "select * from automation_v3_records where kind='observations' and id='new-synthetic-observation'",
      )
    ).rows,
  ).toHaveLength(1);
});
it("loads real PPC budget evidence and global campaign spending in the scoped SQL context", async () => {
  const managed = {
    id: "campaign-0",
    name: "Synthetic PPC",
    productId: "audit-0",
    marketplace: "IN",
    currency: "INR",
    budget: 10000,
    state: "Active",
    type: "Sponsored Products",
    observedAt: AUDIT_NOW,
  };
  const rule: PpcRule = {
    id: "ppc-rule",
    name: "Synthetic safety",
    campaignId: "campaign-0",
    enabled: true,
    priority: 1,
    targetAcosBps: 2000,
    desiredMarginBps: 1000,
    minBid: 100,
    maxBid: 3000,
    changeBps: 1000,
    minClicks: 20,
    minOrders: 2,
    minSpend: 100,
    lookbackDays: 14,
    cooldownMinutes: 60,
    dailyLimit: 5,
    staleMinutes: 60,
    budgetStepBps: 1000,
  };
  const base = {
    ...managed,
    status: "Active",
    daily: Array.from({ length: 14 }, (_, i) => ({
      date: `2026-10-${String(i + 1).padStart(2, "0")}`,
      spend: 9000,
      sales: 100000,
      clicks: 40,
      orders: 4,
      impressions: 1000,
    })),
  };
  await f.db.query(
    "insert into campaigns(tenant_id,id,data) values($1,$2,$3)",
    [f.tenant, base.id, JSON.stringify(base)],
  );
  const v = (await f.workspace()).automationV3;
  const w = await f.workspace();
  await f.rpc("automation_v3_commit", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_event: randomUUID(),
    p_intent: { type: "synthetic-ppc" },
    p_config_version: v.configVersion,
    p_versions: [],
    p_changes: [
      { kind: "campaigns", id: managed.id, expectedVersion: 0, data: managed },
      { kind: "ppcRules", id: rule.id, expectedVersion: 0, data: rule },
    ],
    p_config: {
      repricer: w.automation.repricer,
      ppc: {
        ...w.automation.ppc,
        enabled: true,
        mode: "Recommendations",
        spendLimit: 100000000,
      },
      protections: [],
    },
  });
  const c = await f.rpc<DecisionContext>("automation_v3_decision_context", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_products: ["audit-0"],
    p_now: AUDIT_NOW,
  });
  const decision = optimizeBudget(
    c.workspace,
    c.workspace.automation!.campaigns[0],
    AUDIT_NOW,
  );
  expect(decision.rejection).toBeUndefined();
  expect(decision.after).toBe(11000);
  // A different campaign's same-day spend must still participate in this
  // selected campaign's safety cap, and must invalidate the read context.
  const generation = c.generation;
  await f.db.query(
    "insert into campaigns(tenant_id,id,data) values($1,'unrelated-campaign',$2)",
    [
      f.tenant,
      JSON.stringify({
        ...base,
        id: "unrelated-campaign",
        productId: "audit-1",
        daily: [{ ...base.daily[0], date: "2026-10-13", spend: 100000000 }],
      }),
    ],
  );
  const changed = await f.rpc<DecisionContext>(
    "automation_v3_decision_context",
    {
      p_tenant: f.tenant,
      p_actor: f.user,
      p_products: ["audit-0"],
      p_now: AUDIT_NOW,
    },
  );
  expect(changed.generation).toBeGreaterThan(generation);
  expect(
    ppcGate(changed.workspace, "campaign-0", "campaign-0", AUDIT_NOW, rule),
  ).toContain("daily spending limit");
});
it("persists rejection and stop without requiring catalog history, and prevents assigned-profile deletion", async () => {
  await perform({ type: "run", module: "repricer", productIds: ["audit-0"] }, [
    "audit-0",
  ]);
  const p = (await f.workspace()).automation.proposals.at(-1)!;
  await perform({ type: "reject", proposalId: p.id }, ["audit-0"]);
  expect((await f.workspace()).automation.proposals.at(-1)!.rejection).toBe(
    "Rejected by seller",
  );
  await expect(
    perform({ type: "deleteRule", ruleId: "audit-rule", confirm: true }),
  ).rejects.toThrow("Unassign");
  await perform({ type: "stop" });
  const stopped = await f.workspace();
  expect(stopped.automation.repricer.emergencyStop).toBe(true);
  expect(stopped.automation.ppc.emergencyStop).toBe(true);
});
it("pins generation between context and commit and rolls back an interrupted transaction", async () => {
  const c = await f.rpc<DecisionContext>("automation_v3_decision_context", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_products: ["audit-0"],
    p_now: AUDIT_NOW,
  });
  await perform({ type: "stop" });
  await expect(
    f.rpc("automation_v3_decision_commit", {
      p_tenant: f.tenant,
      p_actor: f.user,
      p_event: randomUUID(),
      p_intent: { type: "test" },
      p_generation: c.generation,
      p_config_version: c.configVersion,
      p_versions: c.listingVersions,
      p_changes: [],
    }),
  ).rejects.toThrow("changed");
  // Recover the failed SQL statement's transaction before independent checks.
  await f.db.exec("rollback;begin;savepoint interrupted");
  await perform({ type: "stop" });
  await f.db.exec("rollback to interrupted");
  expect((await f.workspace()).automation.repricer.emergencyStop).toBe(false);
  expect(
    (await f.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(0);
});
it("denies public/client RPCs and direct foreign tenant reads through actual database roles", async () => {
  const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await f.db.query("insert into auth.users(id) values($1)", [other]);
  await f.db.query("insert into auth.sessions(id,user_id) values($1,$1)", [
    other,
  ]);
  await f.db.query(
    "update account_profiles set approval='approved' where user_id=$1",
    [other],
  );
  await f.db.query(
    "insert into tenants(id,name) values($1,'Independent tenant')",
    [other],
  );
  await f.db.query("insert into memberships values($1,$1,'owner')", [other]);
  await f.db.query(
    "insert into automation_v3_control(tenant_id,generation,config,collections) select $1,generation,config,collections from automation_v3_control where tenant_id=$2",
    [other, f.tenant],
  );
  await f.db.query(
    "insert into automation_v3_records(tenant_id,kind,id,entity_id,data) select $1,kind,id,entity_id,data from automation_v3_records where tenant_id=$2",
    [other, f.tenant],
  );
  const privileges = (
    await f.db.query<{ allowed: boolean }>(
      "select has_function_privilege('authenticated','public.automation_v3_decision_context(uuid,uuid,text[],timestamptz,boolean)','execute') allowed",
    )
  ).rows;
  expect(privileges).toEqual([{ allowed: false }]);
  await f.db.query("select set_config('request.jwt.claim.sub',$1,true)", [
    other,
  ]);
  await f.db.query("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ session_id: other }),
  ]);
  await f.db.exec("set local role authenticated");
  expect(
    (
      await f.db.query(
        "select * from automation_v3_records where tenant_id=$1",
        [f.tenant],
      )
    ).rows,
  ).toHaveLength(0);
  expect(
    (
      await f.db.query(
        "select * from automation_v3_records where tenant_id=$1",
        [other],
      )
    ).rows.length,
  ).toBeGreaterThan(0);
});
it("does not exempt actual price events from listing CAS even when a SKU is named all", async () => {
  await expect(
    f.rpc("automation_v3_commit", {
      p_tenant: f.tenant,
      p_actor: f.user,
      p_event: randomUUID(),
      p_intent: { type: "price" },
      p_config_version: 1,
      p_versions: [],
      p_changes: [
        {
          kind: "executions",
          id: "price-event",
          expectedVersion: 0,
          data: {
            id: "price-event",
            module: "repricer",
            entityId: "all",
            action: "price",
            status: "Recommended",
          },
        },
      ],
    }),
  ).rejects.toThrow("Listing version required");
});
it("rolls back current normalized configuration and decisions without resurrecting the archive", async () => {
  await perform({ type: "stop" });
  const w = await f.workspace();
  const current = await f.rpc("automation_v3_export", {
    p_tenant: f.tenant,
    p_actor: f.user,
  });
  await f.rpc("deactivate_automation_v3", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_generation: w.automationV3.generation,
  });
  const canonical = (
    await f.db.query<{ data: Record<string, unknown> }>(
      "select data from automation_state where tenant_id=$1",
      [f.tenant],
    )
  ).rows[0].data;
  expect(canonical).toEqual({ ...(current as object), revision: 2 });
  expect((canonical.repricer as { emergencyStop: boolean }).emergencyStop).toBe(
    true,
  );
});
