/** Real concurrent PostgreSQL qualification, restricted to this task's loopback cluster. */
import { spawn } from "node:child_process";
import { readFile, readdir, writeFile, realpath } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  R2_MIGRATION,
  R2_TENANT as tenant,
  R2_OTHER as other,
  R2_USER as user,
} from "../tests/fixtures/r2-database";
import { repricerAuditFixture } from "../tests/fixtures/repricer-audit";
const bin = path.resolve(".testdata/r3-pg-runtime/pgsql/bin"),
  port = "55439",
  role = "r3_test";
const name = "sellerpiece_r3_" + Date.now(),
  restored = name + "_restore";
type Result = { code: number | null; stdout: string; stderr: string };
function program(exe: string, args: string[], input?: string): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(bin, exe + ".exe"), args, {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        PGOPTIONS: "-c timezone=UTC -c statement_timeout=30000",
      },
    });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (b) => (stdout += b));
    child.stderr.on("data", (b) => (stderr += b));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}
const connection = ["-h", "127.0.0.1", "-p", port, "-U", role];
const raw = (sql: string, db = name) =>
  program(
    "psql",
    [...connection, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-d", db, "-f", "-"],
    sql,
  );
async function sql(text: string, db = name) {
  const r = await raw(text, db);
  assert.equal(r.code, 0, r.stderr);
  return r.stdout.trim();
}
const metadata = JSON.parse(
  await sql(
    "select json_build_object('directory',current_setting('data_directory'),'port',current_setting('port'),'version',version());",
    "postgres",
  ),
);
assert.equal(
  path.resolve(metadata.directory).toLowerCase(),
  (await realpath(".testdata/r3-postgres-data")).toLowerCase(),
);
assert.equal(metadata.port, port);
await sql(`create database ${name};create database ${restored};`, "postgres");
const roles = `do $$declare r3_role text;begin foreach r3_role in array array['authenticated','anon','service_role'] loop if not exists(select 1 from pg_roles where rolname=r3_role) then execute format('create role %I',r3_role);end if;end loop;end $$;alter role service_role bypassrls;`;
const auth = `create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),created_at timestamptz default now(),email text);create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`;
await sql(roles + auth);
const migrations = (await readdir("supabase/migrations"))
  .filter((f) => f.endsWith(".sql") && f < R2_MIGRATION)
  .sort();
assert.equal(migrations.length, 24);
for (const f of migrations)
  await sql(await readFile("supabase/migrations/" + f, "utf8"));
const { w, s } = repricerAuditFixture(2);
s.revision = 1;
s.modelHistory = [structuredClone(s.models[0])];
s.protections = [{ kind: "SKU", value: w.products[0].sku }];
s.executions.push({
  id: "native-price-history",
  module: "repricer",
  entityId: w.products[0].id,
  actor: user,
  createdAt: "2026-10-23T00:00:00Z",
  action: "price",
  status: "Applied (simulation)",
  before: 10000,
  after: 9900,
  reason: "Retained synthetic qualification",
});
const literal = (value: unknown) =>
  "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb";
await sql(
  `insert into auth.users(id) values('${user}');update account_profiles set approval='approved' where user_id='${user}';insert into tenants(id,name) values('${tenant}','Native qualification'),('${other}','Foreign native');insert into memberships values('${tenant}','${user}','owner');`,
);
for (const p of w.products)
  await sql(
    `insert into products(tenant_id,id,marketplace,currency,data) values('${tenant}','${p.id}','IN','INR',${literal(p)});`,
  );
await sql(
  `select save_automation_state('${tenant}',0,${literal(s)},'${user}');`,
);
const snapshotDefinition = `create function public.r3_native_snapshot() returns jsonb language plpgsql set search_path='' as $$declare t text; rows jsonb; result jsonb:='{}';begin for t in select tablename from pg_tables where schemaname='public' order by tablename loop execute format('select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),''[]''::jsonb) from public.%I x',t) into rows;result:=result||jsonb_build_object(t,rows);end loop;return result;end $$;revoke all on function public.r3_native_snapshot() from public,anon,authenticated;`;
await sql(snapshotDefinition);
const before = await sql("select r3_native_snapshot();");
const backup = path.resolve(
  ".testdata/r25-native-pre-migration-" + Date.now() + ".dump",
);
let r = await program("pg_dump", [
  ...connection,
  "-Fc",
  "--file",
  backup,
  name,
]);
assert.equal(r.code, 0, r.stderr);
r = await program("pg_restore", [
  ...connection,
  "--exit-on-error",
  "--no-owner",
  "--dbname",
  restored,
  backup,
]);
assert.equal(r.code, 0, r.stderr);
assert.deepEqual(
  JSON.parse(await sql("select r3_native_snapshot();", restored)),
  JSON.parse(before),
);
const backupBytes = await readFile(backup);
await sql(await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"));
assert.equal(await sql("select r3_native_snapshot();"), before);
const save = (expected: number) =>
  `select save_automation_state('${tenant}',${expected},(select jsonb_set(data,'{revision}','${expected + 1}') from automation_state where tenant_id='${tenant}'),'${user}');`;
async function waitFor(tag: string, waiting: boolean) {
  const end = Date.now() + 3500;
  while (Date.now() < end) {
    const rows = JSON.parse(
      await sql(
        `select coalesce(json_agg(json_build_object('pid',pid,'wait',wait_event_type,'event',wait_event)),'[]') from pg_stat_activity where datname='${name}' and pid<>pg_backend_pid() and application_name='${tag}';`,
      ),
    );
    if (
      rows.some((r: { wait: string; event: string }) =>
        waiting ? r.wait === "Lock" : r.event === "PgSleep",
      )
    )
      return rows;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw Error("Required concurrent database overlap was not observed: " + tag);
}
const concurrentA = raw(
  `set application_name='r25_concurrent_writer_a';begin;select revision from automation_state where tenant_id='${tenant}' for update;select pg_sleep(4);${save(1)}commit;`,
);
await waitFor("r25_concurrent_writer_a", false);
const concurrentB = raw(
  `set application_name='r25_concurrent_writer_b';${save(1)}`,
);
const lockObserved = await waitFor("r25_concurrent_writer_b", true);
const [a, b] = await Promise.all([concurrentA, concurrentB]);
assert.equal(a.code, 0, a.stderr);
assert.equal(b.code, 3);
assert.match(b.stderr, /Automation changed/);
assert.equal(
  await sql(
    `select revision from automation_state where tenant_id='${tenant}';`,
  ),
  "2",
);
const beforeRollback = await sql("select r3_native_snapshot();");
await sql(
  await readFile(
    "supabase/rollback/automation_projection_batching.sql",
    "utf8",
  ),
);
assert.equal(await sql("select r3_native_snapshot();"), beforeRollback);
await sql(save(2));
await sql(await readFile("supabase/migrations/" + R2_MIGRATION, "utf8"));
await sql(save(3));
await sql(
  await readFile(
    "supabase/migrations/20261023090829_automation_v3_incremental.sql",
    "utf8",
  ),
);
const inputA = raw(
  `set application_name='r3_input_before_activation';begin;update products set data=data||'{"price":10001}' where tenant_id='${tenant}' and id='audit-0';select pg_sleep(4);commit;`,
);
await waitFor("r3_input_before_activation", false);
const activation = raw(
  `set application_name='r3_activation_waiter';select activate_automation_v3('${tenant}','${user}',4,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from automation_state where tenant_id='${tenant}'));`,
);
const activationLock = await waitFor("r3_activation_waiter", true);
const [inputResult, activationResult] = await Promise.all([inputA, activation]);
assert.equal(inputResult.code, 0, inputResult.stderr);
assert.equal(activationResult.code, 0, activationResult.stderr);
assert.equal(
  await sql(
    `select version from automation_v3_listings where tenant_id='${tenant}' and product_id='audit-0';`,
  ),
  "4",
);
await sql(
  `update products set data=data||'{"price":9998}' where tenant_id='${tenant}' and id='audit-0';`,
);
assert.equal(
  await sql(
    `select version from automation_v3_listings where tenant_id='${tenant}' and product_id='audit-0';`,
  ),
  "5",
);
const modelTuples = await sql(
  `select jsonb_agg(jsonb_build_object('id',id,'tuple',ctid::text) order by id) from automation_v3_records where tenant_id='${tenant}' and kind='models';`,
);
const commit = (id: string, version: number, event: string) =>
  `select automation_v3_commit('${tenant}','${user}','${event}','{"action":"pause","product":"${id}"}',1,'[{"productId":"${id}","version":${version}}]',(select jsonb_build_array(jsonb_build_object('kind','assignments','id',id,'expectedVersion',version,'data',data||'{"enabled":false}')) from automation_v3_records where tenant_id='${tenant}' and kind='assignments' and id='${id}'));`;
const stale = await raw(
  commit("audit-0", 4, "77777777-7777-4777-8777-777777777777"),
);
assert.equal(stale.code, 3);
assert.match(stale.stderr, /Listing changed/);
const mutationA = raw(
  `set application_name='r3_commit_writer_a';begin;select config_version from automation_v3_control where tenant_id='${tenant}' for update;select pg_sleep(4);${commit("audit-0", 5, "88888888-8888-4888-8888-888888888888")}commit;`,
);
await waitFor("r3_commit_writer_a", false);
const mutationB = raw(
  `set application_name='r3_commit_writer_b';${commit("audit-1", 4, "99999999-9999-4999-8999-999999999999")}`,
);
const mutationLock = await waitFor("r3_commit_writer_b", true);
const [ma, mb] = await Promise.all([mutationA, mutationB]);
assert.equal(ma.code, 0, ma.stderr);
assert.equal(mb.code, 0, mb.stderr);
assert.equal(
  await sql(
    `select jsonb_agg(jsonb_build_object('id',id,'tuple',ctid::text) order by id) from automation_v3_records where tenant_id='${tenant}' and kind='models';`,
  ),
  modelTuples,
);
const versions = JSON.parse(
  await sql(
    `select jsonb_object_agg(product_id,version) from automation_v3_listings where tenant_id='${tenant}';`,
  ),
);
assert.deepEqual(versions, { "audit-0": 6, "audit-1": 5 });
const replayBefore = await sql(
  `select count(*) from automation_v3_receipts where tenant_id='${tenant}';`,
);
const replay = await raw(
  commit("audit-0", 5, "88888888-8888-4888-8888-888888888888"),
);
assert.equal(replay.code, 0, replay.stderr);
assert.equal(
  await sql(
    `select count(*) from automation_v3_receipts where tenant_id='${tenant}';`,
  ),
  replayBefore,
);
const durableBeforeCrash = await sql("select r3_native_snapshot();");
const crashEvent = "abababab-abab-4bab-8bab-abababababab";
const crashCommit = `select automation_v3_commit('${tenant}','${user}','${crashEvent}','{"test":"interrupted-edit"}',1,'[{"productId":"audit-0","version":6}]',(select jsonb_build_array(jsonb_build_object('kind','assignments','id',id,'expectedVersion',version,'data',data||'{"minPrice":12000}')) from automation_v3_records where tenant_id='${tenant}' and kind='assignments' and id='audit-0'));`;
const interruptedWriter = raw(
  `set application_name='r3_interrupted_writer';begin;${crashCommit}select pg_sleep(30);commit;`,
);
const interruptedBackend = await waitFor("r3_interrupted_writer", false);
assert.equal(interruptedBackend.length, 1);
await sql(
  `select pg_terminate_backend(${interruptedBackend[0].pid}) where exists(select 1 from pg_stat_activity where pid=${interruptedBackend[0].pid} and datname='${name}' and application_name='r3_interrupted_writer');`,
);
const interrupted = await interruptedWriter;
assert.notEqual(interrupted.code, 0);
assert.equal(await sql("select r3_native_snapshot();"), durableBeforeCrash);
await sql(crashCommit);
await sql(crashCommit);
assert.equal(
  await sql(
    `select count(*) from automation_v3_receipts where tenant_id='${tenant}' and id='${crashEvent}';`,
  ),
  "1",
);
assert.equal(
  await sql(
    `select data->>'minPrice' from automation_v3_records where tenant_id='${tenant}' and kind='assignments' and id='audit-0';`,
  ),
  "12000",
);
assert.equal(
  await sql(
    `select version from automation_v3_listings where tenant_id='${tenant}' and product_id='audit-0';`,
  ),
  "7",
);
const normalized = JSON.parse(
  await sql(`select automation_v3_export('${tenant}','${user}');`),
);
await sql(
  await readFile(
    "supabase/migrations/20261023123534_automation_v3_repository.sql",
    "utf8",
  ),
);
const editContext = JSON.parse(
  await sql(
    `select automation_v3_edit_context('${tenant}','${user}',array['audit-0'],'2026-10-23T10:00:00Z');`,
  ),
);
assert.deepEqual(
  editContext.products.map((p: { id: string }) => p.id),
  ["audit-0"],
);
assert.equal(
  editContext.records.filter((r: { kind: string }) => r.kind === "assignments")
    .length,
  1,
);
const identityRewrite = await raw(
  `set role service_role;update automation_v3_records set kind='rules' where tenant_id='${tenant}' and kind='models' and id='audit-0';`,
);
assert.equal(identityRewrite.code, 3);
assert.match(identityRewrite.stderr, /Immutable record identity/);
const generation = await sql(
  `select generation from automation_v3_control where tenant_id='${tenant}';`,
);
await sql(
  `select deactivate_automation_v3('${tenant}','${user}',${generation});`,
);
const legacy = JSON.parse(
  await sql(`select data from automation_state where tenant_id='${tenant}';`),
);
assert.deepEqual(legacy, { ...normalized, revision: 5 });
const r3 = {
  activationLock,
  externalInputInvalidated: true,
  concurrentMutationLock: mutationLock,
  independentListingVersions: versions,
  idempotentReplay: true,
  unrelatedModelTuplesUnchanged: true,
  currentDataMaterializedOnRollback: true,
  boundedEditContextVerified: true,
  financialRecordReclassificationRejected: true,
  interruptedTransactionSnapshotUnchanged: true,
  interruptedWriterPid: interruptedBackend[0].pid,
  restartedClientRetryPersistedOneReceipt: true,
  afterCrashRecoveryVersion: 7,
};
const report = {
  at: new Date().toISOString(),
  scope:
    "Actual native loopback PostgreSQL with synthetic Auth schema; not production or cloud concurrency",
  passed: true,
  server: metadata,
  database: name,
  restoredDatabase: restored,
  migrations: migrations.length,
  backup: {
    path: backup,
    bytes: backupBytes.length,
    sha256: createHash("sha256").update(backupBytes).digest("hex"),
    restoredAllPublicTables: true,
  },
  r25: {
    lockObserved,
    winner: a.code,
    staleWriter: b.code,
    persistedRevisionAfterRace: 2,
    rollbackAllTablesUnchanged: true,
    subsequentLegacyAndOptimizedSaves: true,
  },
  r3,
};
await writeFile(
  "reports/r3-native-qualification.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify({ passed: true, database: name, r25: report.r25 }));
