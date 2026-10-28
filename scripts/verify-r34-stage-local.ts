import { PGlite } from "@electric-sql/pglite";
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
try {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),created_at timestamptz default now(),email text);
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
    grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`);
  const sql = await readFile("benchmarks/r34/stage.generated.sql", "utf8");
  await db.exec(sql);
  await assert.rejects(
    db.exec(
      "insert into auth.users(id,email) values(gen_random_uuid(),'foreign@example.test')",
    ),
    /Private staging/,
  );
  await db.exec(
    "insert into auth.users(id,email) values('11111111-1111-4111-8111-111111111111','sellerlayer@gmail.com')",
  );
  assert.equal(
    (await db.query("select * from public.account_profiles")).rows.length,
    1,
  );
  await db.exec(
    await readFile("supabase/rollback/r34_staging_access_policy.sql", "utf8"),
  );
  await db.exec(
    await readFile("supabase/rollback/r34_account_provisioning.sql", "utf8"),
  );
  assert.equal(
    (await db.query("select * from public.account_profiles")).rows.length,
    1,
  );
  await writeFile(
    "reports/r34-stage-local.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed: true,
        scope:
          "Atomic public installation, real trigger definition with synthetic Auth, denied foreign signup, allowed provisioning, R34 rollback retains account. Embedded PostgreSQL, not managed Auth.",
      },
      null,
      2,
    ) + "\n",
  );
  console.log("R34 atomic stage and rollback dry run passed");
} finally {
  await db.close();
}
