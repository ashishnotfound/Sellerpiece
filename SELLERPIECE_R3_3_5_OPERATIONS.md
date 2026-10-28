# SellerPiece R3.3.5 — resident workers and operations

Started 27 October; final qualification 28 October 2026. Baseline `61edd23fd60bd88fff62dbb891c2592a76f1625f`. Development implementation and qualification accepted within the documented scope, with measured performance regressions and production limits retained. Historical evidence remains unchanged. Portable manifest: `reports/r335-verification.json`.

Verified qualification source commit: 78363af14c816eeb8247e73127f73e8b0c680c96. The following documentation commit records the manifest; the manifest excludes itself and this documentation commit.

## Resident scheduling and activation

Dedicated supervised command: `npx tsx scripts/run-r335-worker.ts`. It is never imported by createApp, server/index.ts, bulk startup or deployment. Requires NODE_ENV=development, the existing R3/R33/worker flags plus SELLERPIECE_R335_RESIDENT=true. Flags remain off by default. Exact loopback or existing allowlisted development-lab direct hosts with verify-full TLS only; database names and connection overrides validated. Login preflight rejects superuser, BYPASSRLS, service/extra-role membership and direct job/normalized-table/credential privileges.

The loop reuses existing claim/context/heartbeat/checkpoint/fail capabilities, SQL eligibility, leases, fences, retry dates and fair ordering. No process-local queue, new retry engine, external scheduler or provider integration. At most four lanes/global leases and one per tenant; selection <=7,500/checkpoint <=25. Idle defaults 500ms doubling to10s, reset on progress; configurable minimum >=250ms and maximum <=60s. Future-due retries are found without reinvocation. Original bounded one-shot behavior remains supported.

Finite lifetime defaults one hour, allowed one second through24hours. Unsafe startup or initial DB/preflight failure exits; recoverable after-start connection loss backs off. Authorization errors are fatal. SIGINT/SIGTERM/lifetime prevent subsequent claims/checkpoints, allow bounded in-flight calls to settle, await sibling lanes and close sessions. SQL outer timeout20s, statement15s, lock5s; a failed turn may also need a bounded fenced failure call. Shutdown is cooperative, not instantaneous. Checkpoints survive and unfinished work recovers through existing leases; interruption never falsely completes jobs.

SELLERPIECE_R335_TRANSPORT=spawn|persistent defaults spawn. Optional persistent psql sessions are bounded by lanes, serialize framed requests and use short transactions with transaction-local capability role. Every reconnect revalidates login. Output caps and sanitized stderr apply; ambiguous RPCs are never automatically replayed. The next loop turn reconciles durable authority. Process starts, verified connections and client SQL requests are separate counters. Persistent idle-in-transaction20s/connection10s timeouts apply. No additional worker grants.

## Approval investigation and implementation

Each checkpoint advances global generation. Listing/config/model versions alone do not prove it safe to bypass the global guard across histories, cooldowns and aggregate limits. Preserve conservative staleness and use the permitted explicit single-listing regeneration fallback.

Background jobs exposes saved batches and current inspection of <=25 listings, with current/stale/blocked/held/unavailable and reasons. Inspection runs existing approval logic on a clone, never committing approval. Sellers regenerate one exact saved listing, see the CURRENT old/new price, binding currency and explanation, then approve/reject individually. Missing currency disables approval. Saved receipts remain immutable. Regeneration advances generation and may stale another row; no narrower provenance or bulk approval is claimed.

Regeneration authorizes tenant/actor/saved proposal, obtains fresh exact-listing context, respects stop and uses existing prepare/resume/replay. Intent identifies the run and product, not parent-job restart/provenance. Cross-product key substitution fails. Completed replay returns the same receipt. Archived failed jobs still need fresh selection; terminal parents never silently reactivate.

Individual approval/rejection uses existing save/recovery and authoritative commit checks. An explicit full workspace refresh precedes job approval for current global authority; initial loading is unchanged. Scoped session storage preserves only tab/job/checkpoint/review flags and intent IDs through editor refresh/remount, no financial bodies. Unavailable intent storage fails closed with a visible error and releases pending state for retry; its red/intermediate/green trials remain. Epochs prevent stale inspection responses. Browser test covers stale -> regenerate -> current amount/currency/reason -> individual approval, with no simulated/live execution.

## Operations, diagnostics and retention

Additive migration `20261027135757_automation_r335_operations.sql` adds first_claimed_at, finished_at, processing_ms, private timing trigger, partial registration-count index and service-only authorized tenant summary. Historical timestamps are not backfilled. Trigger overwrites submitted timing. processingMs means cumulative released/reclaimed CLAIMED LEASE WALL TIME clamped at expiry, excluding current unfinished attempt; not CPU. Queue wait is creation to first claim, or terminal/current time if never claimed.

Scoped HTTP operations/review/regeneration/acknowledged maintenance use authenticated membership; no public worker command or unrestricted financial dashboard. Durable hot metrics: queued/processing/retry/failed/cancelled/completed/due counts, active/expired leases, oldest due age, queue wait, lease wall time, attempts/failures/exhaustion/next retry, fixed failure categories and capacity flags. Archived registrations separate. Due counts exclude expired processing leases, which have a separate count.

Process-local diagnostics hold <=128 tenant entries, fixed latency buckets and nine sanitized categories: infrastructure, authorization, stale inputs, contention, invalid request, capacity, lease, stopped, cancelled. Restart/LRU eviction resets them. They cover wrapped job RPC outcomes, not every middleware/validation rejection or durable audit. Worker events use correlation/owner/job IDs, fixed categories and per-phase client RPC latency including checkpoint. idlePolls counts null turns and can include handled no-progress turns; it does not prove every poll saw an empty eligible table. No raw exceptions, credentials or financial bodies logged.

Explicit maintenance reuses existing prune: <=100 terminal metadata rows older than30days per invocation, no cron or financial-history deletion. Submission identity, terminal summary and immutable checkpoints remain. Existing finite limits20active/queued,1000hot/tenant and bounded archives fail closed. Operators must plan retention and supervision.

Rollback `supabase/rollback/r335_operations.sql` removes only operations function/trigger/index/three columns; jobs/history/receipts survive. Apply BEFORE full R3.3 rollback. Native tests verify additive rollback and drained full chain. No Core migration/reset.

## Financial, security and fault evidence

Differential regeneration tests cover all seven strategies: Maximize profit, Maximize sales, Liquidation, Match lowest, Undercut lowest, Featured offer, Sales velocity. Existing integer-minor-unit/currency, models/binding/COGS/fee/tax/floor, fresh observations, enrollment/protection/boundaries/cooldowns/daily limits, immutable histories and approval-time checks retained. Existing financial/PPC/listing/Auth/image assertions and tolerances unchanged. An approval record cannot enable provider execution.

Independent populated tenants, forged actor/tenant/listing/proposal/key, viewer mutation denial, browser/worker direct capability denial and overprivileged login rejection pass. HTTP scope comes from identity/membership. No new worker SECURITY DEFINER or broad grants. Independent source review found missing approval amount/currency; red browser assertion reproduced it, fixed display and focused2-test browser green. Review itself was source-only.

Native PostgreSQL17.11 (`reports/r335-native-final.json`, `r335-recovery-final.json`) passes actual restricted persistent login,30products/two checkpoints/one connection, future retry while idle2.61s, backend termination and actual disposable DB restart with two verified connections each, zero remaining psql sessions and no idle-in-transaction session at fault barrier. Independent connections cover competing claims, observed renewal race, before/after-commit death, checkpoint25then30 without duplicate, stop/cancel races, expired ownership/stale fencing, four-global/one-tenant capacity, retention and rollback. Pre-claim and idle/after-commit cooperative shutdown also pass. Combined deterministic boundaries/backend termination/new invocations do NOT establish OS power-loss, hosted SIGKILL or multi-hour soak durability.

The additional timed native run (`reports/r335-native-timed.json`) also passes. Fault injection through completion of a newly submitted30-product job took990ms after backend termination and7,774ms after disposable database restart. These totals include restart/submission/polling/computation, not isolated network reconnect delay. Original native evidence is retained unchanged.

Managed Dev B `cmveqcqjfhwlpcgwqhks`, org `qqtqilrwtopzovnsgock`, reverified. Isolated `sellerpiece_r335_20261027` + companion schema preserve prior experiments. `reports/r335-managed-trial2.json`:14groups pass actual Auth/PostgREST/SQL, secure server sessions/refresh/logout, populated tenant RLS, CAS/replay/protection, review/regeneration/operations, retained results, future retry and built-browser recovery. Local worker-free createApp server; managed worker calls use owner Management API with SET LOCAL restricted capability role. Dedicated remote psql login/hosted resident process are NOT qualified. Dedicated-login qualification is native. Managed built browser predates final price-display and storage-error patches; both have local browser coverage.

Temporary schema exposure/SET-role grant restored exactly after both attempts, live406/PGRST106 verified. Final lab:4synthetic tenants,7completed/1cancelled hot jobs,1archived registration/terminal, no active job. Dev A/Core application/configuration untouched. No new project, production activation/deployment, publishing/Amazon writes, PPC spend or paid application AI.

Final public-deliverable/built-asset scan covered165files against six exact current lab key/password values and JWT/secret-key patterns: zero matched files and zero null-byte text files. The two task-owned raw key/identity copies were removed from the verified local qualification directory. User CLI authentication and private environment configuration were preserved. Synthetic lab experiments remain in place.

## Performance method and final checks

Fresh baseline468 tests/67files. Final automated **501 tests /72files passed**, zero failed/pending,154.11s. Full browser **66 passed**, zero unexpected/flaky/skipped,362.45s. TypeScript/lint/build pass; dependency audit **zero vulnerabilities**. Worker-free built smoke: six routes/zero browser errors. Exact raw outputs, failed trials, source/report hashes and commits are in `reports/r335-verification.json`. Final source checks ran after the storage-error fix; a further metadata-only finalizer check is retained. Development acceptance includes the known measured application regressions below; it does not authorize production or R3.4 execution.

`reports/r335-workers-trial.json` passed, cluster stopped. Five-sample medians for 100 processed products:

| Catalog products | Spawn ms | Persistent ms |
| ---------------- | -------: | ------------: |
| 100              |   2678.4 |         697.2 |
| 500              |   2733.9 |         818.5 |
| 1,000            |   2753.7 |         825.0 |
| 5,000            |   3313.1 |         939.5 |
| 7,500            |   3373.5 |        1074.8 |

Each spawn sample used17 client requests/connections; persistent used18 requests/one verified session (additional preflight). Internal pg_stat_statements calls were1456/1457, including nested/enqueue/profiling calls: the gain is connection/process overhead, not reduced financial work or internal SQL count. Sampled parent RSS across profiles reached196.3MiB spawn/220.3MiB persistent; modes ran sequentially in the same parent, so these are not isolated or peak-memory comparisons. Queue-wait medians216.6–281.7ms spawn/108.8–138.3ms persistent; cumulative lease-wall medians2031–2620ms/597–887ms.

Single full fairness sweeps: 7,500 products completed229.88s spawn/50.43s persistent; four100-product tenants completed4.60–5.22s/1.20–1.36s. Both sampled four-global/one-per-tenant maxima. This observes all five jobs finishing; SQL ordering/race tests cover eligibility guards, not an unlimited-arrival fairness proof. Two-minute persistent idle run:16 polls,77ms parent CPU in120.11s, sampled RSS87.9–167.7MiB and heap14.2–58.2MiB. Samples fell after collection; no multi-hour memory-stability claim.

`scripts/benchmark-r335-workers.ts`: equivalent separate spawn/persistent tenants; catalog100/500/1000/5000/7500, six retained rows/listing. Each mode/size one discarded warmup + five100-product jobs/four checkpoints: bounded-work cost versus catalog size, not five full-catalog sweeps. Separate full sweeps7500+four100 tenants use lease sampling250ms, adding overhead. Parent CPU/RSS exclude DB/child CPU; RSS sampled not peak. No production capacity/savings claim.

Matched unchanged `benchmarks/r325/application.test.ts`: both variants normalized, identical R335 schema/history, R33 baseline built UI versus current,100/5000 and five samples. Worker-free complete HTTP/built Chromium with synthetic Auth/SDK+embedded SQL/RLS, separate from cloud. Benchmarks run alone.

First matched run, median milliseconds (baseline -> current):

| Listings | First screen   | Products ready | Next page      | Edit         | Recommend    | Approve      | History API  |
| -------- | -------------- | -------------- | -------------- | ------------ | ------------ | ------------ | ------------ |
| 100      | 409.9 -> 366.6 | 85.8 -> 95.9   | 92.3 -> 93.4   | 23.0 -> 24.1 | 27.3 -> 32.4 | 27.1 -> 32.5 | 8.9 -> 8.7   |
| 5,000    | 702.3 -> 827.6 | 350.8 -> 414.6 | 206.1 -> 235.4 | 21.3 -> 23.5 | 41.6 -> 41.2 | 39.2 -> 37.9 | 14.3 -> 14.7 |

Payloads unchanged78,106/2,372,286bytes; HTTP medians63.7 ->77.0/288.9 ->310.6ms. Because the initial5,000-screen regression was125.3ms, a separate reverse-order pair repeated the same protocol without concurrent workloads. Reverse medians:100screen377.2 ->368.4ms,5,000screen731.6 ->781.0ms (+49.4ms/6.8%);5,000HTTP277.3 ->294.0ms, next page219.2 ->237.0ms. Both original/reverse raw reports retained. Small absolute interaction regressions and the repeated large-screen regression remain **unresolved measured limitations**; no proven permanent cause or blanket performance improvement is claimed. Lazy jobs/details and bounded initial payload are preserved. These builds precede only the final storage-exception catch, which has no ordinary-load work; final rebuilt assets have full regression/smoke coverage.

## Preserved experiments and unresolved limits

Distinct red/failed reports preserved. Initial missing logic; HTTP fixture receipt leakage fixed with isolated transaction; TypeScript union narrowing; browser busy-remount/tab loss fixed with ID-only restoration; selected-product assertion corrected to actual row. Managed trial1 fixed deadline elapsed before idle under API latency; trial2 observes idle then arms a future retry and passes. Native initial process starts incorrectly labeled connections; final counters distinguish failed attempts from verified sessions. An accidental old R33 stage dry-run changed only report timestamp; historical report restored byte-exact from HEAD. No prior evidence rewritten to appear current. No weakened assertions/timeouts/screenshot tolerances. Historical image timeout cause remains unconfirmed.

Production unqualified: mandatory pre-beta signup/provisioning/email confirmation, elapsed JWT beyond refresh-path coverage, hosted/pooled load, supervision/alerts/retention, longer soak and current production backup/restore/canary/rollback remain. Synthetic rollback is not current production backup. R3.4 needs separate scope/authorization and all provider/default-off gates retained.
