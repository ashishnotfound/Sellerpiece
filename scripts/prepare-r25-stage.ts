/** Synthetic, schema-isolated PostgreSQL qualification. Never target production. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import {
  R2_BASE,
  R2_MIGRATION,
  R2_TENANT,
  R2_OTHER,
  R2_USER,
} from "../tests/fixtures/r2-database";
import { repricerAuditFixture } from "../tests/fixtures/repricer-audit";
const folder = "benchmarks/r25";
await mkdir(folder, { recursive: true });
const remap = (s: string) =>
  s
    .replaceAll("public.", "sellerpiece_r25_v2.")
    .replace(/\bprivate\b/g, "sellerpiece_r25_v2_private")
    .replaceAll("auth.users", "sellerpiece_r25_v2.users");
const state = repricerAuditFixture(2).s;
state.revision = 1;
state.modelHistory = [structuredClone(state.models[0])];
state.executions = [
  {
    id: "retained-price",
    module: "repricer",
    entityId: "audit-0",
    actor: R2_USER,
    createdAt: "2026-10-23T00:00:00Z",
    action: "price",
    status: "Applied (simulation)",
    before: 10000,
    after: 9900,
    reason: "Synthetic retained history",
  },
];
state.protections = [{ kind: "SKU", value: "AUDIT-0" }];
state.approvals = [
  {
    id: "approval-retained",
    proposalId: "legacy",
    actor: R2_USER,
    createdAt: "2026-10-23T00:00:00Z",
    before: 100,
    after: 101,
    revision: 1,
  },
];
const literal = (v: unknown) =>
  "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb";
const header = `begin;
create schema sellerpiece_r25_v2;
revoke all on schema sellerpiece_r25_v2 from public,anon,authenticated;
grant usage on schema sellerpiece_r25_v2 to authenticated,service_role;
create table sellerpiece_r25_v2.users(id uuid primary key);
alter table sellerpiece_r25_v2.users enable row level security;
revoke all on sellerpiece_r25_v2.users from public,anon,authenticated;
commit;\n`;
const base = (
  await Promise.all(
    R2_BASE.map((f) => readFile("supabase/migrations/" + f, "utf8")),
  )
)
  .map(remap)
  .join("\n");
const seed = `begin;
insert into sellerpiece_r25_v2.users values('${R2_USER}'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into sellerpiece_r25_v2.tenants(id,name) values('${R2_TENANT}','Synthetic qualification'),('${R2_OTHER}','Foreign qualification');
insert into sellerpiece_r25_v2.memberships values('${R2_TENANT}','${R2_USER}','owner'),('${R2_OTHER}','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','owner');
insert into sellerpiece_r25_v2.products(tenant_id,id,marketplace,currency,data) values('${R2_TENANT}','audit-0','IN','INR','{"synthetic":true}'),('${R2_OTHER}','foreign-product','IN','INR','{"synthetic":true}');
insert into sellerpiece_r25_v2.orders(tenant_id,id,marketplace,currency,order_date,data) values('${R2_TENANT}','retained-order','IN','INR','2026-10-22','{"productId":"audit-0","units":1}');
set local role service_role;
select sellerpiece_r25_v2.save_automation_state('${R2_TENANT}',0,${literal(state)},'${R2_USER}');commit;`;
await writeFile(folder + "/setup.generated.sql", header + base + seed);
await writeFile(
  folder + "/optimized.generated.sql",
  remap(await readFile("supabase/migrations/" + R2_MIGRATION, "utf8")),
);
await writeFile(
  folder + "/rollback.generated.sql",
  remap(
    await readFile(
      "supabase/rollback/automation_projection_batching.sql",
      "utf8",
    ),
  ),
);
await writeFile(
  folder + "/expected-state.json",
  JSON.stringify(state, null, 2) + "\n",
);
console.log(
  "Generated development-only qualification SQL; no remote mutation.",
);
