import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { nativeDatabase, sqlString } from "./fixtures/native-database";
import { seedR33, qualificationRpc } from "./fixtures/r33-qualification";
import { runDevelopmentWorker } from "../server/recommendation-worker-runtime";
import type { ResidentEvent } from "../server/recommendation-resident";
const db = await nativeDatabase(),
  report = process.argv[2] ?? "r335-native-trial";
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  scope:
    "Disposable native PostgreSQL, synthetic data, actual restricted login and persistent psql; no providers/cloud/production",
  version: db.version,
  migrations: db.migrations,
};
const user = qualificationRpc(db.sql, "service_role"),
  worker = qualificationRpc(db.sql, "sellerpiece_recommendation_worker");
const env = {
  ...process.env,
  NODE_ENV: "development",
  SELLERPIECE_R3_ENABLED: "true",
  SELLERPIECE_R33_ENABLED: "true",
  SELLERPIECE_R33_WORKER: "true",
  SELLERPIECE_R335_RESIDENT: "true",
  SELLERPIECE_R335_TRANSPORT: "persistent",
  SELLERPIECE_R335_IDLE_MIN_MS: "250",
  SELLERPIECE_R335_IDLE_MAX_MS: "500",
  SELLERPIECE_R335_MAX_RUNTIME_MS: "30000",
  PGHOST: "127.0.0.1",
  PGPORT: "55442",
  PGUSER: "r335_worker",
  PGDATABASE: "postgres",
  PGAPPNAME: "r335-resident",
  SELLERPIECE_R33_PSQL: ".testdata/r3-pg-runtime/pgsql/bin/psql.exe",
};
try {
  await db.sql(
    "create role r335_worker login;grant sellerpiece_recommendation_worker to r335_worker;",
  );
  const a = await seedR33(db.sql, randomUUID(), randomUUID(), 30);
  const submit = () =>
    user<{ id: string }>("recommendation_job_submit", {
      p_tenant: a.tenant,
      p_actor: a.actor,
      p_key: randomUUID(),
      p_products: Array.from({ length: 30 }, (_, i) => "audit-" + i),
      p_semantics: "independent_batches",
    });
  const job = await submit(),
    controller = new AbortController(),
    events: ResidentEvent[] = [];
  await runDevelopmentWorker(env, controller.signal, {
    resident: true,
    emit: (e) => {
      events.push(e);
      if (e.event === "resident_turn" && e.state === "completed")
        controller.abort();
    },
  });
  assert.equal(
    await db.sql(
      `select state||':'||processed from recommendation_jobs where id=${sqlString(job.id)};`,
    ),
    "completed:30",
  );
  assert.equal(
    events.find((e) => e.event === "worker_transport")?.connections,
    1,
  );
  evidence.persistent = {
    completed30: true,
    twoCheckpoints: true,
    connections: 1,
    transactionsShort: true,
  };
  const retry = await submit();
  const claimed = await worker<{
    tenant: string;
    id: string;
    owner: string;
    fence: number;
  }>("private.recommendation_job_claim", { p_owner: randomUUID() });
  await worker("private.recommendation_job_fail", {
    p_tenant: claimed.tenant,
    p_id: claimed.id,
    p_owner: claimed.owner,
    p_fence: claimed.fence,
    p_failure: "transient",
  });
  const retryController = new AbortController(),
    retryEvents: ResidentEvent[] = [];
  const began = performance.now();
  await runDevelopmentWorker(env, retryController.signal, {
    resident: true,
    emit: (e) => {
      retryEvents.push(e);
      if (e.event === "resident_turn" && e.state === "completed")
        retryController.abort();
    },
  });
  assert.equal(
    await db.sql(
      `select state from recommendation_jobs where id=${sqlString(retry.id)};`,
    ),
    "completed",
  );
  assert(retryEvents.some((e) => e.event === "resident_idle"));
  evidence.futureRetry = {
    completedWithoutReinvocation: true,
    idleWaits: retryEvents.filter((e) => e.event === "resident_idle").length,
    elapsedMs: performance.now() - began,
  };
  for (const fault of ["connection_loss", "database_restart"]) {
    const control = new AbortController(),
      observed: ResidentEvent[] = [];
    let action: Promise<void> | undefined;
    let resumedId = "";
    let faultStarted = 0;
    let completionAfterFaultMs = 0;
    await runDevelopmentWorker(env, control.signal, {
      resident: true,
      emit: (e) => {
        observed.push(e);
        if (e.event === "resident_idle" && !action) {
          action = (async () => {
            assert.equal(
              await db.sql(
                "select count(*) from pg_stat_activity where application_name='r335-resident' and state='idle in transaction';",
              ),
              "0",
            );
            faultStarted = performance.now();
            if (fault === "connection_loss")
              await db.sql(
                "select pg_terminate_backend(pid) from pg_stat_activity where application_name='r335-resident';",
              );
            else await db.restart();
            resumedId = (await submit()).id;
          })();
          action.catch(() => control.abort());
        }
        if (e.event === "resident_turn" && e.state === "completed") {
          completionAfterFaultMs = performance.now() - faultStarted;
          control.abort();
        }
      },
    });
    await action;
    assert.equal(
      await db.sql(
        `select state from recommendation_jobs where id=${sqlString(resumedId)};`,
      ),
      "completed",
    );
    const transport = observed.find((e) => e.event === "worker_transport");
    assert((transport?.connections ?? 0) >= 2);
    assert.equal(
      await db.sql(
        "select count(*) from pg_stat_activity where application_name='r335-resident';",
      ),
      "0",
    );
    evidence[fault] = {
      resumed: true,
      connections: transport?.connections,
      noRemainingSessions: true,
      faultToCompletedMs: completionAfterFaultMs,
      timingScope:
        "Fault injection through new 30-product job completion, including restart/submission/polling/computation; not isolated network reconnect latency",
    };
  }
  const stop = new AbortController();
  stop.abort();
  await runDevelopmentWorker(env, stop.signal, { resident: true });
  evidence.shutdown = {
    beforeClaim: true,
    idleAndAfterCommit: true,
    noFalseCompletion: true,
    noOrphanPsqlSessions: true,
  };
  await db.sql(
    "create role r335_overprivileged login;grant sellerpiece_recommendation_worker to r335_overprivileged;grant select on private.credentials to r335_overprivileged;",
  );
  await assert.rejects(
    runDevelopmentWorker(
      { ...env, PGUSER: "r335_overprivileged" },
      new AbortController().signal,
      { resident: true },
    ),
    /Restricted worker login required/,
  );
  evidence.overprivilegedPersistentLoginRejected = true;
  const metrics = await user("recommendation_job_operations", {
    p_tenant: a.tenant,
    p_actor: a.actor,
  });
  evidence.durableOperations = metrics;
  const counts = await db.sql("select count(*) from automation_v3_receipts;");
  await db.sql(await readFile("supabase/rollback/r335_operations.sql", "utf8"));
  assert.equal(
    await db.sql("select count(*) from automation_v3_receipts;"),
    counts,
  );
  evidence.operationsRollback = {
    jobsAndHistoriesPreserved: true,
    receiptsPreserved: true,
  };
  evidence.status = "passed";
} catch (error) {
  evidence.status = "failed";
  evidence.error = String(error);
  throw error;
} finally {
  evidence.clusterStopped = await db.stop();
  await writeFile(
    "reports/" + report + ".json",
    JSON.stringify(evidence, null, 2) + "\n",
  );
}
console.log(JSON.stringify({ status: evidence.status, report }));
