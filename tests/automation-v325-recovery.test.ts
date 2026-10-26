import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { r3Application } from "./fixtures/r3-application";
import { saveListingEdit } from "../server/automation-v3-repository";
import type { AutomationReceipt } from "../src/domain/automation-v3";
type Operation = {
  eventId: string;
  status: "pending" | "completed" | "cancelled" | "expired" | "missing";
  payload?: unknown;
  offers?: boolean;
  receipt?: AutomationReceipt;
};
let f: Awaited<ReturnType<typeof r3Application>>;
beforeAll(async () => {
  f = await r3Application();
  const rpc = f.rpc;
  // PostgreSQL aborts the surrounding test transaction after expected errors.
  f.rpc = async <T>(
    name: string,
    args: Record<string, unknown>,
  ): Promise<T> => {
    await f.db.exec("savepoint rpc_attempt");
    try {
      const value = await rpc<T>(name, args);
      await f.db.exec("release savepoint rpc_attempt");
      return value;
    } catch (error) {
      await f.db.exec(
        "rollback to savepoint rpc_attempt;release savepoint rpc_attempt",
      );
      throw error;
    }
  };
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
function payload() {
  return {
    eventId: randomUUID(),
    configVersion: 1,
    listingVersions: [{ productId: "audit-0", version: 1 }],
    action: { type: "pauseListings", productIds: ["audit-0"] },
  };
}
const prepare = (p: ReturnType<typeof payload>) =>
  f.rpc<Operation>("automation_v325_prepare", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_event: p.eventId,
    p_payload: p,
    p_offers: false,
  });
const status = (id: string, resume = false, actor = f.user) =>
  f.rpc<Operation>("automation_v325_operation", {
    p_tenant: f.tenant,
    p_actor: actor,
    p_event: id,
    p_resume: resume,
  });
const cancel = (id: string) =>
  f.rpc<Operation>("automation_v325_cancel", {
    p_tenant: f.tenant,
    p_actor: f.user,
    p_event: id,
  });
it("durably prepares exact intent and rejects changed reuse without a receipt", async () => {
  const p = payload();
  expect(await prepare(p)).toMatchObject({
    eventId: p.eventId,
    status: "pending",
    payload: p,
  });
  expect(await status(p.eventId)).toMatchObject({ status: "pending" });
  expect((await status(p.eventId)).payload).toBeUndefined();
  expect(await prepare(p)).toMatchObject({ status: "pending" });
  await expect(prepare({ ...p, configVersion: 2 })).rejects.toThrow(
    /intent changed/i,
  );
  expect(
    (await f.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(0);
});
it("commits once, purges stored request bodies and returns authoritative replay status", async () => {
  const p = payload();
  await prepare(p);
  const receipt = await saveListingEdit(
    f.rpc,
    f.tenant,
    f.user,
    p,
    "2026-10-13T10:00:00Z",
  );
  expect(await status(p.eventId)).toMatchObject({
    status: "completed",
    receipt,
  });
  expect((await status(p.eventId, true)).payload).toBeUndefined();
  expect(
    await saveListingEdit(f.rpc, f.tenant, f.user, p, "2026-10-13T10:00:00Z"),
  ).toEqual(receipt);
  expect(
    (await f.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(1);
  expect(
    (
      await f.db.query(
        "select payload from automation_v325_operations where id=$1",
        [p.eventId],
      )
    ).rows,
  ).toEqual([{ payload: null }]);
});
it("keeps prepared intent after a rolled-back attempt and supports one later commit", async () => {
  const p = payload();
  await prepare(p);
  await f.db.exec("savepoint interrupted");
  await saveListingEdit(f.rpc, f.tenant, f.user, p, "2026-10-13T10:00:00Z");
  await f.db.exec("rollback to savepoint interrupted");
  expect(await status(p.eventId, true)).toMatchObject({
    status: "pending",
    payload: p,
  });
  expect(
    (await f.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(0);
  await saveListingEdit(f.rpc, f.tenant, f.user, p, "2026-10-13T10:00:00Z");
  expect((await status(p.eventId)).status).toBe("completed");
});
it("cancellation fences old writers and unknown attempts before they arrive", async () => {
  const p = payload();
  await prepare(p);
  expect((await cancel(p.eventId)).status).toBe("cancelled");
  await expect(
    saveListingEdit(f.rpc, f.tenant, f.user, p, "2026-10-13T10:00:00Z"),
  ).rejects.toThrow(/cancelled/i);
  const late = payload();
  expect((await cancel(late.eventId)).status).toBe("cancelled");
  await expect(prepare(late)).rejects.toThrow(/cancelled/i);
  expect((await f.workspace()).automation.assignments[0].enabled).toBe(true);
  expect(
    (await f.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(0);
});
it("expiry blocks commits and pending discovery contains only the actor scope", async () => {
  const p = payload();
  await prepare(p);
  expect(
    await f.rpc("automation_v325_pending", {
      p_tenant: f.tenant,
      p_actor: f.user,
    }),
  ).toEqual([expect.objectContaining({ eventId: p.eventId, offers: false })]);
  await f.db.query(
    "update automation_v325_operations set expires_at=clock_timestamp()-interval '1 second' where id=$1",
    [p.eventId],
  );
  expect((await status(p.eventId, true)).status).toBe("expired");
  await expect(
    saveListingEdit(f.rpc, f.tenant, f.user, p, "2026-10-13T10:00:00Z"),
  ).rejects.toThrow(/expired/i);
  expect((await f.workspace()).automation.assignments[0].enabled).toBe(true);
});
it("denies another actor in the same tenant and direct client table/function access", async () => {
  const p = payload();
  await prepare(p);
  const other = randomUUID();
  await f.db.query("insert into auth.users(id) values($1)", [other]);
  await f.db.query(
    "update account_profiles set approval='approved' where user_id=$1",
    [other],
  );
  await f.db.query("insert into memberships values($1,$2,'owner')", [
    f.tenant,
    other,
  ]);
  await expect(status(p.eventId, false, other)).rejects.toThrow(
    /unavailable|denied/i,
  );
  expect(
    await f.rpc("automation_v325_pending", {
      p_tenant: f.tenant,
      p_actor: other,
    }),
  ).toEqual([]);
  const checks = await f.db.query<{ allowed: boolean }>(
    "select has_table_privilege('authenticated','public.automation_v325_operations','select') or has_function_privilege('anon','public.automation_v325_operation(uuid,uuid,uuid,boolean)','execute') allowed",
  );
  expect(checks.rows[0].allowed).toBe(false);
});
it("retains cancellation fences through API rollback and reapplication", async () => {
  const p = payload();
  await prepare(p);
  await cancel(p.eventId);
  const rollback = (
    await readFile("supabase/rollback/automation_v325_recovery.sql", "utf8")
  ).replace(/^begin;|commit;\s*$/g, "");
  await f.db.exec(rollback);
  await expect(saveListingEdit(f.rpc, f.tenant, f.user, p)).rejects.toThrow(
    /cancelled/i,
  );
  const migration = (
    await readFile(
      "supabase/migrations/20261026055843_automation_v325_recovery.sql",
      "utf8",
    )
  ).replace(/^begin;|commit;\s*$/g, "");
  await f.db.exec(migration);
  expect((await status(p.eventId)).status).toBe("cancelled");
});
it("retains original CAS when decision inputs change before recovery", async () => {
  const p = payload();
  await prepare(p);
  await f.db.query(
    "update products set data=jsonb_set(data,'{title}','\"Changed input\"') where tenant_id=$1 and id='audit-0'",
    [f.tenant],
  );
  await expect(
    saveListingEdit(
      f.rpc,
      f.tenant,
      f.user,
      (await status(p.eventId, true)).payload,
    ),
  ).rejects.toThrow(/changed/i);
  expect((await status(p.eventId)).status).toBe("pending");
  expect(
    (await f.db.query("select * from automation_v3_receipts")).rows,
  ).toHaveLength(0);
});
