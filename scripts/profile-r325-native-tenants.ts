/** Real separate PostgreSQL connections; synthetic role fixtures, no HTTP/Auth claim. */
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { nativeDatabase, sqlString, sqlJson } from "./fixtures/native-database";
import {
  seedRetainedHistories,
  type SyntheticHistoryStore,
} from "../tests/fixtures/r325-history";
const db = await nativeDatabase(),
  schema = "sellerpiece_r325_20261026";
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222",
  actorA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  actorB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  scope:
    "Native PostgreSQL, 5000-listing tenant A and 100-listing tenant B in one physical database; real concurrent separate connections. Synthetic SQL roles/identities, no HTTP, managed Auth or PostgREST.",
  version: db.version,
};
try {
  await db.sql(await readFile("benchmarks/r325/stage.generated.sql", "utf8"));
  const seed = (
    await readFile("benchmarks/r325/seed.generated.sql", "utf8")
  ).replace("generate_series(0,99)", "generate_series(0,4999)");
  await db.sql(seed);
  const retained = [];
  for (const tenant of [a, b]) {
    const store: SyntheticHistoryStore = {
      tenant,
      db: {
        query: async <T>(query: string, params: unknown[] = []) => {
          let sql = query.replaceAll(
            "automation_v3_records",
            schema + ".automation_v3_records",
          );
          for (let i = params.length; i > 0; i--)
            sql = sql.replaceAll("$" + i, sqlString(String(params[i - 1])));
          if (/^\s*select/i.test(sql))
            return {
              rows: JSON.parse(
                await db.sql(
                  `select coalesce(json_agg(r),'[]') from(${sql})r;`,
                ),
              ) as T[],
            };
          await db.sql(sql);
          return { rows: [] as T[] };
        },
      },
    };
    retained.push({ tenant, rows: await seedRetainedHistories(store) });
  }
  evidence.retained = retained;
  await db.sql(`create function ${schema}_private.profile_workspace(p_tenant uuid,p_actor uuid,p_legacy boolean) returns jsonb language plpgsql security invoker set search_path='' as $$
 declare started timestamptz:=clock_timestamp();body jsonb;
 begin
 if p_legacy then body:=${schema}.automation_v3_snapshot(p_tenant,p_actor);else body:=${schema}.automation_v3_bootstrap(p_tenant,p_actor);end if;
 return jsonb_build_object('serverMs',extract(epoch from clock_timestamp()-started)*1000,'jsonbTextBytes',octet_length(body::text),'listings',(select count(*) from jsonb_object_keys(body->'listingVersions')));
 end $$;revoke all on function ${schema}_private.profile_workspace(uuid,uuid,boolean) from public,anon,authenticated;`);
  const one = async (tenant: string, actor: string, legacy: boolean) => {
    const start = performance.now(),
      result = await db.sql(
        `select ${schema}_private.profile_workspace('${tenant}','${actor}',${legacy});`,
      );
    const data = JSON.parse(result);
    assert.equal(data.listings, tenant === a ? 5000 : 100);
    return { ...data, clientPsqlMs: performance.now() - start };
  };
  const modes = [];
  for (const legacy of [true, false]) {
    const large = [],
      small = [],
      concurrent = [];
    for (let i = 0; i < 6; i++) {
      const result = await one(a, actorA, legacy);
      if (i) large.push(result);
    }
    for (let i = 0; i < 6; i++) {
      const result = await one(b, actorB, legacy);
      if (i) small.push(result);
    }
    for (let i = 0; i < 6; i++) {
      const [left, right] = await Promise.all([
        one(a, actorA, legacy),
        one(b, actorB, legacy),
      ]);
      if (i) concurrent.push({ large: left, small: right });
    }
    modes.push({
      mode: legacy ? "full snapshot" : "lazy bootstrap",
      large,
      small,
      concurrent,
    });
  }
  evidence.reads = modes;
  const statements = [];
  for (const legacy of [true, false]) {
    await db.sql("select pg_stat_statements_reset();");
    await one(a, actorA, legacy);
    const calls = JSON.parse(
      await db.sql(
        "select coalesce(json_agg(json_build_object('query',query,'topLevel',toplevel,'calls',calls,'rows',rows,'executionMs',total_exec_time) order by calls desc),'[]') from pg_stat_statements where query not like '%pg_stat_statements%';",
      ),
    );
    statements.push({
      mode: legacy ? "full snapshot" : "lazy bootstrap",
      calls,
    });
  }
  evidence.readStatementSamples = statements;
  const event = randomUUID(),
    payload = (id: string, version: number) => ({
      eventId: id,
      configVersion: 1,
      listingVersions: [{ productId: "audit-0", version }],
      action: {
        type: "assignment",
        productIds: ["audit-0"],
        ruleIds: ["audit-rule"],
        enabled: version > 1,
      },
    });
  const prepare = async (
    tenant: string,
    actor: string,
    id: string,
    version: number,
  ) =>
    db.sql(
      `select ${schema}.automation_v325_prepare('${tenant}','${actor}','${id}',${sqlJson(payload(id, version))},false);`,
    );
  const commit = (
    tenant: string,
    actor: string,
    id: string,
    version: number,
  ) => {
    const { eventId: _, ...intent } = payload(id, version);
    void _;
    return `select ${schema}.automation_v3_commit('${tenant}','${actor}','${id}',${sqlJson(intent)},1,'[{"productId":"audit-0","version":${version}}]',(select jsonb_build_array(jsonb_build_object('kind','assignments','id','audit-0','expectedVersion',version,'data',jsonb_set(data,'{enabled}',to_jsonb(not(data->>'enabled')::boolean)))) from ${schema}.automation_v3_records where tenant_id='${tenant}' and kind='assignments' and id='audit-0'));`;
  };
  await prepare(a, actorA, event, 1);
  await prepare(b, actorB, event, 1);
  const independent = await Promise.all([
    db.raw(commit(a, actorA, event, 1)),
    db.raw(commit(b, actorB, event, 1)),
  ]);
  for (const r of independent) assert.equal(r.code, 0, r.stderr);
  const independentRows = JSON.parse(
    await db.sql(
      `select json_agg(r) from(select tenant_id,count(*)::int receipts from ${schema}.automation_v3_receipts where id='${event}' group by tenant_id)r;`,
    ),
  );
  assert.equal(independentRows.length, 2);
  assert.ok(
    independentRows.every((r: { receipts: number }) => r.receipts === 1),
  );
  evidence.independentSameId = { tenants: 2, receiptsPerTenant: 1 };
  const denied = await db.raw(
    `select ${schema}.automation_v325_operation('${b}','${actorA}','${event}',false);`,
  );
  assert.notEqual(denied.code, 0);
  assert.match(denied.stderr, /access denied/);
  evidence.foreignReceiptDenied = true;
  const first = randomUUID(),
    second = randomUUID();
  await prepare(a, actorA, first, 2);
  await prepare(a, actorA, second, 2);
  const holding = db.raw(
    "begin;" + commit(a, actorA, first, 2) + "select pg_sleep(1);commit;",
  );
  let observed = false;
  for (let i = 0; i < 50; i++)
    if (
      Number(
        await db.sql(
          "select count(*) from pg_stat_activity where pid<>pg_backend_pid() and wait_event='PgSleep';",
        ),
      )
    ) {
      observed = true;
      break;
    }
  assert.ok(observed);
  const start = performance.now(),
    loser = await db.raw(commit(a, actorA, second, 2)),
    winner = await holding;
  assert.equal(winner.code, 0, winner.stderr);
  assert.notEqual(loser.code, 0);
  assert.match(loser.stderr, /changed/);
  await db.sql(
    `select ${schema}.automation_v325_cancel('${a}','${actorA}','${second}');`,
  );
  evidence.sameSkuConflict = {
    winners: 1,
    staleWriterRejected: true,
    clientWaitMs: performance.now() - start,
    injectedHoldMs: 1000,
  };
  assert.equal(
    await db.sql(
      `select version from ${schema}.automation_v3_listings where tenant_id='${b}' and product_id='audit-0';`,
    ),
    "2",
  );
  assert.equal(
    await db.sql(
      `select count(*) from ${schema}_private.automation_v325_moved_products;`,
    ),
    "0",
  );
  evidence.status = "passed";
} catch (error) {
  evidence.status = "failed";
  evidence.error = (error as Error).message;
  throw error;
} finally {
  evidence.clusterStopped = await db.stop();
  await writeFile(
    "reports/r325-native-tenants.json",
    JSON.stringify(evidence, null, 2) + "\n",
  );
}
console.log(
  JSON.stringify({
    status: evidence.status,
    clusterStopped: evidence.clusterStopped,
  }),
);
