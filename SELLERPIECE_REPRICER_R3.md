# SellerPiece Repricer R3 — verified storage and listing-edit increment

> **24 October continuation:** Local R3.1/R3.2 application integration has since been implemented and tested. Read [the integration report](SELLERPIECE_R3_1_R3_2.md), `reports/r31-verification.json` and the handoff for current acceptance limits. The foundation report below and October 23 evidence remain historical. Default-off/provider gates remain; R3.3 and production qualification are incomplete.


23 October 2026. **R3 is incomplete and must not be activated for production.** This report distinguishes implemented behavior from the target contract below. No core production migration, tenant activation, deployment, Amazon write, publishing or paid AI call occurred.

## Implemented functionality

Dormant normalized storage; explicit transactional activation/rollback; bounded service-only persistence; immutable migration/history/receipt records; cursor-history RPC; input-version invalidation; first HTTP/repository slice for enrollment, pausing and listing price limits. The current application retains its established persistence path. `SELLERPIECE_R3_ENABLED=false` is the default. The new endpoint is not wired into the UI.

**Unfinished engineering, not external blockers:** normalized initial workspace loading; recommendation/approval/PPC repository integration; UI patch merging and cursor-history interaction; durable repricer queue/leases/checkpoints; seven-strategy differential comparisons against scoped contexts; complete application HTTP/cloud performance qualification. Existing R1 regressions do not substitute for those missing R3 differential tests.

## Verified infrastructure

| Role | Project | Organization | Region / PostgreSQL |
|---|---|---|---|
| Authoritative application, users, credentials, business data | `reyo-image-host` / `owrztiubkhgfnsyiczzi` | `mtfbolnxgpzcckgsfucs` | Mumbai / 17.6.1.166 |
| Isolated R2/R2.5 lab | `sellerlayer@gmail.com's Project` / `cciccdynztlmujiudkcu` | `qqtqilrwtopzovnsgock` | Mumbai / 17.11.0.003 |
| Isolated R2/R3 lab | `sellerlayer@gmail.com's Project2` / `cmveqcqjfhwlpcgwqhks` | `qqtqilrwtopzovnsgock` | Mumbai / 17.11.0.003 |

Project identities were refreshed through the connected account. Core still has the same 24 deployed migrations; neither R2 nor R3 was applied there. Labs contain synthetic data only, with no production seller credentials/financial records. They are not application fallbacks or additional authorities. No distributed application cutover or distributed performance advantage is established.

```mermaid
flowchart LR
  UI[Current UI] --> API[Existing authenticated API]
  API --> CORE[Core: full automation JSON and projections]
  A[Dev A: qualification] -. isolated .- CORE
  B[Dev B: experiments] -. isolated .- CORE
```

Implemented development path, disabled in the current application:

```mermaid
flowchart LR
  H[Selected listing request] --> A[Existing Auth and owner/admin check]
  A --> R[Immutable receipt replay]
  R --> C[Selected products, profiles, assignments, velocity orders]
  C --> E[Unchanged R1 edit logic]
  E --> CAS[Listing/configuration CAS]
  CAS --> N[Normalized records in one authoritative database]
  CAS --> I[Atomic receipt and audit]
```

## Schema, repository and API

- Pending `20261023090829_automation_v3_incremental.sql`: control/configuration header; immutable original archive; normalized records; listing input versions; receipts; activation/export/deactivation/commit/cursor functions; invalidation triggers; RLS and explicit grants.
- Pending `20261023123534_automation_v3_repository.sql`: bounded edit-context/replay functions and order index `(tenant_id, data->>'productId', order_date)`.
- `POST /api/live/automation/v3/actions` inherits existing same-origin, authenticated verified-account and owner/admin checks. Tenant/actor come from the authenticated identity. Strict envelopes carry intent UUID, configuration version, exact selected listing versions and validated existing action. Maximum 100 distinct SKUs. Unsupported actions reject.
- Only `assignment`, `pauseListings`, `listingBounds` are integrated. Receipt replay precedes recomputation; the context reads selected products/assignments, profiles and qualifying orders; `executeAutomation` computes edits; only changed selected assignments persist. No canonical JSON read/write occurs on this path.
- Enrollment preserves the existing UTC order-window upper bound and seller-calendar velocity formula, including midnight. Contexts fail closed above 100 selected listings, 1,100 profile/assignment records or 10,000 qualifying orders; evidence is never silently truncated. SQL enforces payload, mutation and history-page bounds.
- Profiles are still loaded globally for selection semantics. The shared small header serializes commits; independent listing versions prevent unrelated stale conflicts but do not establish parallel commit throughput. Index selectivity/large-order query-plan qualification remains outstanding.

## Data integrity and recovery implemented

Activation checks source revision/SHA-256, tenant advisory/canonical locks, record bounds and immutable projection conflicts, archives original JSON and verifies exact reconstructed equality in one transaction. Legacy writes are fenced while active. Invalid imports roll back. Reinitialization after deactivation rejects pending a reviewed reactivation procedure.

Stable tenant/kind/id/entity identities prevent financial-record reclassification. Conflicting financial revision bodies reject; replacing a reviewed current model requires its exact prior model in history. Receipts cannot be changed/deleted through ordinary service DML or owner DML triggers. Parent tenant-retirement cascades remain possible and are tested inside rollback transactions only.

Listing input versions advance on relevant assignment/model/observation and authoritative product/cost/order changes. Configuration/auth metadata changes invalidate configuration. Product tombstones prevent stale version reuse after delete/recreate. Proposal/history writes do not invalidate unrelated inputs. Context header locks pin reads; final CAS catches subsequent changes. Deterministic locks and atomic receipts/audits prevent partial batches or duplicate retry effects.

Deactivation materializes **current normalized data** into the next legacy revision and verifies equality; it does not revive the obsolete original archive. Normalized history/archive remain retained. Do not interpret request retries as worker-crash/checkpoint qualification: no new recommendation worker exists yet. R2's outbox recovery evidence is separate.

## Verification evidence

Database tests cover activation exactness, CAS, idempotency, partial-batch rollback, immutable histories/receipts, financial replacement/reclassification, client denial/default grants, order boundaries, authoritative-input invalidation, tombstones, cursor pages, retirement and current-data rollback. Repository differential tests cover the three supported edits against the unchanged full R1 engine. HTTP tests cover default-off behavior, authenticated identity routing, strict envelopes, viewer/cross-origin denial using explicit authentication mocks.

`reports/r3-native-qualification.json`: actual loopback PostgreSQL 17.11, native `pg_dump` restored into a separate database with all public tables compared, observed backend lock waits for competing R2 saves, activation/input ordering, independent listing commits, persisted versions, unrelated tuple preservation and rollback. Auth is synthetic. The portable ignored runtime's local checksum is not a vendor-signature claim. Its loopback server was stopped after verification.

`reports/r3-cloud-edit-qualification.json`: actual development SQL in Dev B schema `sellerpiece_r3_stage_v2`; saved bounds independently read; receipt count/replay; stale/changed-intent/reclassification/deletion/foreign-context rejection; two real client roles each see only their populated synthetic tenant. Managed `auth.uid()` is used, but session/profile stubs do not prove production managed-Auth parity. Earlier `sellerpiece_r3_stage` evidence predates final hardening and is retained separately. Cloud transaction overlap was not established; native tests provide actual lock evidence.

## Performance scope and operating limits

`scripts/benchmark-r3-edits.ts` compares R2 automation-state load/save/read with the new repository over loopback HTTP/PGlite at 100/500/1,000/5,000 SKUs, clean/retained histories and changed/unchanged saves. It records serialization, bytes, SQL round trips, CPU and before/after process heap/RSS. One warmup is excluded; five measured requests per case; persisted values checked outside timing. Setup/activation is excluded. Process snapshots include embedded DB/client and are not peak memory.

These are **repository harness measurements, not complete application HTTP, cloud REST, production latency or recommendation throughput**. Both paths use three client SQL round trips; internal SQL is not counted. R2's other workspace queries are omitted. R3 does not fetch unrelated histories. No financial-calculation or distributed-throughput gain is claimed. Final tables appear in the verification addendum and machine evidence; initial overlapping runs are retained as non-controlled observations.

No new hosted service or paid AI was enabled. Existing project billing/plan headroom and production cost per seller were not measured; no monetary savings or capacity guarantee is claimed. Normalized archive plus current records adds storage during qualification; receipts/history require a future reviewed retention policy. Cross-database synchronization remains an experiment, with no runtime dependency or operational failover added.

Input invalidation triggers also acquire the per-tenant advisory lock before activation exists, to serialize input writes against activation. Installing the migration therefore has write-path overhead even for inactive tenants. That overhead has not been benchmarked and must be qualified before any core migration; a disabled API flag does not remove database triggers after installation.

## Deployment and rollback gates

Do not apply R3 to core or activate a production tenant. First finish application/job paths, scoped financial differentials, managed-Auth/RLS compatibility and complete HTTP/cloud/concurrency/load qualification. Then obtain separate production authorization, independently restore a current production backup, preflight exact versions/grants, stage the same artifact and agree a bounded canary/rollback plan.

Development only: install additive schema; create synthetic approved actors/products; save/export source state and verify hash/revision; activate; independently inspect records; exercise stale/retry/rollback. A failed migration aborts; never silently serve the stale archive for an active normalized tenant.

Rollback: stop requests, back up current state, call deactivation with expected generation, verify current canonical equality/history retention/fencing removal and subsequent legacy saves before changing routing. Do not drop normalized/archive tables. R2's function-only procedure is documented separately in `SELLERPIECE_R2_5_DEPLOYMENT_READINESS.md`.

## Remaining R3 definition-of-done work

1. Complete scoped financial model/observation/recommendation/approval/protection/emergency-stop/PPC repositories. Preserve exact cooldown/daily-limit/latest-increase evidence and monotonic financial revisions after legacy-model edits. Differential-test all seven strategies.
2. Implement normalized capability loading, compact merge, listing/config proposal provenance, cursor history/inspection, conflict recovery and responsive accessible browser coverage.
3. Implement/qualify bounded opt-in recommendation jobs, stable/coalesced IDs, durable leases/fencing/checkpoints, atomic results, retries/dead letters, cancellation and stops. Keep marketplace writes disabled.
4. Benchmark recommendation calculations, bulk assignment, history pagination, SQL plans/write amplification, complete application HTTP, concurrent workers/retries and actual development SQL/synchronization overhead.
5. Re-run final regressions after these paths exist and qualify the exact full application/database artifact before separate deployment authorization. Passing this dormant increment does **not** complete R3.

The actual immutable commit hash is supplied in the handoff/Git history; a commit cannot contain its own final hash.

## Original target contract (future work where not marked implemented above)

R2.5 qualification completed first in commit 77ef2e0. Production remains unchanged. This file records the in-flight contract; results and measured limits will replace provisional statements before delivery.

## Persistence ownership

Normalized automation records in the **same core database** become authoritative only after an explicit atomic per-tenant activation. Preserve the original canonical JSON in an immutable migration archive and block every legacy canonical write for activated tenants using a database trigger, independent of the current save function. No default activation, production migration or new development-project dependency.

Normalize current profiles, assignments, models, proposals and PPC metadata by stable keys; retain observations, model revisions, execution events and approval history as immutable records. Preserve legacy ordering on import and reject ambiguous duplicate keys/conflicting historical projections rather than silently changing financial inputs. Scalar controls/protections live in a small versioned header. A migration must reconstruct the original state exactly before activation succeeds. Incomplete activation rolls back atomically. Rollback after new writes must materialize current normalized data and verify it, never simply revive an obsolete archive.

## Bounded operations

A mutation accepts a stable intent UUID, validated existing action, expected configuration version and per-listing versions. Transactions lock records in deterministic order, reject stale/foreign versions and persist only affected records plus a compact receipt/audit entry. Mutable records carry versions; immutable IDs cannot be overwritten. A repeated UUID with identical intent returns its original receipt; a changed intent rejects. Limit selected SKUs, record count, payload bytes and history page size. External changes to products, costs, orders, preferences or seller authorization invalidate relevant input versions transactionally.

The server constructs a decision context for selected SKUs, without unrelated financial histories. Reuse the R1 engine and seven strategies; differential tests compare full and scoped inputs. Required global daily counts, latest cooldown/increase evidence and relevant orders/costs must remain exact or fail closed at explicit capacity limits. Never silently truncate evidence used by a decision. Per-SKU revisions replace unrelated global proposal invalidation; all approval-time financial/identity/strategy checks still run. Document and test this deliberate concurrency semantic change.

## Application and worker boundary

Feature capability is off by default and tenant activation is not exposed as a public signup action. Existing tenants retain the existing path. Normalized tenants use bounded mutation responses merged by the client, skipping the existing full-workspace refresh after each action. Add cursor history and individual inspection with loading/error/conflict handling; preserve design/accessibility. Legacy compatibility reads are projections of normalized records, never another writer. PPC calculations remain unchanged; any remaining compatibility loading cost must be measured and documented.

Recommendation jobs are optional and never started autonomously. Stable identities, coalescing, bounded pending queue/claims, retry/dead-letter states, lease fencing and atomic decision-plus-checkpoint persistence prevent duplicate proposals after interruption. Revalidate listing/configuration versions, cancellation and emergency stop before committing. No Amazon writer or paid AI integration.

## Verification and scope

Test independent tenants, unauthorized direct reads/writes, atomic activation/rollback, per-SKU CAS, concurrent workers, immutable conflict handling, interrupted calculation/persistence and checkpoint recovery. Measure pure calculation, local embedded SQL, actual development SQL and full application HTTP separately at 100/500/1000/5000, including retained histories and memory/CPU/serialization/bytes. Retain R2 evidence; no production speed or profit claim. Re-run all regressions, browser/accessibility, image/listing/PPC/accounting/Auth, TypeScript/build/lint/audit and built smoke before final delivery.


## Verification addendum — measured results

366 automated checks / 52 files passed; latest focused database/repository/HTTP checks 34/34. All 54 browser tests passed without retries or skipped cases (310.5 seconds). TypeScript/build/lint, full dependency audit (0 known vulnerabilities), built assets and isolated smoke (0 browser errors) passed. Existing bundle warnings remain. Image tests passed unchanged; the historical intermittent timeout remains unconfirmed, with no timeout increase. No live SMTP/Amazon/provider-delivery claim is added.

The final native run also terminated a backend after its edit function executed but before COMMIT. A separate connection compared all public tables exactly, found no partial edit/receipt, then retried and independently verified one receipt, the saved bound and input version 7. This tests aborted-connection recovery, not host power-loss durability or future worker checkpoints.

Controlled local repository HTTP medians (milliseconds; R2 → R3):

| SKUs | History | Unchanged | Changed | Changed response bytes R2 → R3 |
|---:|---|---:|---:|---:|
| 100 | Clean | 34.46 → 6.81 | 41.86 → 4.85 | 384409 → 351 |
| 100 | Retained | 63.89 → 7.44 | 63.73 → 5.77 | 905556 → 351 |
| 500 | Clean | 130.30 → 7.08 | 132.57 → 5.96 | 1911209 → 351 |
| 500 | Retained | 387.99 → 5.75 | 334.89 → 6.95 | 4524356 → 351 |
| 1000 | Clean | 263.05 → 7.87 | 267.64 → 5.71 | 3819709 → 351 |
| 1000 | Retained | 640.87 → 5.81 | 604.77 → 5.06 | 9047856 → 351 |
| 5000 | Clean | 1389.62 → 6.72 | 1338.02 → 6.03 | 19119709 → 351 |
| 5000 | Retained | 3880.37 → 6.49 | 3571.43 → 6.07 | 45335856 → 351 |

Both paths issue 3 client SQL statements per measured request. Initial benchmark files with `-initial` suffix retain overlapping observations and are excluded from these final comparisons. JSON serialization, CPU and process memory snapshots are retained per request; no peak-memory improvement is claimed. No R3 cloud-throughput or full-application latency comparison exists yet.

Actual Dev A SQL medians for the comparable original R2 save functions (milliseconds):

| SKUs | History | Unchanged baseline → optimized | Changed baseline → optimized |
|---:|---|---:|---:|
| 100 | Original comparable | 13.68 → 7.82 | 13.74 → 7.17 |
| 100 | Retained | 37.86 → 15.74 | 38.88 → 16.80 |
| 500 | Original comparable | 67.38 → 34.67 | 70.92 → 34.91 |
| 500 | Retained | 220.28 → 77.64 | 206.00 → 78.66 |
| 1000 | Original comparable | 143.18 → 71.30 | 147.90 → 65.86 |
| 1000 | Retained | 432.81 → 227.43 | 372.46 → 188.50 |
| 5000 | Original comparable | 1547.50 → 698.30 | 1484.43 → 684.67 |
| 5000 | Retained | 3858.59 → 2547.38 | 3701.85 → 1891.70 |

At 5,000 SKUs the original-comparable unchanged SQL reduction was 54.9%, and the retained-history reduction was 34.0%; the historical 43–51% range is not presented as an exact reproduced result. Transactional rollback preserved pre-existing lab records after every timing call. Internal canonical/projection/history assertions ran, but timings exclude commit durability and are not REST latency. Literal compressible benchmark evidence is not a financial-engine workload. Local R2 baseline-versus-optimized HTTP repeat is separate in reports/r25-r2-reproduction.json; it cannot directly reproduce a cloud SQL percentage.
