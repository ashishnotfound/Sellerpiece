import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";

export const R2_MIGRATION = "20261022121225_automation_projection_batching.sql";
export const R2_BASE = [
  "20261013082405_ledgerboard_initial.sql",
  "20261013102307_repricer_ppc_automation.sql",
  "20261014073241_repricer_profile_projection.sql",
];
export const R2_TENANT = "11111111-1111-4111-8111-111111111111";
export const R2_OTHER = "22222222-2222-4222-8222-222222222222";
export const R2_USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export async function r2Database(optimized = true, directory?: string) {
  const db = new PGlite(directory);
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`);
  for (const name of [...R2_BASE, ...(optimized ? [R2_MIGRATION] : [])])
    await db.exec(await readFile("supabase/migrations/" + name, "utf8"));
  await db.query("insert into auth.users values($1)", [R2_USER]);
  await db.query(
    "insert into tenants(id,name) values($1,'Synthetic R2'),($2,'Other tenant')",
    [R2_TENANT, R2_OTHER],
  );
  await db.query("insert into memberships values($1,$2,'owner')", [
    R2_TENANT,
    R2_USER,
  ]);
  return db;
}
