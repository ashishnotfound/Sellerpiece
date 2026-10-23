/** Development-only full SQL transaction tests. No connection keys are read. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
const dir = "benchmarks/r3";
await mkdir(dir, { recursive: true });
const schema = "sellerpiece_r3_stage_v2",
  privateSchema = schema + "_private";
const base = (
  await readFile("benchmarks/r25/setup.generated.sql", "utf8")
).replaceAll("sellerpiece_r25_v2", schema);
const optimized = (
  await readFile("benchmarks/r25/optimized.generated.sql", "utf8")
).replaceAll("sellerpiece_r25_v2", schema);
const stubs = `begin;
create table ${schema}.account_profiles(user_id uuid primary key references ${schema}.users(id),approval text not null);
alter table ${schema}.account_profiles enable row level security;
revoke all on ${schema}.account_profiles from public,anon,authenticated;grant select on ${schema}.account_profiles to service_role;
insert into ${schema}.account_profiles select id,'approved' from ${schema}.users;
create function ${privateSchema}.active_seller_session() returns boolean language sql stable security invoker set search_path='' as $$select auth.uid() is not null$$;
revoke all on function ${privateSchema}.active_seller_session() from public,anon,authenticated;grant execute on function ${privateSchema}.active_seller_session() to service_role;
commit;`;
const sql = (
  await readFile(
    "supabase/migrations/20261023090829_automation_v3_incremental.sql",
    "utf8",
  )
)
  .replaceAll("public.", schema + ".")
  .replace(/\bprivate\b/g, privateSchema);
const repository = (
  await readFile(
    "supabase/migrations/20261023123534_automation_v3_repository.sql",
    "utf8",
  )
)
  .replaceAll("public.", schema + ".")
  .replace(/\bprivate\b/g, privateSchema);
await writeFile(
  dir + "/stage.generated.sql",
  base + "\n" + optimized + "\n" + stubs + "\n" + sql + "\n" + repository,
);
console.log(
  "Prepared isolated synthetic R3 stage; managed Auth/session parity is not claimed.",
);
