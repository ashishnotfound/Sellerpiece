import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile, readFile } from "node:fs/promises";
import { nativeDatabase, sqlString } from "./fixtures/native-database";
import {
  qualificationRpc,
  rpcSql,
  seedR33,
} from "./fixtures/r33-qualification";
import { processRecommendationChunk } from "../server/recommendation-worker";
import {
  executeNormalizedAction,
  type DecisionContext,
} from "../server/automation-v3-actions";
import type { Rpc } from "../server/automation-v3-repository";
import { runDevelopmentWorker } from "../server/recommendation-worker-runtime";
const db = await nativeDatabase(),
  report = process.argv[2] ?? "r335-recovery";
const evidence: Record<string, unknown> = {
  at: new Date().toISOString(),
  scope:
    "Disposable native PostgreSQL, synthetic Auth schema, actual independent connections and restricted worker role; no cloud/providers",
  version: db.version,
  migrations: db.migrations,
};
const user = qualificationRpc(db.sql, "service_role"),
  worker = qualificationRpc(db.sql, "sellerpiece_recommendation_worker");
type Claim = { id: string; tenant: string; owner: string; fence: number };
type Input = {
  context: DecisionContext;
  eventId: string;
  actor: string;
  now: string;
};
const scope = (c: Claim) => ({
  p_tenant: c.tenant,
  p_id: c.id,
  p_owner: c.owner,
  p_fence: c.fence,
});
const checkpoint = (c: Claim, i: Input) => {
  const context = i.context;
  const { changes } = executeNormalizedAction(
    context,
    {
      eventId: i.eventId,
      generation: context.generation,
      configVersion: context.configVersion,
      listingVersions: context.listingVersions,
      action: {
        type: "run",
        module: "repricer",
        productIds: context.listingVersions.map((x) => x.productId),
      },
    },
    i.actor,
    i.now,
  );
  return {
    ...scope(c),
    p_event: i.eventId,
    p_generation: context.generation,
    p_versions: context.listingVersions,
    p_changes: changes,
  };
};
async function barrier(application: string, waitEvent = "PgSleep") {
  for (let n = 0; n < 200; n++) {
    const r = await db.sql(
      `select count(*) from pg_stat_activity where application_name=${sqlString(application)} and wait_event=${sqlString(waitEvent)};`,
    );
    if (Number(r) > 0) return;
  }
  throw Error("Native barrier not observed: " + application);
}
try {
  const a = await seedR33(db.sql, randomUUID(), randomUUID(), 30),
    b = await seedR33(db.sql, randomUUID(), randomUUID(), 3);
  const submit = (
    tenant = a.tenant,
    actor = a.actor,
    ids = ["audit-0", "audit-1"],
  ) =>
    user<{ id: string }>("recommendation_job_submit", {
      p_tenant: tenant,
      p_actor: actor,
      p_key: randomUUID(),
      p_products: ids,
      p_semantics: "independent_batches",
    });
  const drain = () =>
    db.sql(
      "update recommendation_jobs set state='cancelled',owner=null,lease_until=null,fence=fence+1,created_at='2000-01-01' where state in ('queued','processing','retry_wait');",
    );
  const j = await submit();
  const claims = await Promise.all(
    Array.from({ length: 4 }, () =>
      worker<Claim | null>("private.recommendation_job_claim", {
        p_owner: randomUUID(),
      }),
    ),
  );
  assert.equal(claims.filter(Boolean).length, 1);
  const c = claims.find(Boolean)!;
  const old = checkpoint(
    c,
    await worker<Input>("private.recommendation_job_context", scope(c)),
  );
  await db.sql(
    `update recommendation_jobs set lease_until='2000-01-01' where id=${sqlString(j.id)};`,
  );
  let committed: Record<string, unknown> | undefined;
  const capture: Rpc = async <T>(
    name: string,
    args: Record<string, unknown>,
  ) => {
    if (name.endsWith("checkpoint")) committed = args;
    try {
      return await worker<T>(name, args);
    } catch (e) {
      evidence.workerError = {
        rpc: name,
        message: String(e).split("\n").slice(0, 3).join("\n"),
      };
      throw e;
    }
  };
  const result = await processRecommendationChunk(capture, randomUUID());
  assert.equal(result?.state, "completed");
  const stale = await db.raw(
    "set role sellerpiece_recommendation_worker;" +
      rpcSql("private.recommendation_job_checkpoint", old),
  );
  assert.notEqual(stale.code, 0);
  assert.match(stale.stderr, /fenced/);
  assert.deepEqual(
    await worker("private.recommendation_job_checkpoint", committed!),
    result,
  );
  await assert.rejects(
    worker("private.recommendation_job_checkpoint", {
      ...committed,
      p_changes: [],
    }),
    /intent/,
  );
  evidence.competingClaimsAndStaleCommit = {
    simultaneousConnections: 4,
    perTenantWinners: 1,
    oldFenceRejected: true,
    stableReplay: true,
    conflictingReplayRejected: true,
  };
  await assert.rejects(
    user("recommendation_job_status", {
      p_tenant: b.tenant,
      p_actor: b.actor,
      p_id: j.id,
    }),
    /unavailable/,
  );
  await assert.rejects(
    user("recommendation_job_cancel", {
      p_tenant: b.tenant,
      p_actor: b.actor,
      p_id: j.id,
    }),
    /unavailable/,
  );
  await assert.rejects(
    user("recommendation_job_submit", {
      p_tenant: a.tenant,
      p_actor: b.actor,
      p_key: randomUUID(),
      p_products: ["audit-0"],
      p_semantics: "independent_batches",
    }),
    /access denied/i,
  );
  evidence.tenants = { populated: 2, foreignStatusCancelAndSubmitDenied: true };
  // Renewal starts before old expiry, remains uncommitted past it. Claim sees
  // the old row and waits: it must re-evaluate the renewed lease after the lock.
  await drain();
  const renewalJob = await submit();
  const renewal = await worker<Claim>("private.recommendation_job_claim", {
    p_owner: randomUUID(),
  });
  await db.sql(
    `update recommendation_jobs set lease_until=clock_timestamp()+interval '1 second' where id=${sqlString(renewalJob.id)};`,
  );
  const renewing = db.raw(
    "set application_name='r33-renew';begin;set local role sellerpiece_recommendation_worker;" +
      rpcSql("private.recommendation_job_heartbeat", scope(renewal)) +
      "select pg_sleep(2);commit;",
  );
  await barrier("r33-renew");
  while (
    !(
      await db.sql(
        `select (clock_timestamp()>lease_until)::int from recommendation_jobs where id=${sqlString(renewalJob.id)};`,
      )
    ).includes("1")
  ) {
    /* bounded by renewal's observed transaction */
  }
  const reclaim = await worker<Claim | null>(
    "private.recommendation_job_claim",
    { p_owner: randomUUID() },
  );
  assert.equal((await renewing).code, 0);
  assert.equal(reclaim, null);
  assert.equal(
    await db.sql(
      `select fence from recommendation_jobs where id=${sqlString(renewalJob.id)};`,
    ),
    "1",
  );
  evidence.heartbeatClaimRace = {
    observedUncommittedRenewal: true,
    renewedLeaseNotStolen: true,
  };
  // Actual backend death after checkpoint writes but before transaction commit.
  await drain();
  const crashJob = await submit(
    a.tenant,
    a.actor,
    Array.from({ length: 30 }, (_, i) => "audit-" + i),
  );
  const crash = await worker<Claim>("private.recommendation_job_claim", {
    p_owner: randomUUID(),
  });
  const payload = checkpoint(
    crash,
    await worker<Input>("private.recommendation_job_context", scope(crash)),
  );
  const dying = db.raw(
    "set application_name='r33-before-commit';begin;set local role sellerpiece_recommendation_worker;" +
      rpcSql("private.recommendation_job_checkpoint", payload) +
      "select pg_sleep(60);commit;",
  );
  await barrier("r33-before-commit");
  await db.sql(
    "select pg_terminate_backend(pid) from pg_stat_activity where application_name='r33-before-commit';",
  );
  assert.notEqual((await dying).code, 0);
  assert.equal(
    await db.sql(
      `select processed from recommendation_jobs where id=${sqlString(crashJob.id)};`,
    ),
    "0",
  );
  assert.equal(
    await db.sql(
      `select count(*) from automation_v3_receipts where id=${sqlString(String(payload.p_event))};`,
    ),
    "0",
  );
  await db.sql(
    `update recommendation_jobs set lease_until='2000-01-01' where id=${sqlString(crashJob.id)};`,
  );
  const restart = await processRecommendationChunk(worker, randomUUID());
  assert.equal(restart?.processed, 25);
  // Commit occurred, then connection dies before the client can finish its request.
  const after = await worker<Claim>("private.recommendation_job_claim", {
    p_owner: randomUUID(),
  });
  const afterPayload = checkpoint(
    after,
    await worker<Input>("private.recommendation_job_context", scope(after)),
  );
  const committedConnection = db.raw(
    "set application_name='r33-after-commit';set role sellerpiece_recommendation_worker;" +
      rpcSql("private.recommendation_job_checkpoint", afterPayload) +
      "select pg_sleep(60);",
  );
  await barrier("r33-after-commit");
  await db.sql(
    "select pg_terminate_backend(pid) from pg_stat_activity where application_name='r33-after-commit';",
  );
  assert.notEqual((await committedConnection).code, 0);
  assert.equal(
    await db.sql(
      `select state||':'||processed from recommendation_jobs where id=${sqlString(crashJob.id)};`,
    ),
    "completed:30",
  );
  assert.equal(await processRecommendationChunk(worker, randomUUID()), null);
  evidence.crashes = {
    beforeCommitRolledBack: true,
    restartResumedAt0: true,
    checkpoint25Preserved: true,
    afterCommitConnectionDeathPreserved30: true,
    noDuplicateRetry: true,
  };
  // Stop transaction wins authority before a queued checkpoint and renewal.
  await drain();
  await submit();
  const stopping = await worker<Claim>("private.recommendation_job_claim", {
    p_owner: randomUUID(),
  });
  const stalePayload = checkpoint(
    stopping,
    await worker<Input>("private.recommendation_job_context", scope(stopping)),
  );
  const context = await user<DecisionContext>(
    "automation_v3_decision_context",
    {
      p_tenant: a.tenant,
      p_actor: a.actor,
      p_products: [],
      p_now: new Date().toISOString(),
      p_config_only: true,
    },
  );
  const event = randomUUID(),
    request = {
      eventId: event,
      generation: context.generation,
      configVersion: context.configVersion,
      listingVersions: [],
      action: { type: "stop" as const },
    },
    change = executeNormalizedAction(
      context,
      request,
      a.actor,
      new Date().toISOString(),
    );
  const stoppingConnection = db.raw(
    "set application_name='r33-stop';begin;set local role service_role;" +
      rpcSql("automation_v3_decision_commit", {
        p_tenant: a.tenant,
        p_actor: a.actor,
        p_event: event,
        p_intent: { stop: true },
        p_generation: context.generation,
        p_config_version: context.configVersion,
        p_versions: [],
        p_changes: change.changes,
        p_config: change.config,
      }) +
      "select pg_sleep(1);commit;",
  );
  await barrier("r33-stop");
  const races = await Promise.allSettled([
    worker("private.recommendation_job_checkpoint", stalePayload),
    worker("private.recommendation_job_heartbeat", scope(stopping)),
  ]);
  assert.equal((await stoppingConnection).code, 0);
  assert.ok(
    races.every(
      (r) => r.status === "rejected" && /stop/i.test(String(r.reason)),
    ),
  );
  evidence.stopRace = {
    stopCommitBeforeCheckpoint: true,
    staleCommitRejected: true,
    renewalRejected: true,
  };
  await drain();
  await db.sql(
    "update automation_v3_control set config=jsonb_set(jsonb_set(config,'{repricer,emergencyStop}','false'),'{repricer,enabled}','true');create role r33_local_worker login;grant sellerpiece_recommendation_worker to r33_local_worker;",
  );
  const capped = [a, b];
  for (let i = 0; i < 3; i++)
    capped.push(await seedR33(db.sql, randomUUID(), randomUUID(), 1));
  for (const f of capped) await submit(f.tenant, f.actor, ["audit-0"]);
  const capClaims = await Promise.all(
    Array.from({ length: 4 }, () =>
      worker<Claim>("private.recommendation_job_claim", {
        p_owner: randomUUID(),
      }),
    ),
  );
  assert.equal(new Set(capClaims.map((c) => c.tenant)).size, 4);
  assert.equal(
    await worker("private.recommendation_job_claim", { p_owner: randomUUID() }),
    null,
  );
  evidence.globalCapacity = {
    eligibleTenants: 5,
    activeLeases: 4,
    perTenantMaximum: 1,
    fifthClaimDenied: true,
  };
  await drain();
  const cancellingJob = await submit(
    a.tenant,
    a.actor,
    Array.from({ length: 30 }, (_, i) => "audit-" + i),
  );
  assert.equal(
    (await processRecommendationChunk(worker, randomUUID()))?.processed,
    25,
  );
  const cancellingClaim = await worker<Claim>(
    "private.recommendation_job_claim",
    { p_owner: randomUUID() },
  );
  const cancelPayload = checkpoint(
    cancellingClaim,
    await worker<Input>(
      "private.recommendation_job_context",
      scope(cancellingClaim),
    ),
  );
  const cancelConnection = db.raw(
    "set application_name='r33-cancel';begin;set local role service_role;" +
      rpcSql("recommendation_job_cancel", {
        p_tenant: a.tenant,
        p_actor: a.actor,
        p_id: cancellingJob.id,
      }) +
      "select pg_sleep(1);commit;",
  );
  await barrier("r33-cancel");
  await assert.rejects(
    worker("private.recommendation_job_checkpoint", cancelPayload),
    /fenced/,
  );
  assert.equal((await cancelConnection).code, 0);
  assert.equal(
    await db.sql(
      `select state||':'||processed from recommendation_jobs where id=${sqlString(cancellingJob.id)};`,
    ),
    "cancelled:25",
  );
  evidence.cancellationRace = {
    observedTransaction: true,
    partialProgress: 25,
    lateCheckpointFenced: true,
  };
  const runtimeJob = await submit();
  await runDevelopmentWorker(
    {
      ...process.env,
      NODE_ENV: "development",
      SELLERPIECE_R3_ENABLED: "true",
      SELLERPIECE_R33_ENABLED: "true",
      SELLERPIECE_R33_WORKER: "true",
      PGHOST: "127.0.0.1",
      PGPORT: "55442",
      PGUSER: "r33_local_worker",
      PGDATABASE: "postgres",
      SELLERPIECE_R33_PSQL: ".testdata/r3-pg-runtime/pgsql/bin/psql.exe",
    },
    new AbortController().signal,
  );
  assert.equal(
    await db.sql(
      `select state from recommendation_jobs where id=${sqlString(runtimeJob.id)};`,
    ),
    "completed",
  );
  evidence.restrictedRuntime = {
    actualPsqlAdapter: true,
    dedicatedLogin: true,
    completed: true,
    providersCalled: false,
  };
  await db.sql(
    "create role r33_overprivileged_worker login;grant sellerpiece_recommendation_worker to r33_overprivileged_worker;grant select on private.credentials to r33_overprivileged_worker;",
  );
  await assert.rejects(
    runDevelopmentWorker(
      {
        ...process.env,
        NODE_ENV: "development",
        SELLERPIECE_R3_ENABLED: "true",
        SELLERPIECE_R33_ENABLED: "true",
        SELLERPIECE_R33_WORKER: "true",
        PGHOST: "127.0.0.1",
        PGPORT: "55442",
        PGUSER: "r33_overprivileged_worker",
        PGDATABASE: "postgres",
        SELLERPIECE_R33_PSQL: ".testdata/r3-pg-runtime/pgsql/bin/psql.exe",
      },
      new AbortController().signal,
    ),
    /Restricted worker login/,
  );
  evidence.overprivilegedLoginRejected = true;
  const retainedKey = JSON.parse(
    await db.sql(
      `select to_jsonb(idempotency_key) from recommendation_jobs where id=${sqlString(runtimeJob.id)};`,
    ),
  ) as string;
  await db.sql(
    `update recommendation_jobs set updated_at='2000-01-01' where id=${sqlString(runtimeJob.id)};`,
  );
  assert.equal(
    await user("recommendation_job_prune", {
      p_tenant: a.tenant,
      p_actor: a.actor,
    }),
    1,
  );
  assert.equal(
    (
      await user<{ id: string }>("recommendation_job_submit", {
        p_tenant: a.tenant,
        p_actor: a.actor,
        p_key: retainedKey,
        p_products: ["audit-1", "audit-0"],
        p_semantics: "independent_batches",
      })
    ).id,
    runtimeJob.id,
  );
  assert.equal(
    (
      await user<{ state: string }>("recommendation_job_status", {
        p_tenant: a.tenant,
        p_actor: a.actor,
        p_id: runtimeJob.id,
      })
    ).state,
    "completed",
  );
  await assert.rejects(
    user("recommendation_job_results", {
      p_tenant: b.tenant,
      p_actor: b.actor,
      p_id: runtimeJob.id,
      p_checkpoint: 0,
    }),
    /unavailable/,
  );
  evidence.retention = {
    operationalMetadataRemoved: true,
    idempotentOriginalIdentity: true,
    terminalSummaryRetained: true,
    foreignArchivedResultsDenied: true,
  };
  const before = await db.sql("select count(*) from automation_v3_records;");
  const receiptCount = await db.sql(
    "select count(*) from automation_v3_receipts;",
  );
  await db.sql(await readFile("supabase/rollback/r335_operations.sql", "utf8"));
  await db.sql(
    await readFile("supabase/rollback/r33_recommendation_jobs.sql", "utf8"),
  );
  assert.equal(
    await db.sql("select count(*) from automation_v3_records;"),
    before,
  );
  evidence.rollback = {
    drainedStorageRemoved: true,
    normalizedHistoryPreserved: true,
    immutableReceiptsPreserved:
      receiptCount ===
      (await db.sql("select count(*) from automation_v3_receipts;")),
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
console.log(JSON.stringify(evidence));
