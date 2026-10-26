import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, it } from "vitest";
import { r3Application } from "./fixtures/r3-application";
import type { AutomationSnapshot } from "../src/domain/automation-v3";
let f: Awaited<ReturnType<typeof r3Application>>;
beforeAll(async () => {
  f = await r3Application(101);
}, 30000);
afterAll(async () => {
  await f?.db.close();
});
it("bootstraps shared configuration without full-catalog financial or observation bodies", async () => {
  const snapshot = await f.rpc<AutomationSnapshot>("automation_v3_bootstrap", {
    p_tenant: f.tenant,
    p_actor: f.user,
  });
  expect(snapshot.state.assignments).toHaveLength(101);
  expect(snapshot.state.models).toEqual([]);
  expect(snapshot.state.observations).toEqual([]);
  expect(snapshot.listingVersions["audit-100"]).toBe(1);
  expect(snapshot).toMatchObject({
    details: "lazy",
    generation: 1,
    configVersion: 1,
  });
});
it("loads exact bounded listing details and denies foreign readers", async () => {
  const details = await f.rpc<AutomationSnapshot>("automation_v3_details", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_products: ["audit-100", "audit-0"],
  });
  expect(details.state.models.map((m) => m.productId).sort()).toEqual([
    "audit-0",
    "audit-100",
  ]);
  expect(details.state.models[0].financial?.revision).toBe(1);
  expect(details.state.observations).toHaveLength(2);
  await expect(
    f.rpc("automation_v3_details", {
      p_tenant: f.tenant,
      p_actor: f.user,
      p_products: Array.from({ length: 101 }, (_, i) => "audit-" + i),
    }),
  ).rejects.toThrow(/capacity|100|selection/i);
  await expect(
    f.rpc("automation_v3_details", {
      p_tenant: f.tenant,
      p_actor: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      p_products: ["audit-0"],
    }),
  ).rejects.toThrow(/access denied/i);
});

it("preserves the PPC flat cost estimate without shipping reviewed fee bodies", async () => {
  await f.db.exec("begin");
  try {
    const full = (await f.workspace()).automation.models[0];
    await f.db.query(
      "insert into automation_v3_records(tenant_id,kind,id,entity_id,data) values($1,'campaigns','ppc-test','audit-0',$2::jsonb)",
      [
        f.tenant,
        JSON.stringify({
          id: "ppc-test",
          productId: "audit-0",
          name: "Synthetic",
          marketplace: "IN",
          currency: "INR",
          budget: 100,
          state: "Paused",
          type: "Sponsored Products",
          observedAt: "2026-10-13T10:00:00Z",
        }),
      ],
    );
    const compact = await f.workspace({ compact: true });
    expect(compact.automation.models).toHaveLength(1);
    const { financial, ...flat } = full;
    expect(compact.automation.models[0]).toEqual({
      ...flat,
      reviewedRevision: financial!.revision,
    });
    expect(compact.automation.models[0].confirmedAt).toBe(full.confirmedAt);
  } finally {
    await f.db.exec("rollback");
  }
});
it("revokes client execution and rolls back loading functions without altering current state", async () => {
  const before = await f.workspace();
  const grants = await f.db.query<{ allowed: boolean }>(
    "select has_function_privilege('authenticated','public.automation_v3_bootstrap(uuid,uuid)','execute') or has_function_privilege('anon','public.automation_v3_details(uuid,uuid,text[])','execute') allowed",
  );
  expect(grants.rows[0].allowed).toBe(false);
  {
    await f.db.exec(
      await readFile("supabase/rollback/automation_v325_loading.sql", "utf8"),
    );
    expect(await f.workspace()).toEqual(before);
    await expect(f.workspace({ compact: true })).rejects.toThrow(
      /does not exist/,
    );
    await f.db.exec(
      await readFile(
        "supabase/migrations/20261024144920_automation_v325_loading.sql",
        "utf8",
      ),
    );
    expect((await f.workspace({ compact: true })).automationV3.details).toBe(
      "lazy",
    );
  }
});

it("bootstrap supports deleted listing tombstones and an empty catalog", async () => {
  const small = await r3Application(2);
  try {
    await small.db.query(
      "delete from products where tenant_id=$1 and id='audit-1'",
      [small.tenant],
    );
    expect(
      (await small.workspace({ compact: true })).automation.models,
    ).toEqual([]);
    const existing = await small.rpc<AutomationSnapshot>(
      "automation_v3_details",
      { p_tenant: small.tenant, p_actor: small.user, p_products: ["audit-0"] },
    );
    expect(existing.state.models.map((m) => m.productId)).toEqual(["audit-0"]);
    await small.db.query(
      "delete from products where tenant_id=$1 and id='audit-0'",
      [small.tenant],
    );
    expect(
      (await small.workspace({ compact: true })).automation.models,
    ).toEqual([]);
  } finally {
    await small.db.close();
  }
});
