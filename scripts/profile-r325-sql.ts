/** Server timings/plans, not HTTP or process peak memory. Synthetic loopback only. */
import { readFile, writeFile } from "node:fs/promises";
import { nativeDatabase, sqlJson } from "./fixtures/native-database";
import { repricerAuditFixture } from "../tests/fixtures/repricer-audit";
import {
  R2_TENANT as tenant,
  R2_USER as actor,
} from "../tests/fixtures/r2-database";
const results: unknown[] = [];
const label = process.argv[2] ?? "baseline";
const count = 1000,
  { w, s } = repricerAuditFixture(count);
s.revision = 1;
async function writes(
  stage: string,
  sql: (query: string) => Promise<string>,
  mode = "bulk-update",
) {
  const query =
    mode === "bulk-insert"
      ? `insert into products(tenant_id,id,marketplace,currency,data) select tenant_id,'insert-'||id,marketplace,currency,data||jsonb_build_object('id','insert-'||id) from products where tenant_id='${tenant}'`
      : `update products set data=jsonb_set(data,'{price}',to_jsonb((data->>'price')::bigint+1)) where tenant_id='${tenant}'${mode === "single-update" ? " and id='audit-0'" : ""}`;
  const samples = [];
  for (let i = 0; i < 6; i++) {
    await sql(
      "vacuum analyze products;checkpoint;select pg_stat_statements_reset();",
    );
    const plan = JSON.parse(
      await sql(
        `begin;explain(analyze,buffers,wal,format json) ${query};rollback;`,
      ),
    )[0];
    const calls = JSON.parse(
      await sql(
        `select coalesce(json_agg(json_build_object('query',query,'topLevel',toplevel,'calls',calls,'rows',rows,'executionMs',total_exec_time,'walRecords',wal_records,'walBytes',wal_bytes) order by calls desc),'[]') from pg_stat_statements where query not like '%pg_stat_statements%';`,
      ),
    );
    if (i) samples.push({ plan, calls });
  }
  results.push({
    stage,
    mode,
    operation:
      "1000 products (or one for single-update); rollback each sample; one discarded warmup, five recorded, VACUUM/CHECKPOINT before each",
    samples,
  });
}
const activate = (sql: (query: string) => Promise<string>) =>
  sql(
    `select save_automation_state('${tenant}',0,${sqlJson(s)},'${actor}');select activate_automation_v3('${tenant}','${actor}',1,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from automation_state where tenant_id='${tenant}'));`,
  );
const modes = ["bulk-update", "single-update", "bulk-insert"];
async function stage(name: string, sql: (query: string) => Promise<string>) {
  for (const mode of modes) await writes(name, sql, mode);
}
const db = await nativeDatabase(async (file, sql) => {
  if (
    label.startsWith("matched") &&
    file === "20261026092155_automation_v325_invalidation_batching.sql"
  ) {
    await stage("original dormant", sql);
    await activate(sql);
    await stage("original active", sql);
    return;
  }
  if (file !== "20261023090829_automation_v3_incremental.sql") return;
  await sql(`insert into auth.users(id) values('${actor}');update account_profiles set approval='approved' where user_id='${actor}';insert into tenants(id,name) values('${tenant}','R325 native performance synthetic');insert into memberships values('${tenant}','${actor}','owner');
 insert into products(tenant_id,id,marketplace,currency,data) select '${tenant}',value->>'id','IN','INR',value from jsonb_array_elements(${sqlJson(w.products)});`);
  if (label.startsWith("matched")) await stage("pre-R3 schema", sql);
  else await writes("pre-R3 schema", sql);
});
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  version: db.version,
  migrations: db.migrations,
  label,
  scope:
    "Native PostgreSQL 17.11, fresh synthetic local cluster. SQL server timings from EXPLAIN; pg_stat_statements.track=all nested statement calls. No HTTP/cloud/Auth parity or CPU/peak-memory claims.",
  results,
};
try {
  if (label.startsWith("matched")) {
    await stage("batched active", db.sql);
    await db.sql(
      `update automation_v3_control set active=false where tenant_id='${tenant}';`,
    );
    await stage("batched dormant", db.sql);
    await db.sql(
      await readFile(
        "supabase/rollback/automation_v325_invalidation_batching.sql",
        "utf8",
      ),
    );
    await stage("restored original dormant", db.sql);
    await db.sql(
      `update automation_v3_control set active=true where tenant_id='${tenant}';`,
    );
    await stage("restored original active", db.sql);
  } else {
    await writes("R3 installed, tenant dormant", db.sql);
    await activate(db.sql);
    await writes("R3 installed, synthetic tenant activated", db.sql);
  }
  // Histories are retained; read representative latest observations and cursor page.
  await db.sql(
    `insert into automation_v3_records(tenant_id,kind,id,entity_id,version,data) select '${tenant}','observations','retained-'||g,'audit-'||(g%1000),1,${sqlJson(s.observations[0])}||jsonb_build_object('id','retained-'||g,'productId','audit-'||(g%1000),'observedAt','2026-10-12T10:00:00Z') from generate_series(1,10000) g;analyze automation_v3_records;`,
  );
  const queries = {
    latestObservations: `select distinct on(entity_id) data,entity_id from automation_v3_records where tenant_id='${tenant}' and kind='observations' and entity_id=any(array['audit-0','audit-1','audit-2','audit-3','audit-4','audit-5','audit-6','audit-7','audit-8','audit-9']) order by entity_id,(data->>'observedAt')::timestamptz desc nulls last,id desc`,
    cursorHistory: `select id,version,data,sequence from automation_v3_records where tenant_id='${tenant}' and kind='observations' and entity_id='audit-0' order by sequence desc limit 51`,
    decisionRows: `select * from automation_v3_records where tenant_id='${tenant}' and (kind in ('rules','campaigns','adGroups','targets','searchTerms','ppcRules') or entity_id=any(array['audit-0'])) order by sequence limit 10001`,
  };
  const readPlans: Record<string, unknown> = {};
  for (const [name, query] of Object.entries(queries))
    readPlans[name] = JSON.parse(
      await db.sql("explain(analyze,buffers,format json) " + query),
    );
  evidence.readPlans = readPlans;
  evidence.retainedObservations = 10000;
  evidence.status = "passed";
} catch (error) {
  evidence.status = "failed";
  evidence.error = String(error);
  throw error;
} finally {
  evidence.clusterStopped = await db.stop();
  await writeFile(
    `reports/r325-sql-${label}.json`,
    JSON.stringify(evidence, null, 2) + "\n",
  );
}
console.log(
  JSON.stringify({
    status: evidence.status,
    clusterStopped: evidence.clusterStopped,
    report: `reports/r325-sql-${label}.json`,
  }),
);
