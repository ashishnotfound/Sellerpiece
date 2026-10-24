import { afterAll, beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { qualificationDatabase } from "./fixtures/r25-database";
import {
  R2_MIGRATION,
  R2_TENANT as tenant,
  R2_USER as user,
} from "./fixtures/r2-database";
import { repricerAuditFixture } from "./fixtures/repricer-audit";
import type { AutomationSnapshot } from "../src/domain/automation-v3";
import { saveNormalizedAction } from "../server/automation-v3-actions";
import type { Rpc } from "../server/automation-v3-repository";
let db: PGlite;
beforeAll(async () => {
  ({ db } = await qualificationDatabase());
  await db.exec(await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"));
  await db.exec(
    "alter default privileges in schema public grant all on tables to service_role;alter default privileges in schema public grant all on sequences to service_role",
  );
  for (const file of [
    "20261023090829_automation_v3_incremental.sql",
    "20261023123534_automation_v3_repository.sql",
    "20261024075758_automation_v3_application.sql",
  ])
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  await db.query("insert into auth.users(id) values($1)", [user]);
  await db.query(
    "update account_profiles set approval='approved' where user_id=$1",
    [user],
  );
  await db.query("insert into tenants(id,name) values($1,'R3.1 synthetic')", [
    tenant,
  ]);
  await db.query("insert into memberships values($1,$2,'owner')", [
    tenant,
    user,
  ]);
  const { w, s } = repricerAuditFixture(2);
  s.revision = 1;
  for (const p of w.products)
    await db.query(
      "insert into products(tenant_id,id,marketplace,currency,data) values($1,$2,$3,$4,$5)",
      [tenant, p.id, p.marketplace, p.currency, JSON.stringify(p)],
    );
  await db.query("select save_automation_state($1,0,$2::jsonb,$3)", [
    tenant,
    JSON.stringify(s),
    user,
  ]);
  const hash = (
    await db.query<{ hash: string }>(
      "select encode(sha256(convert_to(data::text,'UTF8')),'hex') hash from automation_state where tenant_id=$1",
      [tenant],
    )
  ).rows[0].hash;
  await db.query("select activate_automation_v3($1,$2,1,$3)", [
    tenant,
    user,
    hash,
  ]);
}, 30000);
afterAll(async () => {
  await db?.close();
});
it("hydrates authoritative current state with versions without downloading retained histories", async () => {
  const result = (
    await db.query<{ data: AutomationSnapshot }>(
      "select automation_v3_snapshot($1,$2) data",
      [tenant, user],
    )
  ).rows[0].data;
  expect(result.state.assignments).toHaveLength(2);
  expect(result.state.models).toHaveLength(2);
  expect(result.listingVersions).toEqual({ "audit-0": 1, "audit-1": 1 });
  expect(result.generation).toBe(1);
  expect(result.state.modelHistory).toEqual([]);
  await expect(
    db.query("select automation_v3_snapshot($1,$2)", [
      tenant,
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ]),
  ).rejects.toThrow("access denied");
});
it("reads exact selected financial and safety context while excluding unrelated models", async () => {
  const data = (
    await db.query<{
      data: {
        workspace: {
          products: unknown[];
          automation: { models: { productId: string }[] };
        };
        generation: number;
      };
    }>("select automation_v3_decision_context($1,$2,$3,$4) data", [
      tenant,
      user,
      ["audit-0"],
      "2026-10-13T10:00:00Z",
    ])
  ).rows[0].data;
  expect(data.workspace.products).toHaveLength(1);
  expect(data.workspace.automation.models.map((m) => m.productId)).toEqual([
    "audit-0",
  ]);
  expect(data.generation).toBe(1);
});
const rpc: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
  const keys = Object.keys(args);
  return (
    await db.query<{ data: T }>(
      `select ${name}(${keys.map((k, i) => `${k}=>$${i + 1}`).join(",")}) data`,
      Object.values(args).map((v) =>
        v !== null && typeof v === "object" && !Array.isArray(v)
          ? JSON.stringify(v)
          : Array.isArray(v) && name !== "automation_v3_decision_context"
            ? JSON.stringify(v)
            : v,
      ),
    )
  ).rows[0].data;
};
it("persists selected recommendations and retries once without rewriting another SKU or canonical state", async () => {
  const canonical = (
    await db.query("select data from automation_state where tenant_id=$1", [
      tenant,
    ])
  ).rows;
  const other = (
    await db.query(
      "select * from automation_v3_records where tenant_id=$1 and entity_id='audit-1'",
      [tenant],
    )
  ).rows;
  const input = {
    eventId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    generation: 1,
    configVersion: 1,
    listingVersions: [{ productId: "audit-0", version: 1 }],
    action: { type: "run", module: "repricer", productIds: ["audit-0"] },
  };
  const receipt = await saveNormalizedAction(
    rpc,
    tenant,
    user,
    input,
    "2026-10-13T10:00:00Z",
  );
  expect(receipt.changes.some((c) => c.kind === "proposals")).toBe(true);
  expect(receipt.generation).toBe(2);
  expect(
    await saveNormalizedAction(
      rpc,
      tenant,
      user,
      input,
      "2026-10-13T10:01:00Z",
    ),
  ).toEqual(receipt);
  expect(
    (
      await db.query("select data from automation_state where tenant_id=$1", [
        tenant,
      ])
    ).rows,
  ).toEqual(canonical);
  expect(
    (
      await db.query(
        "select * from automation_v3_records where tenant_id=$1 and entity_id='audit-1'",
        [tenant],
      )
    ).rows,
  ).toEqual(other);
  await expect(
    saveNormalizedAction(
      rpc,
      tenant,
      user,
      { ...input, eventId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
      "2026-10-13T10:00:00Z",
    ),
  ).rejects.toThrow("changed");
});
