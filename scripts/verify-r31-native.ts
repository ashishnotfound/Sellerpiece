/** Fresh synthetic loopback cluster; never reads a private environment file. */
import { spawn } from "node:child_process";
import {
  mkdir,
  readFile,
  readdir,
  realpath,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { repricerAuditFixture } from "../tests/fixtures/repricer-audit";
import {
  R2_TENANT as tenant,
  R2_USER as actor,
} from "../tests/fixtures/r2-database";
const bin = path.resolve(".testdata/r3-pg-runtime/pgsql/bin"),
  root = path.resolve(".testdata"),
  port = "55441",
  role = "r31_test";
const directory = path.join(root, "r31-native-" + Date.now());
await mkdir(directory, { recursive: false });
assert.equal(path.dirname(await realpath(directory)), await realpath(root));
type Result = { code: number | null; stdout: string; stderr: string };
function program(
  name: string,
  args: string[],
  input?: string,
): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(bin, name + ".exe"), args, {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        PGOPTIONS: "-c timezone=UTC -c statement_timeout=15000",
      },
    });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (b) => (stdout += b));
    child.stderr.on("data", (b) => (stderr += b));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    // Windows postgres can inherit pg_ctl's pipe handles. Its exit, rather than
    // descendant pipe closure, is the completion boundary for this launcher.
    if (name === "pg_ctl")
      child.once("exit", (code) => {
        child.stdout.destroy();
        child.stderr.destroy();
        resolve({ code, stdout, stderr });
      });
    child.stdin.end(input);
  });
}
const args = [
  "-h",
  "127.0.0.1",
  "-p",
  port,
  "-U",
  role,
  "-d",
  "postgres",
  "-X",
  "-qAt",
  "-v",
  "ON_ERROR_STOP=1",
  "-f",
  "-",
];
const raw = (sql: string) => program("psql", args, sql);
async function sql(query: string) {
  const result = await raw(query);
  assert.equal(result.code, 0, result.stderr);
  return result.stdout.trim();
}
const literal = (value: unknown) =>
  "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb";
const string = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  scope:
    "Native PostgreSQL, fresh synthetic loopback cluster; no managed Auth, cloud or production access",
  port: Number(port),
};
let started = false;
try {
  const init = await program("initdb", [
    "-D",
    directory,
    "-U",
    role,
    "-A",
    "trust",
    "--no-locale",
    "-E",
    "UTF8",
  ]);
  assert.equal(init.code, 0, init.stderr);
  const start = await program("pg_ctl", [
    "-D",
    directory,
    "-l",
    path.join(directory, "server.log"),
    "-o",
    `-h 127.0.0.1 -p ${port}`,
    "-w",
    "start",
  ]);
  assert.equal(start.code, 0, start.stderr);
  started = true;
  const identity = JSON.parse(
    await sql(
      "select json_build_object('directory',current_setting('data_directory'),'port',current_setting('port'),'version',version());",
    ),
  );
  assert.equal(
    path.resolve(identity.directory).toLowerCase(),
    directory.toLowerCase(),
  );
  assert.equal(identity.port, port);
  evidence.version = identity.version;
  await sql(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;
  create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),created_at timestamptz default now(),email text);
  create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id) on delete cascade);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
  grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;
  alter default privileges in schema public grant all on tables to service_role;alter default privileges in schema public grant all on sequences to service_role;`);
  const migrations = (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const migration of migrations)
    await sql(await readFile("supabase/migrations/" + migration, "utf8"));
  evidence.migrations = migrations;
  const { w, s } = repricerAuditFixture(2);
  s.revision = 1;
  await sql(
    `insert into auth.users(id) values('${actor}');update account_profiles set approval='approved' where user_id='${actor}';insert into tenants(id,name) values('${tenant}','R3.1 native synthetic');insert into memberships values('${tenant}','${actor}','owner');`,
  );
  for (const p of w.products)
    await sql(
      `insert into products(tenant_id,id,marketplace,currency,data) values('${tenant}',${string(p.id)},'IN','INR',${literal(p)});`,
    );
  await sql(
    `select save_automation_state('${tenant}',0,${literal(s)},'${actor}');select activate_automation_v3('${tenant}','${actor}',1,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from automation_state where tenant_id='${tenant}'));`,
  );
  const config = {
    repricer: { ...s.repricer, enabled: false, emergencyStop: true },
    ppc: { ...s.ppc, enabled: false, emergencyStop: true },
    protections: s.protections,
  };
  const event = randomUUID();
  const commit = (
    id: string,
    generation: number,
    configVersion: number,
    value: unknown,
  ) =>
    `select automation_v3_decision_commit('${tenant}','${actor}','${id}','{"type":"stop"}',${generation},${configVersion},'[]','[]',${literal(value)});`;
  const first = raw(
    "begin;" + commit(event, 1, 1, config) + "select pg_sleep(1);commit;",
  );
  // Wait for independently observed uncommitted receipt and header locks.
  let observed = false;
  for (let i = 0; i < 30; i++) {
    const active = await sql(
      "select count(*) from pg_stat_activity where pid<>pg_backend_pid() and state='active' and wait_event='PgSleep';",
    );
    if (Number(active) > 0) {
      observed = true;
      break;
    }
  }
  assert.ok(observed, "First transaction was not independently observed");
  const second = await raw(commit(randomUUID(), 1, 1, config)),
    one = await first;
  assert.equal(one.code, 0, one.stderr);
  assert.notEqual(second.code, 0);
  assert.match(second.stderr, /changed/);
  assert.equal(await sql("select count(*) from automation_v3_receipts;"), "1");
  evidence.competingDecisionCommit = {
    committed: 1,
    staleRejected: 1,
    observedTransaction: true,
  };
  const edit = (id: string, index: number) =>
    `select automation_v3_commit('${tenant}','${actor}','${id}','{"type":"pause"}',2,${literal([{ productId: "audit-" + index, version: 1 }])},${literal([{ kind: "assignments", id: "audit-" + index, expectedVersion: 1, data: { ...s.assignments[index], enabled: false } }])});`;
  const independent = await Promise.all([
    raw(edit(randomUUID(), 0)),
    raw(edit(randomUUID(), 1)),
  ]);
  for (const r of independent) assert.equal(r.code, 0, r.stderr);
  assert.equal(
    await sql("select count(*) from automation_v3_listings where version=2;"),
    "2",
  );
  evidence.independentListingCommits = 2;
  const before = await sql(
    "select jsonb_build_object('control',(select jsonb_agg(to_jsonb(t)) from automation_v3_control t),'receipts',(select jsonb_agg(to_jsonb(t) order by id) from automation_v3_receipts t),'records',(select jsonb_agg(to_jsonb(t) order by kind,id) from automation_v3_records t),'audit',(select jsonb_agg(to_jsonb(t) order by id) from audit_logs t));",
  );
  const interruptedEvent = randomUUID(),
    tag = "r31-interrupted-" + randomUUID();
  const interrupted = raw(
    `set application_name=${string(tag)};begin;${commit(interruptedEvent, 4, 2, { ...config, protections: [{ kind: "SKU", value: "AUDIT-0" }] })}select pg_sleep(10);commit;`,
  );
  let terminated = false;
  for (let i = 0; i < 30; i++) {
    const killed = await sql(
      `select pg_terminate_backend(pid) from pg_stat_activity where application_name=${string(tag)} and wait_event='PgSleep';`,
    );
    if (killed === "t") {
      terminated = true;
      break;
    }
  }
  assert.ok(terminated, "Uncommitted transaction was not observed/terminated");
  assert.notEqual((await interrupted).code, 0);
  const after = await sql(
    "select jsonb_build_object('control',(select jsonb_agg(to_jsonb(t)) from automation_v3_control t),'receipts',(select jsonb_agg(to_jsonb(t) order by id) from automation_v3_receipts t),'records',(select jsonb_agg(to_jsonb(t) order by kind,id) from automation_v3_records t),'audit',(select jsonb_agg(to_jsonb(t) order by id) from audit_logs t));",
  );
  assert.equal(after, before);
  await sql(
    commit(interruptedEvent, 4, 2, {
      ...config,
      protections: [{ kind: "SKU", value: "AUDIT-0" }],
    }),
  );
  assert.equal(
    await sql(
      `select count(*) from automation_v3_receipts where id='${interruptedEvent}';`,
    ),
    "1",
  );
  evidence.connectionTermination = {
    snapshotsEqual: true,
    freshProcessRetryReceipts: 1,
    powerLossTest: false,
  };
  await sql(`select deactivate_automation_v3('${tenant}','${actor}',5);`);
  assert.equal(
    await sql(
      "select data->'repricer'->>'emergencyStop' from automation_state;",
    ),
    "true",
  );
  await sql(
    await readFile("supabase/rollback/automation_v3_application.sql", "utf8"),
  );
  assert.equal(
    await sql(
      "select to_regprocedure('public.automation_v3_snapshot(uuid,uuid)') is null;",
    ),
    "t",
  );
  evidence.currentStateAndSchemaRollback = true;
  evidence.status = "passed";
} catch (error) {
  evidence.status = "failed";
  evidence.error = String(error);
  throw error;
} finally {
  if (started) {
    const stop = await program("pg_ctl", [
      "-D",
      directory,
      "-m",
      "fast",
      "-w",
      "stop",
    ]);
    evidence.clusterStopped = stop.code === 0;
  }
  await mkdir("reports", { recursive: true });
  await writeFile(
    "reports/r31-native-qualification.json",
    JSON.stringify(evidence, null, 2) + "\n",
  );
}
console.log(JSON.stringify(evidence));
