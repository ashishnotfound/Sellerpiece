import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { R2_MIGRATION } from "./r2-database";
export async function qualificationDatabase() {
  const db = new PGlite();
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;
  create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),created_at timestamptz default now(),email text);
  create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
  const migrations = (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql") && f < R2_MIGRATION)
    .sort();
  for (const f of migrations)
    await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
  return { db, migrations };
}
