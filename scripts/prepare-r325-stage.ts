/** Dedicated development schemas only; auth.users and existing experiments untouched. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { repricerAuditFixture } from "../tests/fixtures/repricer-audit";
const dir = "benchmarks/r325",
  schema = "sellerpiece_r325_20261026",
  privateSchema = schema + "_private";
await mkdir(dir, { recursive: true });
const quote = (v: unknown) =>
  "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb";
const remap = (s: string) =>
  s
    .replaceAll("public.", schema + ".")
    .replace(/\bprivate\b/g, privateSchema)
    .replaceAll("auth.users", schema + ".users");
const files = [
  "20261023090829_automation_v3_incremental.sql",
  "20261023123534_automation_v3_repository.sql",
  "20261024075758_automation_v3_application.sql",
  "20261024144920_automation_v325_loading.sql",
  "20261026055843_automation_v325_recovery.sql",
  "20261026092155_automation_v325_invalidation_batching.sql",
];
const historicalBase = await readFile(
  "benchmarks/r25/setup.generated.sql",
  "utf8",
);
const seedBoundary = historicalBase.indexOf(
  "\nbegin;\ninsert into sellerpiece_r25_v2.users",
);
if (seedBoundary < 0)
  throw new Error("Historical schema/seed boundary unavailable");
const identities = `begin;
insert into ${schema}.users values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into ${schema}.tenants(id,name) values('11111111-1111-4111-8111-111111111111','R325 synthetic A'),('22222222-2222-4222-8222-222222222222','R325 synthetic B');
insert into ${schema}.memberships values('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','owner'),('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','owner');commit;`;
const parts = [
  historicalBase
    .slice(0, seedBoundary)
    .replaceAll("sellerpiece_r25_v2", schema),
  (await readFile("benchmarks/r25/optimized.generated.sql", "utf8")).replaceAll(
    "sellerpiece_r25_v2",
    schema,
  ),
  identities,
  `begin;
create table ${schema}.account_profiles(user_id uuid primary key references ${schema}.users(id),approval text not null);
alter table ${schema}.account_profiles enable row level security;
revoke all on ${schema}.account_profiles from public,anon,authenticated;grant select on ${schema}.account_profiles to service_role;
insert into ${schema}.account_profiles select id,'approved' from ${schema}.users;
-- SQL claim fixture only, intentionally NOT managed-session qualification.
create function ${privateSchema}.active_seller_session() returns boolean language sql stable security invoker set search_path='' as $$select auth.uid() is not null$$;
revoke all on function ${privateSchema}.active_seller_session() from public,anon,authenticated;grant execute on function ${privateSchema}.active_seller_session() to service_role;
commit;`,
];
for (const file of files)
  parts.push(remap(await readFile("supabase/migrations/" + file, "utf8")));
parts.push(`begin;
create table ${privateSchema}.qualification_results(id text primary key,data jsonb not null);
alter table ${privateSchema}.qualification_results enable row level security;
revoke all on ${privateSchema}.qualification_results from public,anon,authenticated;
grant select,insert,update on ${privateSchema}.qualification_results to service_role;
create function ${privateSchema}.measure_read(p_tenant uuid,p_actor uuid,p_kind text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare started timestamptz:=clock_timestamp();body jsonb;
begin
 if p_kind='bootstrap' then body:=${schema}.automation_v3_bootstrap(p_tenant,p_actor);
 elsif p_kind='details' then body:=${schema}.automation_v3_details(p_tenant,p_actor,array['audit-0']);
 else body:=${schema}.automation_v3_page(p_tenant,p_actor,'observations',null,50,'audit-0');end if;
 return jsonb_build_object('serverMs',extract(epoch from clock_timestamp()-started)*1000,'jsonbTextBytes',octet_length(body::text));
end $$;
revoke all on function ${privateSchema}.measure_read(uuid,uuid,text) from public,anon,authenticated;
grant execute on function ${privateSchema}.measure_read(uuid,uuid,text) to service_role;
commit;`);
await writeFile(dir + "/stage.generated.sql", parts.join("\n"));
const seeds = ["begin;"];
for (const [tenant, actor, seller] of [
  [
    "11111111-1111-4111-8111-111111111111",
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "synthetic-a",
  ],
  [
    "22222222-2222-4222-8222-222222222222",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "synthetic-b",
  ],
]) {
  const { w, s } = repricerAuditFixture(1);
  s.revision = 1;
  for (const m of s.models) {
    m.source = "Seller estimate";
    m.financial!.source = "Seller reviewed";
    Object.assign(m.financial!.identity, {
      tenantId: tenant,
      sellerId: seller,
      accountRevision: "2026-10-13T10:00:00+00:00",
    });
  }
  for (const o of s.observations) {
    o.source = "Amazon";
    o.quality!.confidence = "Provider";
    Object.assign(o.binding!, {
      tenantId: tenant,
      sellerId: seller,
      accountRevision: "2026-10-13T10:00:00+00:00",
    });
  }
  seeds.push(`insert into ${privateSchema}.credentials(tenant_id,provider,encrypted_token,seller_id,region,marketplace,updated_at) values('${tenant}','sp','synthetic-unusable','${seller}','IN','IN','2026-10-13T10:00:00Z');
insert into ${schema}.products(tenant_id,id,marketplace,currency,data) select '${tenant}','audit-'||g,'IN','INR',${quote(w.products[0])}||jsonb_build_object('id','audit-'||g,'sku','AUDIT-'||g,'asin','B'||lpad(g::text,9,'0'),'name','Audit synthetic '||g) from generate_series(0,99) g;
with prototypes as(select ${quote(s.models[0])} m,${quote(s.observations[0])} o,${quote(s.assignments[0])} a),state as(
 select ${quote({ ...s, models: [], observations: [], assignments: [] })}||jsonb_build_object(
 'assignments',jsonb_agg(a||jsonb_build_object('productId',p.id) order by p.id),
 'models',jsonb_agg(m||jsonb_build_object('productId',p.id,'financial',m->'financial'||jsonb_build_object('identity',m->'financial'->'identity'||jsonb_build_object('productId',p.id,'sku',p.data->>'sku','asin',p.data->>'asin'))) order by p.id),
 'observations',jsonb_agg(o||jsonb_build_object('id','obs-'||p.id,'productId',p.id,'binding',o->'binding'||jsonb_build_object('productId',p.id,'sku',p.data->>'sku','asin',p.data->>'asin')) order by p.id)) body
 from ${schema}.products p cross join prototypes where p.tenant_id='${tenant}' group by m,o,a)
select ${schema}.save_automation_state('${tenant}',0,body,'${actor}') from state;
select ${schema}.activate_automation_v3('${tenant}','${actor}',(select revision from ${schema}.automation_state where tenant_id='${tenant}'),(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from ${schema}.automation_state where tenant_id='${tenant}'));`);
}
seeds.push("commit;");
await writeFile(dir + "/seed.generated.sql", seeds.join("\n"));
await writeFile(
  dir + "/manifest.json",
  JSON.stringify(
    {
      schema,
      privateSchema,
      migrations: files,
      syntheticListingsPerTenant: 100,
      managedAuth: false,
      restriction:
        "Existing labs only. No public/Auth/Core objects modified. SQL claim fixtures do not prove managed sessions or PostgREST.",
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify({ schema, files: 3, managedAuth: false }));
