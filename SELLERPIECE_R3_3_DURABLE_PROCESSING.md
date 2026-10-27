# SellerPiece R3.3 - durable recommendation processing

27 October 2026. Baseline `a6b67ede5225e5c6c7912d06844729fd20fe6248`. Exact commits, tests and source/evidence hashes: [machine manifest](reports/r33-verification.json). Historical phase reports are unchanged.

## Scope and acceptance

R3.3 implements scoped database recommendation jobs, durable checkpoints, cancellation/retry/results, a lazy Background jobs UI and a separate explicit development runner. Local and managed qualification are distinguished below. Core application data/configuration and Dev A were untouched. No fourth project, production deployment/activation, Amazon/provider calls, PPC changes or paid application AI. R3, R33 and worker flags default off. R3.4 and unattended workers are not authorized by this result.

## Reuse and durable architecture

Reuse `automation_v3_decision_context`, `executeNormalizedAction(run/repricer)`, `automation_v3_decision_commit`, normalized records, listing/config CAS, immutable receipts, existing stop authority and tenant advisory locking. Financial formulas and approval-time validation are unchanged. The bulk/provider worker is not reused or started. Neither createApp nor server/index.ts starts this worker.

The additive job table stores server UUID, tenant/actor, idempotency UUID, sorted selection with pinned versions, configuration/account/seller/marketplace/currency binding, state, progress, attempts/failures, sanitized failure enum, lease owner/fence, stable next checkpoint event, checkpoint UUID references and retry lineage. A constrained singleton policy supplies bounds. Both tables have RLS and deny browser roles.

State transitions: queued to processing, then queued after a checkpoint or completed/retry_wait/failed/cancelled. Due retries can be claimed. Terminal identities never reactivate. Guards enforce immutable identity/selection and monotonic counters/fences. Processed equals recommended plus held; completion requires full coverage. PostgreSQL time controls expiry/due dates.

Submission explicitly means **independent batches**: at most 7,500 distinct products in one marketplace/currency, at most 25 per checkpoint. Previous checkpoints stay committed after later cancellation/failure. UI acknowledgement makes this partial completion contract explicit. This is not an atomic catalog-wide operation. The existing UI selection supports up to 500 products; API supports 7,500. Same-key replay must match actor and sorted selection, including at queue capacity.

## Claims, fences and crash recovery

Claims serialize under a scheduler advisory lock, then tenant-before-job locks. At most four unexpired global leases and one per tenant. Least recently served eligible tenant gets a bounded turn; ordering is deterministic. Eligibility is rechecked after waiting for the tenant lock so a renewed lease cannot be stolen. Reclaim increments fence/failures; exhausted jobs terminate durably.

Context, heartbeat and checkpoint verify owner/fence/nonexpired lease, current membership, normalized authority, config/account binding, permitted mode, listing versions and stop. The existing engine computes outside the short commit transaction. Checkpoint admits proposals and recommendation audit `executions` with Recommended/Rejected status only. Approvals, applied/simulation status, price execution and config writes are forbidden. Decision writes, immutable receipt, checkpoint UUID and progress commit atomically. A final lease check rolls back all writes if expiry occurs during the transaction.

Exact latest checkpoint replay with identical owner/fence/event/body returns stable progress. Conflicting content, expired ownership and older fences reject, even after another worker completes. Ambiguous committed responses cannot trigger unfenced duplication. Before-commit backend/process death leaves no checkpoint; after-commit death preserves receipt/progress. Restart resumes the next unprocessed offset with fresh bounded context and pinned remaining inputs. Changed financial/config/listing inputs fail closed; unrelated generation contention is retryable.

## Retry, cancellation and stop

Network/interruption and SQL serialization/deadlock/lock/statement timeouts use bounded exponential delay: default 2 seconds, maximum 300, at most five failures. Invalid inputs/revoked authority terminate. Storage records enum categories, never raw exception text. Failed is the durable dead-letter state. Explicit authorized retry creates one idempotent child for remaining products with fresh validation and shared logical ID; it never revives a terminal parent. Lowering the retry policy ceiling safely terminates already exhausted queued work.

Cancellation shares tenant/job authority locking, clears ownership and increments the fence. A committed checkpoint remains; cancellation committed first rejects late checkpoint/heartbeat. Existing emergency stop stays independent and blocks submission/context/renewal/commit. Shutdown before claim does nothing; after context it records a bounded retry if still authorized.

## Bounds and retained results

| Resource | Default or limit |
|---|---|
| Selection / checkpoint | 7,500 / 25 products |
| Active leases | 4 global / 1 per tenant |
| Nonterminal queue / rate | 20 per tenant / 10 new requests per minute |
| Hot job rows / lease / failures | 1,000 per tenant / 60 seconds / 5 |
| List / results page | 20 jobs / one checkpoint receipt |
| Explicit prune | 100 terminal jobs older than 30 days per call |
| Archived registrations | 10,000 per tenant; two minimal receipt rows each |
| Runner | 1-4 lanes, 1-1,000 turns per lane |

Prune writes a key-to-job registration with actor/selection digest and terminal summary/checkpoint UUID references into existing immutable automation receipts before deleting hot metadata, atomically. It copies no financial/decision bodies. Distinct kind/hash prefixes cannot match ordinary action receipts. Collision/archive capacity aborts the whole prune. Same-key identity, explicit status and saved results survive pruning with current tenant authorization; lists include hot jobs only. Manual retry needs hot failed metadata; archived failures need fresh selection. Finite archive capacity is deliberate backpressure, not eviction/unlimited retention. Normalized history retention is unchanged. Existing context has 10,000-row-per-source and 4 MiB response limits; capacity fails closed rather than truncating financial evidence.

## Worker privilege and startup

NOLOGIN sellerpiece_recommendation_worker has schema usage and five private worker RPC capabilities only. No direct job/normalized/provider credential/approval access. Narrow SECURITY DEFINER wrappers enforce job-derived tenant/actor/selection/fence checks and invoke existing service decision machinery. Trusted R1 computation and approval-time revalidation remain separate safeguards. Public user RPCs are service-only SECURITY INVOKER behind authenticated server routes.

scripts/run-r33-worker.ts requires development environment, all three flags explicitly true and separately configured restricted database login. Only loopback or exact existing lab direct hosts with verify-full TLS. URI/conninfo database names and libpq host-address/service overrides reject before connection. Preflight rejects superuser, BYPASSRLS, service/extra memberships and reviewed direct job/normalized/credential ACLs. Each RPC switches to the capability role. No service key or dotenv loading. Psql has 15-second statements, 5-second locks, 20-second child timeout, bounded output and sanitized errors, without shell interpolation.

This is a **bounded one-shot development runner**. It exits when no immediately claimable work exists or turn bounds are reached. Future-due retries require another explicit invocation. No resident scheduler, hosted pool, deployment integration or unattended startup. Do not use npm start/server for qualification; that entrypoint starts the unrelated bulk worker.

## Application and financial correctness

Service routes implement submit/list/status/cancel/retry/results with strict schemas, no-store and existing mutation permissions. Tenant/actor derive from authenticated membership with expected-scope checks; submitted tenant fields reject. No worker HTTP endpoint. The normalized Repricer Background jobs tab loads lazily, displays real partial progress/failure categories and provides cancel, retry and checkpoint result paging. Sequential polling runs every 2 seconds visible / 15 hidden while active, stops on error/unmount and adds no initial dashboard request. Session storage contains scoped ambiguous submission/retry identifiers, no financial bodies.

All seven R1 strategies are reused unchanged: Maximize profit, Maximize sales, Liquidation, Match lowest, Undercut lowest, Featured offer, Sales velocity. Missing/stale/protected/incomplete inputs produce HOLD/Rejected. Exact identity/currency, reviewed financial model/effective COGS/fees/contribution floor, boundaries/cooldowns and approval-time revalidation remain. Recommendations cannot approve/publish themselves.

Each checkpoint advances existing global decision generation. Earlier checkpoint proposals can require manual regeneration after later checkpoints/revisions. R33 preserves this conservative guard; it does not promise bulk approval across an entire job. Reload main workspace for current approval state.

## Verification and qualification limits

Baseline 434 tests / 65 files. Final automated **468 / 67 passed**, zero failures/skips, 134.58 seconds. Focused persistence/runtime/HTTP **42 passed**. Coverage includes seven strategy equivalence/actionable output; strict scope/direct access; stale/reclaimed/expired owners; exact/conflicting replay; partial cancel/stop; interruption/retry/exhaustion/lineage; changed-input races; shutdown; capacity; timezone equivalence; atomic migration failure; reduced ceiling; retention/collision/capacity and rollback. HTTP executes real router/SQL with controlled identity. Browser job test uses SQL with intercepted transport for lost submission response, results, reload and cancellation. Full browser: **65 passed**, zero failures/skips/flaky, 360.09 seconds. TypeScript, lint and build pass; dependency audit has zero vulnerabilities; worker-free built smoke passes six routes with zero browser errors. Raw results are in the manifest. No assertions/timeouts/screenshot tolerances were weakened. Historical intermittent image-timeout cause is unconfirmed.

[Native final](reports/r33-native-login-final.json): disposable PostgreSQL 17.11, synthetic Auth/data, all three migrations, actual independent psql connections. Four competing claims give one owner per tenant. Stale/conflicting commits reject. A waiting claim observes uncommitted heartbeat then preserves its renewed lease. Backend death before commit rolls back; restart preserves 25-item checkpoint and finishes 30 without duplicates after committed backend death. Stop/cancel races reject late writers. Five eligible tenants produce four global leases, one per tenant. Actual dedicated-login runtime completes; a login granted credential SELECT is rejected. Retention remains tenant-scoped. Drained rollback preserves normalized histories/immutable receipts. Clusters stopped. Not a production pool/capacity test.

[Managed final](reports/r33-managed-final.json): **11 groups passed** through local worker-free complete Express app/built Chromium to actual Auth/PostgREST/SQL. Only Dev B cmveqcqjfhwlpcgwqhks, org qqtqilrwtopzovnsgock, isolated sellerpiece_r33_20261027/private companion. Six synthetic populated tenants across three runs; old experiments preserved. Namespace-only SDK adaptation retains real login/getUser/refresh/logout/RLS. Admin-created synthetic users receive explicit application seed; public signup/provisioning is not qualified. Managed scale is 100 modeled products plus one distinct extra identity per tenant with histories.

Managed checks include sessions/isolation, direct REST/RPC/private denial, strict scope/duplicate identity, two tenant turns/two checkpoints, prune/replay/identical results/foreign archived denial, previous operation CAS/lost response/reload/two tabs/stop/approval guards and revoked sessions. Provider destinations are forbidden. Owner-authorized Management transport executes worker calls under transaction-local restricted SQL role; this is **not dedicated hosted worker-login qualification**. That adapter is native-tested. Cookie-forced expiry uses actual refresh; elapsed JWT expiry was not waited out.

Temporary API exposure and second postgres-granted SET membership are restored. Original automatic supabase_admin membership (ADMIN true, INHERIT false, SET false) matches exactly. The first restoration returned HTTP 500 after saving desired config, leaving runtime exposed despite no config diff. No role setting override existed; notification alone did not fix it. Reapplying only the temporary schema list then restoring it succeeded, followed by actual **406/PGRST106** and role verification. Evidence retains failed probes/timeout; versioned runner now checks exit codes and actual runtime. No Auth role override/grant widening. Initial stage/manifest stay unchanged; later two remapped patch files are separate. Local composition dry run passes.

## Performance

Complete app comparison: synthetic identity/SDK, actual PGlite SQL/RLS, built UI, second populated tenant and six retained records/product; five samples after warmup. Both variants use initial R33 schema, pre-R33/current UI assets. Later job-only guard/archive patches are outside this dashboard measurement.

| Products | Identity bytes both | HTTP ms before/after | First screen ms | Edit ms | Next Products page ms |
|---:|---:|---:|---:|---:|---:|
| 100 | 78,106 | 47.50 / 50.69 | 339.63 / 366.77 | 21.94 / 25.59 | 98.34 / 84.90 |
| 5,000 | 2,372,286 | 265.75 / 264.72 | 717.10 / 724.27 | 22.19 / 21.07 | 227.87 / 218.24 |

| Products | Recommendation ms before/after | Approval ms | History API ms | Parent load CPU median ms | Sampled load RSS max MB |
|---:|---:|---:|---:|---:|---:|
| 100 | 24.07 / 24.54 | 23.95 / 29.07 | 7.63 / 8.80 | 78 / 63 | 854.68 / 777.14 |
| 5,000 | 39.23 / 36.60 | 37.94 / 39.12 | 14.53 / 13.96 | 281 / 281 | 1,107.65 / 1,104.44 |

100 first screen +8% (27 ms), edit +17% (3.65 ms), approval +21% (5.12 ms); 5,000 first screen +1%. Prior loading gains are substantially preserved, with these absolute regressions disclosed. Parent process samples include harness/embedded SQL and are not peak memory/isolated engine CPU or proof of memory optimization. RPC round trips are not internal SQL counts. Full samples retained in r33-application-baseline/optimized.json.

r33-workers-trial.json profiles five **100-item jobs** at each 100/500/1,000/5,000/7,500 catalog size, after one discarded job warmup, six retained records/product. Four checkpoints/16 worker RPCs per sample, roughly 2.5-3.8 seconds including spawning psql per RPC. Not five full 7,500 sweeps. Largest context 884,266 bytes. Parent CPU/RSS excludes database/child CPU and is not peak memory.

Original separate two-lane full 7,500 versus 100 sweep: small 3.23 seconds, large progress 75 at that point, large completion 267.11 seconds. Post-checkpoint lease sampling observed zero after leases cleared, so cannot establish concurrency. Corrected r33-fairness-final.json samples immediately after claim: **small 3.070 seconds, large 261.091 seconds, large progress 75 at small completion, observed two active leases / one per tenant**. Includes extra observation SQL. Its fairnessOnly=true and empty profile arrays identify actual mode; common method boilerplate describes full profiles. Script now emits mode-specific wording; retained observations are unchanged. Native functional four-lease proof is separate. No p95, managed savings or production throughput/capacity claim.

## Migrations, review and failures

1. 20261027074907_automation_r33_recommendation_jobs.sql: atomic job/policy storage, service/capability RPCs, guards and fenced checkpoints.
2. 20261027083913_automation_r33_retry_policy_guard.sql: reduced-ceiling queued exhaustion.
3. 20261027085251_automation_r33_retained_job_receipts.sql: bounded immutable identity/checkpoint ledger and scoped wrappers.

Full rollback: supabase/rollback/r33_recommendation_jobs.sql. Stop dispatch and drain/cancel first; otherwise it refuses. Current normalized decisions/audit and receipts remain; stale original JSON is never restored. Shared NOLOGIN role remains for other isolated experiments. Patch-only retry rollback restores previous reduced-ceiling limitation; full rollback is preferable. Disposable rollback is not production backup/restore/canary qualification.

Authorized independent read-only reviewer ran no tests/workers/cloud and read no secrets. Fixed findings: reclaim after renewal, unrelated generation retry, atomic initial DDL, libpq overrides, retryable lock/timeouts, reduced ceiling and pruning identity/results loss. Final review: no remaining actionable findings. Native preflight also rejects reviewed credential-read overprivilege.

Failed native null/boolean JSON adapters/timezone fixture trials, managed SET-role denial, red ceiling/retention regressions and API restoration failures remain. Exact engine identity checks were preserved; canonical UTC fixture seeding and instant timestamp comparison fixed harness/transport. Failed managed jobs were cancelled and retained. Workspace switch interrupted browser verification; partial output retained and final run restarted. Draft report zero-byte corruption was detected/rebuilt; source/evidence null-byte scan found only that draft. No prior evidence was rewritten to look current. Temporary raw key/password copies are removed after qualification; CLI authentication/user secure config remain.

## Reproduction and release work

From repository: focused/full Vitest, Playwright, tsc, lint, build, audit and worker-free smoke. scripts/verify-r33-native.ts NEW_REPORT and scripts/benchmark-r33-workers.ts NEW_REPORT use disposable local clusters and stop them. Run benchmarks alone with fresh report names. Managed scripts mutate isolated labs, not startup/handoff checks: require same explicit scope, identity verification, secure configuration and restoration. Preserve initial stage manifest when applying later patches. Official references: [Supabase functions](https://supabase.com/docs/guides/database/functions), [PostgreSQL 17 role grants](https://www.postgresql.org/docs/17/sql-grant.html), [Supabase exposed-schema troubleshooting](https://supabase.com/kb/troubleshooting/pgrst106-the-schema-must-be-one-of-the-following-error-when-querying-an-exposed-schema).

Before R3.4, separately scope resident scheduling, cross-checkpoint approval usability, retention/retry operations and hosted least-privilege worker provisioning. Before deployment, resolve mandatory pre-beta signup/provisioning/email confirmation; verify elapsed JWT/hosted runtime, realistic managed pooled/history loads/inactive-trigger overhead; obtain current recoverable production backups/restoration, dependency/canary/rollback plans and separate explicit deployment/activation authorization. Development acceptance does not authorize marketplace workers or establish production readiness.
