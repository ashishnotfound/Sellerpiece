# SellerPiece R3.3.5 operations

Implementation in progress, 27 October 2026. Baseline 61edd23fd60bd88fff62dbb891c2592a76f1625f. Fresh baseline suite: 468 tests / 67 files passed. Prior R3.3 evidence remains historical and unchanged.

## Contracts and implementation sequence

1. Explicit development resident mode reuses existing claim/context/heartbeat/checkpoint/fail capabilities, four global leases and one per tenant. Adaptive idle backoff discovers future-due retries without reinvocation. Default-off, separate command; no app/index/bulk/provider startup integration. Unit-validated initial slice; native/managed qualification pending.
2. Evaluate bounded persistent restricted psql sessions against current per-RPC spawning. Preserve the same login preflight and transaction-local capability role. No unrestricted service-role transport or new queue dependency.
3. Preserve global generation safety. Provide current-versus-stale job result inspection and explicit single-listing regeneration through existing durable operations. Manual approval/rejection remains individual and authoritative; no bypass of R1 checks.
4. Add tenant-scoped durable queue/lease/retry/age/timing summaries and clearly separate bounded process-local sanitized diagnostics. Explicit bounded archive maintenance reuses R3.3 prune; no automatic scheduler or financial-history deletion.
5. Qualify interruption/restart, database loss/restart, expired ownership, contention, stop/cancel, retention, financial parity, authorization, retained-history scale and matched app performance. Preserve failures, update manifest/handoff/test results and commit verified increments.

## Current resident slice

server/recommendation-resident.ts is an injected, testable loop with no local job state. Each turn uses the existing database authority. Idle defaults 500 ms doubling to 10 seconds; configurable min at least 250 ms/max at most 60 seconds. Explicit resident activation additionally requires SELLERPIECE_R335_RESIDENT=true. Development lifetime defaults one hour, constrained to 1 second through 24 hours; it exits on SIGINT/SIGTERM or lifetime bound. Retry eligibility stays database-owned. Shutdown stops claiming, preserves current bounded transaction semantics, waits for sibling lanes and aborts them on fatal errors. Process telemetry contains bounded counters and allowlisted events/IDs, never input bodies or untrusted error text.

scripts/run-r335-worker.ts is the dedicated supervised development entrypoint. All existing R3/R33/worker environment, target and restricted-login checks still apply. No dotenv, cloud scheduler or unattended execution. The original bounded one-shot command remains supported.

## Boundaries and acceptance

Core, Dev A, provider gates, production activation/deployment, Amazon writes, PPC spending and paid application AI remain untouched. No new Supabase project. Pre-beta signup/provisioning/email confirmation remains a mandatory blocker. Development acceptance is not yet claimed; full native/browser/managed/performance checks and subsequent slices remain pending.
