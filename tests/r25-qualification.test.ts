import { expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { qualificationDatabase } from "./fixtures/r25-database";
import {
  R2_MIGRATION,
  R2_TENANT as tenant,
  R2_OTHER as other,
  R2_USER as user,
} from "./fixtures/r2-database";
import { repricerAuditFixture } from "./fixtures/repricer-audit";

it("qualifies the exact R2 migration against every deployed migration and restores a pre-migration backup", async () => {
  const { db, migrations } = await qualificationDatabase();
  let restored: PGlite | undefined;
  try {
    expect(migrations).toHaveLength(24);
    await db.query("insert into auth.users(id) values($1)", [user]);
    await db.query(
      "insert into tenants(id,name) values($1,'Qualification'),($2,'Foreign')",
      [tenant, other],
    );
    await db.query("insert into memberships values($1,$2,'owner')", [
      tenant,
      user,
    ]);
    const { w: workspace, s: state } = repricerAuditFixture(2);
    state.revision = 1;
    state.approvals.push({
      id: "retained-approval",
      proposalId: "legacy",
      actor: user,
      createdAt: "2026-10-23T00:00:00Z",
      before: 100,
      after: 101,
      revision: 1,
    });
    state.protections.push({ kind: "SKU", value: workspace.products[0].sku });
    state.modelHistory = [structuredClone(state.models[0])];
    state.executions.push({
      id: "retained-price",
      module: "repricer",
      entityId: workspace.products[0].id,
      actor: user,
      createdAt: "2026-10-23T00:00:00Z",
      action: "price",
      status: "Applied (simulation)",
      before: 10000,
      after: 9900,
      reason: "Synthetic retained history",
    });
    for (const product of workspace.products)
      await db.query(
        "insert into products(tenant_id,id,marketplace,currency,data) values($1,$2,$3,$4,$5)",
        [
          tenant,
          product.id,
          product.marketplace,
          product.currency,
          JSON.stringify(product),
        ],
      );
    await db.query(
      "insert into orders(tenant_id,id,marketplace,currency,order_date,data) values($1,'retained-order','IN','INR','2026-10-22','{\"productId\":\"audit-0\",\"units\":1}')",
      [tenant],
    );
    const save = async (expected: number, s: unknown) => {
      await db.exec("set role service_role");
      try {
        return await db.query(
          "select save_automation_state($1,$2,$3::jsonb,$4)",
          [tenant, expected, JSON.stringify(s), user],
        );
      } finally {
        await db.exec("reset role");
      }
    };
    await save(0, state);
    await db.exec(`create temp table qualification_marker(id int);create function pg_temp.qualification_snapshot() returns jsonb language plpgsql as $$
    declare t text; rows jsonb; result jsonb:='{}'; begin
    for t in select tablename from pg_tables where schemaname='public' order by tablename loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),''[]''::jsonb) from public.%I x',t) into rows;
    result:=result||jsonb_build_object(t,rows);end loop;return result;end $$;`);
    // The backup restores permanent data, not temporary helpers. Recreate only the verifier.
    const snapshot = async (d: PGlite) => {
      const result = await d.query<{ tables: Record<string, unknown[]> }>(
        "select pg_temp.qualification_snapshot() tables",
      );
      return result.rows[0].tables;
    };
    const before = await snapshot(db),
      backup = await db.dumpDataDir();
    expect(backup.size).toBeGreaterThan(1000);
    restored = new PGlite({ loadDataDir: backup });
    const helper = (
      await db.query<{ definition: string }>(
        "select pg_get_functiondef('pg_temp.qualification_snapshot()'::regprocedure) definition",
      )
    ).rows[0].definition;
    await restored.exec("create temp table qualification_marker(id int)");
    await restored.exec(helper.replace(/pg_temp_\d+/g, "pg_temp"));
    expect(await snapshot(restored)).toEqual(before);
    await db.exec(
      await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"),
    );
    expect(await snapshot(db)).toEqual(before);
    const large = {
      ...state,
      revision: 2,
      assignments: Array.from({ length: 5000 }, (_, i) => ({
        ...state.assignments[0],
        productId: "qualification-" + i,
      })),
    };
    await save(1, large);
    expect(
      (
        await db.query(
          "select count(*)::int n from repricing_assignments where tenant_id=$1",
          [tenant],
        )
      ).rows,
    ).toEqual([{ n: 5002 }]);
    expect(
      (
        await db.query("select data from automation_state where tenant_id=$1", [
          tenant,
        ])
      ).rows,
    ).toEqual([{ data: large }]);
    const stable = await snapshot(db);
    await expect(save(1, { ...large, revision: 2 })).rejects.toThrow("changed");
    await expect(
      save(2, { ...large, revision: 3, assignments: [{}] }),
    ).rejects.toThrow();
    expect(await snapshot(db)).toEqual(stable);
    await db.query(
      "update memberships set role='viewer' where tenant_id=$1 and user_id=$2",
      [tenant, user],
    );
    await expect(save(2, { ...large, revision: 3 })).rejects.toThrow("Writer");
    await db.query(
      "update memberships set role='admin' where tenant_id=$1 and user_id=$2",
      [tenant, user],
    );
    await save(2, { ...large, revision: 3 });
    const beforeRollback = await snapshot(db);
    await db.exec(
      await readFile(
        "supabase/rollback/automation_projection_batching.sql",
        "utf8",
      ),
    );
    expect(await snapshot(db)).toEqual(beforeRollback);
    await save(3, { ...large, revision: 4 });
    expect((await snapshot(db)).competitor_observations).toEqual(
      before.competitor_observations,
    );
    expect((await snapshot(db)).seller_approvals).toEqual(
      before.seller_approvals,
    );
    expect(
      (
        await db.query("select data from automation_state where tenant_id=$1", [
          tenant,
        ])
      ).rows,
    ).toEqual([{ data: { ...large, revision: 4 } }]);
    await db.exec(
      await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"),
    );
    await save(4, { ...large, revision: 5 });
    expect((await snapshot(db)).audit_logs).toHaveLength(
      before.audit_logs.length + 4,
    );
    for (const key of [
      "products",
      "orders",
      "price_history",
      "repricing_events",
      "automation_execution_logs",
    ]) {
      expect(before[key].length).toBeGreaterThan(0);
      expect((await snapshot(db))[key]).toEqual(before[key]);
    }
  } finally {
    await restored?.close();
    await db.close();
  }
}, 30000);
