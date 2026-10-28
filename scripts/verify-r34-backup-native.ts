/** Export only authorized Dev B application schemas; restore into a disposable local clone. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { nativeDatabase, sqlString } from "./fixtures/native-database";
import { restoredForeignKeys } from "./fixtures/r34-restore-integrity";
const project = "cmveqcqjfhwlpcgwqhks";
const query = `begin isolation level repeatable read;create temporary table r34_export(name text,rows jsonb);
do $$declare t record;begin
 for t in select schemaname,tablename from pg_tables where schemaname in ('public','private') order by schemaname,tablename loop
 execute format('insert into r34_export select %L,coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),''[]''::jsonb) from %I.%I x',t.schemaname||'.'||t.tablename,t.schemaname,t.tablename);
 end loop;
end $$;
select jsonb_build_object('authReferences',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'confirmed',u.email_confirmed_at)),'[]'::jsonb) from auth.users u where u.id in(select user_id from public.account_profiles)),'tables',(select jsonb_object_agg(name,rows) from r34_export),'columns',(select jsonb_agg(jsonb_build_object('schema',table_schema,'table',table_name,'column',column_name,'type',udt_name,'nullable',is_nullable) order by table_schema,table_name,ordinal_position) from information_schema.columns where table_schema in ('public','private')),'functions',(select jsonb_agg(jsonb_build_object('schema',n.nspname,'definition',pg_get_functiondef(p.oid)) order by n.nspname,p.proname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind='f')) as backup;commit;`;
await mkdir(".testdata/r34-backups", { recursive: true });
await writeFile(".testdata/r34-secrets/backup-query.sql", query);
const output = execFileSync(
  "cmd.exe",
  [
    "/d",
    "/s",
    "/c",
    `npx supabase db query --linked --project-ref ${project} --file .testdata/r34-secrets/backup-query.sql --output json --agent no`,
  ],
  { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
);
const backup = JSON.parse(output)[0].backup as {
  tables: Record<string, unknown[]>;
  columns: unknown[];
  functions: unknown[];
  authReferences: { id: string; email: string; confirmed: string | null }[];
};
assert.ok(
  backup.tables["public.products"].length >= 2,
  "Populated staging backup required",
);
const file = ".testdata/r34-backups/staging-application.json";
await writeFile(file, JSON.stringify(backup));
const bytes = await readFile(file),
  saved = JSON.parse(bytes.toString()) as typeof backup;
const identities = JSON.parse(
  await readFile(".testdata/r34-secrets/managed-identities.json", "utf8"),
) as { id: string; email: string }[];
const db = await nativeDatabase();
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x).sort(([a], [b]) => a.localeCompare(b)),
        )
      : x,
  );
try {
  const insertable = JSON.parse(await db.sql(`select jsonb_object_agg(tab,cols) from (
    select n.nspname||'.'||c.relname tab,string_agg(quote_ident(a.attname),',' order by a.attnum) cols
    from pg_class c join pg_namespace n on n.oid=c.relnamespace join pg_attribute a on a.attrelid=c.oid
    where c.relkind in ('r','p') and n.nspname in ('public','private') and a.attnum>0 and not a.attisdropped and a.attgenerated=''
    group by n.nspname,c.relname) x;`)) as Record<string,string>;
  await db.sql(
    "set session_replication_role=replica;truncate " +
      Object.keys(saved.tables)
        .map((t) =>
          t
            .split(".")
            .map((x) => '"' + x + '"')
            .join("."),
        )
        .join(",") +
      " cascade;" +
      saved.authReferences
        .map(
          (u) =>
            `insert into auth.users(id,email,email_confirmed_at) values(${sqlString(u.id)},${sqlString(u.email)},${u.confirmed ? sqlString(u.confirmed) : "null"});`,
        )
        .join(""),
  );
  for (const [table, rows] of Object.entries(saved.tables)) {
    assert.match(table, /^(public|private)\.[a-z0-9_]+$/);
    if (rows.length)
      await db.sql(
        `set session_replication_role=replica;insert into ${table}(${insertable[table]}) overriding system value select ${insertable[table]} from jsonb_populate_recordset(null::${table},${sqlString(JSON.stringify(rows))}::jsonb);`,
      );
    const restored = JSON.parse(
      await db.sql(
        `select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]'::jsonb) from ${table} x;`,
      ),
    );
    // Tables are unordered; source/native collations can order JSON text
    // differently. Compare complete canonical row multisets, retaining duplicates.
    assert.ok(
      JSON.stringify((restored as unknown[]).map(canonical).sort()) ===
        JSON.stringify(rows.map(canonical).sort()),
      "Exact restore: " + table,
    );
  }
  const integrity = await restoredForeignKeys(db.sql);
  assert.ok(integrity.constraints > 0);
  assert.equal(integrity.invalid, 0);
  const orphan = "55555555-5555-4555-8555-555555555555";
  await db.sql(
    `set session_replication_role=replica;insert into memberships(tenant_id,user_id,role) values((select default_workspace from account_profiles where user_id=${sqlString(identities[0].id)}),'${orphan}','owner');`,
  );
  assert.ok(
    (await restoredForeignKeys(db.sql)).invalid > 0,
    "Independent audit must detect an injected missing Auth reference",
  );
  await db.sql(`delete from memberships where user_id='${orphan}';`);
  assert.equal((await restoredForeignKeys(db.sql)).invalid, 0);
  const actor = identities[0].id;
  await db.sql(
    `insert into auth.sessions(id,user_id) values(${sqlString(actor)},${sqlString(actor)});`,
  );
  const admission = (
    saved.tables["private.staging_allowed_emails"] as { email: string }[]
  ).some((x) => x.email === identities[0].email);
  const ownCount = async () =>
    (
      await db.sql(
        `set role authenticated;select set_config('request.jwt.claim.sub',${sqlString(actor)},false);select set_config('request.jwt.claims',${sqlString(JSON.stringify({ session_id: actor }))},false);select count(*) from products;`,
      )
    )
      .replace(/\r\n/g, "\n")
      .split("\n")
      .at(-1);
  assert.equal(await ownCount(), admission ? "1" : "0");
  // Clone-only re-admission verifies tenant isolation after independently
  // checking the cloud snapshot's actual revocation policy.
  await db.sql(
    `insert into private.staging_allowed_emails(email) values(${sqlString(identities[0].email)}) on conflict do nothing;`,
  );
  assert.equal(
    (
      await db.sql(
        `set role authenticated;select set_config('request.jwt.claim.sub',${sqlString(actor)},false);select set_config('request.jwt.claims',${sqlString(JSON.stringify({ session_id: actor }))},false);select count(*) from products;`,
      )
    ).replace(/\r\n/g, "\n"),
    actor + "\n" + JSON.stringify({ session_id: actor }) + "\n1",
  );
  const user = "33333333-3333-4333-8333-333333333333";
  await db.sql(
    `set session_replication_role=replica;insert into auth.users(id,email) values('${user}','native@example.test');set session_replication_role=origin;`,
  );
  const calls = await Promise.all(
    Array.from({ length: 8 }, () =>
      db.sql(
        `set role service_role;select public.ensure_seller_account('${user}','Native concurrency');`,
      ),
    ),
  );
  assert.equal(new Set(calls).size, 1);
  assert.equal(
    await db.sql(
      `select count(*) from audit_logs where actor_id='${user}' and action='account_provisioned';`,
    ),
    "1",
  );
  const failed = await db.raw(
    "set role service_role;select public.ensure_seller_account('44444444-4444-4444-8444-444444444444','Nonexistent');",
  );
  assert.notEqual(failed.code, 0);
  assert.equal(
    await db.sql(
      "select count(*) from tenants where owner_id='44444444-4444-4444-8444-444444444444';",
    ),
    "0",
  );
  await db.sql(
    await readFile("supabase/rollback/r34_staging_access_policy.sql", "utf8"),
  );
  await db.sql(
    await readFile("supabase/rollback/r34_account_provisioning.sql", "utf8"),
  );
  assert.equal(
    await db.sql("select count(*) from products;"),
    String(saved.tables["public.products"].length),
  );
  await writeFile(
    "reports/r34-backup-native.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        passed: true,
        project,
        version: db.version,
        backup: {
          file,
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          tableCount: Object.keys(saved.tables).length,
          rowCount: Object.values(saved.tables).reduce(
            (n, r) => n + r.length,
            0,
          ),
          actualCatalogColumns: saved.columns.length,
          actualFunctionDefinitions: saved.functions.length,
          authReferences: saved.authReferences.length,
          verifiedForeignKeys: integrity.constraints,
          foreignKeyViolations: integrity.invalid,
          snapshotIsolation: "repeatable read",
        },
        checks: [
          "Actual populated managed application rows exported outside database",
          "Every public/private table restored and compared exactly in independent native clone",
          "Every application FK checked against restored rows, including Auth references; injected orphan detected and removed",
          "Restored independent tenant RLS read",
          "Eight concurrent service provisioning calls produce one workspace/audit",
          "Nonexistent Auth UUID rolls transaction back",
          "R34 rollback preserves restored products",
        ],
        limits: [
          "Logical application backup, minimal referenced Auth identity/email-confirmation metadata reconstructed; no managed Auth secrets, Storage objects or full infrastructure disaster recovery",
          "Schema reconstructed from versioned migrations; actual catalog included in backup",
          "Not a Core/production backup",
        ],
      },
      null,
      2,
    ) + "\n",
  );
  console.log("R34 populated cloud backup/native restoration passed");
} finally {
  assert.equal(await db.stop(), true);
}
