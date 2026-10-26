import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { nativeDatabase, sqlJson } from "./fixtures/native-database";
import { repricerAuditFixture } from "../tests/fixtures/repricer-audit";
import {
  R2_TENANT as tenant,
  R2_USER as actor,
} from "../tests/fixtures/r2-database";
const db = await nativeDatabase();
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  scope:
    "Fresh synthetic native PostgreSQL loopback, separate connections; no managed Auth or cloud",
  version: db.version,
  migrations: db.migrations,
};
const report = process.argv[2] ?? "r325-recovery-native";
try {
  const { w, s } = repricerAuditFixture(1);
  s.revision = 1;
  await db.sql(`insert into auth.users(id) values('${actor}');update account_profiles set approval='approved' where user_id='${actor}';insert into tenants(id,name) values('${tenant}','R325 recovery synthetic');insert into memberships values('${tenant}','${actor}','owner');
 insert into products(tenant_id,id,marketplace,currency,data) values('${tenant}','audit-0','IN','INR',${sqlJson(w.products[0])});
 select save_automation_state('${tenant}',0,${sqlJson(s)},'${actor}');select activate_automation_v3('${tenant}','${actor}',1,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from automation_state where tenant_id='${tenant}'));`);
  const event = randomUUID();
  const legacy = `select automation_v3_commit('${tenant}','${actor}','${event}','{"legacy":true}',1,'[{"productId":"audit-0","version":1}]','[]');`;
  const cancelling = db.raw(
    `begin;select automation_v325_cancel('${tenant}','${actor}','${event}');select pg_sleep(1);commit;`,
  );
  let observed = false;
  for (let i = 0; i < 50; i++)
    if (
      Number(
        await db.sql(
          "select count(*) from pg_stat_activity where pid<>pg_backend_pid() and state='active' and wait_event='PgSleep';",
        ),
      )
    ) {
      observed = true;
      break;
    }
  assert.ok(
    observed,
    "Cancellation transaction was not independently observed",
  );
  const writer = await db.raw(legacy),
    cancelled = await cancelling;
  assert.equal(cancelled.code, 0, cancelled.stderr);
  assert.notEqual(writer.code, 0);
  assert.match(writer.stderr, /cancelled/);
  assert.equal(
    await db.sql(
      `select count(*) from automation_v3_receipts where id='${event}';`,
    ),
    "0",
  );
  evidence.cancelBeforeLegacy = { writerRejected: true, receipts: 0 };
  const first = randomUUID();
  const committing = db.raw(
    `begin;select automation_v3_commit('${tenant}','${actor}','${first}','{"legacy":true}',1,'[]','[]');select pg_sleep(1);commit;`,
  );
  observed = false;
  for (let i = 0; i < 50; i++)
    if (
      Number(
        await db.sql(
          "select count(*) from pg_stat_activity where pid<>pg_backend_pid() and state='active' and wait_event='PgSleep';",
        ),
      )
    ) {
      observed = true;
      break;
    }
  assert.ok(observed);
  const lateCancel = await db.raw(
      `select automation_v325_cancel('${tenant}','${actor}','${first}');`,
    ),
    committed = await committing;
  assert.equal(committed.code, 0, committed.stderr);
  assert.notEqual(lateCancel.code, 0);
  assert.match(lateCancel.stderr, /event unavailable/);
  evidence.legacyBeforeCancel = { receipts: 1, falseCancellation: false };
  const pending = randomUUID(),
    payload = {
      eventId: pending,
      configVersion: 1,
      listingVersions: [{ productId: "audit-0", version: 1 }],
      action: { type: "pauseListings", productIds: ["audit-0"] },
    };
  await db.sql(
    `select automation_v325_prepare('${tenant}','${actor}','${pending}',${sqlJson(payload)},false);`,
  );
  const args = `'${tenant}','${actor}','${pending}',${sqlJson(
    (({ eventId: _, ...intent }) => {
      void _;
      return intent;
    })(payload),
  )},1,'[{"productId":"audit-0","version":1}]','[]'`;
  const results = await Promise.all([
    db.raw(`select automation_v3_commit(${args});`),
    db.raw(`select automation_v3_commit(${args});`),
  ]);
  for (const r of results) assert.equal(r.code, 0, r.stderr);
  assert.equal(results[0].stdout, results[1].stdout);
  assert.equal(
    await db.sql(
      `select count(*) from automation_v3_receipts where id='${pending}';`,
    ),
    "1",
  );
  evidence.competingPreparedReplay = { sameReceipt: true, receipts: 1 };
  // Terminate a transaction after its receipt/guard update but before commit.
  const interrupted = randomUUID(),
    body = { ...payload, eventId: interrupted };
  await db.sql(
    `select automation_v325_prepare('${tenant}','${actor}','${interrupted}',${sqlJson(body)},false);`,
  );
  const attempt = db.raw(
    `begin;select automation_v3_commit('${tenant}','${actor}','${interrupted}',${sqlJson(
      (({ eventId: _, ...intent }) => {
        void _;
        return intent;
      })(body),
    )},1,'[{"productId":"audit-0","version":1}]','[]');select pg_sleep(10);commit;`,
  );
  let pid = "";
  for (let i = 0; i < 50; i++) {
    pid = await db.sql(
      "select pid from pg_stat_activity where pid<>pg_backend_pid() and state='active' and wait_event='PgSleep' limit 1;",
    );
    if (pid) break;
  }
  assert.match(pid, /^\d+$/);
  await db.sql(`select pg_terminate_backend(${pid});`);
  assert.notEqual((await attempt).code, 0);
  assert.equal(
    await db.sql(
      `select state||':'||(payload is not null)::text from automation_v325_operations where id='${interrupted}';`,
    ),
    "pending:true",
  );
  assert.equal(
    await db.sql(
      `select count(*) from automation_v3_receipts where id='${interrupted}';`,
    ),
    "0",
  );
  evidence.connectionInterruption = {
    preparedIntentRetained: true,
    receipts: 0,
  };
  for (const reverse of [false, true]) {
    const prefix = reverse ? "cte-b-" : "cte-a-";
    await db.sql(
      `insert into products(tenant_id,id,marketplace,currency,data) select tenant_id,x,'IN','INR',data||jsonb_build_object('id',x) from products cross join(values('${prefix}2'),('${prefix}1')) v(x) where id='audit-0';`,
    );
    const move = `update products set id=case id when '${prefix}2' then '${prefix}3' else '${prefix}2' end where id like '${prefix}%'`,
      noop = "update products set data=data where id='audit-0'";
    await db.sql(
      reverse
        ? `with moved as(${move} returning id) ${noop};`
        : `with noop as(${noop} returning id) ${move};`,
    );
    assert.equal(
      await db.sql(
        `select version from automation_v3_listings where tenant_id='${tenant}' and product_id='${prefix}2';`,
      ),
      "3",
    );
    assert.equal(
      await db.sql(
        "select count(*) from private.automation_v325_moved_products;",
      ),
      "0",
    );
  }
  evidence.batchedKeyMoves = {
    bothModifyingCteOrders: true,
    exactVersionCounters: true,
    scratchEmpty: true,
  };
  const dormant = randomUUID(),
    fresh = repricerAuditFixture(1);
  fresh.s.revision = 1;
  await db.sql(
    `insert into tenants(id,name) values('${dormant}','Dormant activation race synthetic');insert into memberships values('${dormant}','${actor}','owner');insert into products(tenant_id,id,marketplace,currency,data) values('${dormant}','audit-0','IN','INR',${sqlJson(fresh.w.products[0])});select save_automation_state('${dormant}',0,${sqlJson(fresh.s)},'${actor}');`,
  );
  const updating = db.raw(
    `begin;update products set data=jsonb_set(data,'{price}','12345') where tenant_id='${dormant}';select pg_sleep(1);commit;`,
  );
  observed = false;
  for (let i = 0; i < 50; i++)
    if (
      Number(
        await db.sql(
          "select count(*) from pg_stat_activity where pid<>pg_backend_pid() and state='active' and wait_event='PgSleep';",
        ),
      )
    ) {
      observed = true;
      break;
    }
  assert.ok(observed);
  const activating = db.raw(
    `select activate_automation_v3('${dormant}','${actor}',1,(select encode(sha256(convert_to(data::text,'UTF8')),'hex') from automation_state where tenant_id='${dormant}'));`,
  );
  let blocked = false;
  for (let i = 0; i < 50; i++)
    if (
      Number(
        await db.sql(
          "select count(*) from pg_stat_activity where pid<>pg_backend_pid() and wait_event_type='Lock' and query like '%select activate_automation_v3%';",
        ),
      )
    ) {
      blocked = true;
      break;
    }
  const updated = await updating,
    activated = await activating;
  assert.equal(updated.code, 0, updated.stderr);
  assert.equal(activated.code, 0, activated.stderr);
  assert.ok(blocked, "Activation did not wait for the dormant writer");
  assert.equal(
    await db.sql(
      `select data->>'price' from products where tenant_id='${dormant}';`,
    ),
    "12345",
  );
  evidence.dormantActivationSerialization = {
    observedLockWait: true,
    currentInputPreserved: true,
  };
  evidence.status = "passed";
} catch (error) {
  evidence.status = "failed";
  evidence.error = String(error);
  throw error;
} finally {
  evidence.clusterStopped = await db.stop();
  await writeFile(
    `reports/${report}.json`,
    JSON.stringify(evidence, null, 2) + "\n",
  );
}
console.log(JSON.stringify(evidence));
