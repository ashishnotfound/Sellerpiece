import { readFile } from "node:fs/promises";
import { qualificationDatabase } from "./r25-database";
import { R2_MIGRATION, R2_TENANT, R2_USER } from "./r2-database";
import { repricerAuditFixture } from "./repricer-audit";
import type { Rpc } from "../../server/automation-v3-repository";
import type { AutomationSnapshot } from "../../src/domain/automation-v3";

/** In-process PostgreSQL with synthetic identities. No remote client or secrets. */
export async function r3Application(
  count = 2,
  options?: {
    database: Awaited<ReturnType<typeof qualificationDatabase>>["db"];
    tenant: string;
    actor: string;
    sellerId: string;
  },
  connectionTimezone?: "UTC",
) {
  const db = options?.database ?? (await qualificationDatabase()).db;
  if (connectionTimezone === "UTC") await db.exec("set timezone='UTC'");
  if (!options) {
    await db.exec(
      await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"),
    );
    await db.exec(
      "alter default privileges in schema public grant all on tables to service_role;alter default privileges in schema public grant all on sequences to service_role",
    );
    for (const file of [
      "20261023090829_automation_v3_incremental.sql",
      "20261023123534_automation_v3_repository.sql",
      "20261024075758_automation_v3_application.sql",
      "20261024144920_automation_v325_loading.sql",
      "20261026055843_automation_v325_recovery.sql",
      "20261026092155_automation_v325_invalidation_batching.sql",
    ])
      await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  }
  const tenant = options?.tenant ?? R2_TENANT,
    user = options?.actor ?? R2_USER,
    seller = options?.sellerId ?? "synthetic-seller",
    { w, s } = repricerAuditFixture(count);
  w.tenantId = tenant;
  s.revision = 1;
  await db.query("insert into auth.users(id) values($1)", [user]);
  await db.query(
    "update account_profiles set approval='approved' where user_id=$1",
    [user],
  );
  await db.query(
    "insert into tenants(id,name) values($1,'R3 application synthetic')",
    [tenant],
  );
  await db.query("insert into memberships values($1,$2,'owner')", [
    tenant,
    user,
  ]);
  await db.query(
    "insert into private.credentials(tenant_id,provider,encrypted_token,seller_id,region,marketplace,updated_at) values($1,'sp','synthetic-unusable',$2,'IN','IN','2026-10-13T10:00:00Z')",
    [tenant, seller],
  );
  const revision = (
    await db.query<{ revision: string }>(
      "select to_jsonb(updated_at)#>>'{}' revision from private.credentials where tenant_id=$1",
      [tenant],
    )
  ).rows[0].revision;
  w.repricerAccount = {
    sellerId: seller,
    marketplace: "IN",
    revision,
  };
  for (const m of s.models) {
    m.source = "Seller estimate";
    m.financial!.source = "Seller reviewed";
    Object.assign(m.financial!.identity, {
      tenantId: tenant,
      sellerId: seller,
      accountRevision: revision,
    });
  }
  for (const o of s.observations) {
    o.source = "Amazon";
    o.quality!.confidence = "Provider";
    Object.assign(o.binding!, {
      tenantId: tenant,
      sellerId: seller,
      accountRevision: revision,
    });
  }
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
  const rpc: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const values = Object.entries(args).map(([key, value]) =>
      value !== null && typeof value === "object" && key !== "p_products"
        ? JSON.stringify(value)
        : value,
    );
    return (
      await db.query<{ data: T }>(
        `select ${name}(${Object.keys(args)
          .map((key, i) => `${key}=>$${i + 1}`)
          .join(",")}) data`,
        values,
      )
    ).rows[0].data;
  };
  async function workspace(options?: { compact?: boolean }) {
    const { state, ...versions } = await rpc<AutomationSnapshot>(
      options?.compact ? "automation_v3_bootstrap" : "automation_v3_snapshot",
      { p_tenant: tenant, p_actor: user },
    );
    return {
      ...structuredClone(w),
      mode: "live" as const,
      automation: state,
      automationV3: versions,
    };
  }
  return { db, rpc, workspace, tenant, user };
}
