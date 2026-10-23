# SellerPiece R2 — database architecture and recovery verification

23 October 2026. Continues R1 commit `a2198b9`; no implementation restart or Phase R3 work. **Production remains unchanged.** This delivery packages a measured single-database save optimization and verifies a private distributed recovery experiment. It does not activate distributed application routing, a marketplace worker, Amazon publishing, price changes or paid AI.

## Verified projects and actual roles

| Project | Immutable ID | Organization | Region / PostgreSQL | Actual role |
|---|---|---|---|---|
| reyo-image-host | `owrztiubkhgfnsyiczzi` | sellerboardv2 / `mtfbolnxgpzcckgsfucs` | Mumbai `ap-south-1` / 17.6.1.166 | Existing sole application/Auth authority; unchanged |
| sellerlayer@gmail.com's Project | `cciccdynztlmujiudkcu` | sellerlayer@gmail.com's Org / `qqtqilrwtopzovnsgock` | Mumbai / 17.11.0.003 | Private synthetic benchmark and outbox source laboratory |
| sellerlayer@gmail.com's Project2 | `cmveqcqjfhwlpcgwqhks` | Same SellerLayer organization | Mumbai / 17.11.0.003 | Private synthetic benchmark and inbox/checkpoint laboratory |

All three were verified through authenticated project metadata and database queries. Initial access to the two development projects was denied; connecting the SellerLayer account resolved it. Organization ownership association and administrative access are verified; the connector does not expose the individual human billing-role membership. Other accessible projects were not substituted or changed.

Both additional projects initially had no application tables/functions/migrations, Auth users, Storage objects or Edge Functions. Core initially had 6 Auth users, 6 tenants, 8 Storage objects, 24 migrations and one 3,066-byte automation record at revision 2. Those core values remain unchanged. Development labs contain synthetic data only; neither is an application authentication authority.

## Architecture decision

Keep application ownership in core and retain unused capacity in the two development projects. The repeated save optimization delivers a material benefit without cross-project requests. Distributed delivery adds requests, credentials, retry state and eventual-consistency boundaries; this phase has not demonstrated a production application benefit that pays for that complexity. The measured control-plane prototype is not a reason to split seller financial transactions.

Before:

```mermaid
flowchart LR
  UI[SellerPiece browser] --> API[Authenticated server]
  API --> CORE[Core Supabase: Auth, tenants, listings, inventory, finance, PPC, automation]
  CORE --> JSON[Canonical automation JSON]
  JSON --> ROWS[Per-record projection writes]
```

Verified development result, without a production cutover:

```mermaid
flowchart LR
  UI[Existing browser] --> API[Existing authenticated server]
  API --> CORE[Core Supabase: unchanged production authority]
  MIG[Versioned optimized save migration: not deployed to core] -. future controlled deployment .-> CORE
  LAB1[Development project 1: synthetic source/outbox and SQL comparison] -->|Bounded manual test delivery| LAB2[Development project 2: inbox, immutable versions, latest snapshot checkpoint]
  TEST[Controlled test driver] --> LAB1
  TEST --> LAB2
```

### Ownership and routing

Core continues to own Auth sessions, profiles, memberships, credentials, products, listings, inventory, orders, financial events, costs, PPC settings, repricer controls, approvals and canonical automation state. No seller credentials, Auth users or authoritative financial data were replicated. Existing server authorization, RLS, financial calculations and all seven repricer strategies remain intact.

The development source outbox is an experimental surrogate, not a second production authority. Receiver snapshots are derived from immutable synthetic source events. A future justified history/decision projection could use this contract, but must never authorize an approval or override current core financial and listing-integrity checks. There is no client-selectable database and no active cross-project application hot path.

If either development project is unavailable, the current application has no new dependency on it. This is workload isolation, not automatic high availability or failover for core. Future replicas must fail closed for stale evidence; they cannot replace core authorization or invent missing financial inputs.

## Implemented changes

- `supabase/migrations/20261022121225_automation_projection_batching.sql`: retains the existing `save_automation_state` signature, canonical JSON, owner/admin membership check, service-only execution, row lock, revision CAS, audit entry and transaction boundary. Replaces per-record statements with set-based projection inserts. Editable rows update only when JSON differs; immutable histories keep the first value. Duplicate IDs retain the old first-historical/last-editable behavior, including keyword/event/price-derived projections. Missing revisions now reject explicitly. Existing profile-pruning and orphan-repair behavior remains unchanged.
- `supabase/rollback/automation_projection_batching.sql`: function-only rollback generated from the original checked-in implementations. Tested without removing canonical state or history. No table/data deletion or destructive schema migration is needed.
- `benchmarks/r2/harness.sql`, `recovery.sql`: private, synthetic-only inbox/outbox, bounded claims, retry/lease fencing, immutable entity versions and monotonic latest-snapshot checkpoints. No scheduler or autonomous dispatcher is installed.
- `scripts/prepare-r2-lab.ts` and generated laboratory SQL: reproducible fresh development setup and source-derived comparison functions. Historical cloud patch files record recovery/revision/bounds changes. Never install the lab on core.
- `scripts/benchmark-r2-local.ts`: isolated loopback HTTP plus embedded Postgres save/read benchmark with real R1-shaped synthetic records and retained histories.
- R2 database/recovery/process tests and an additional concurrent in-memory PNG/JPEG check. TypeScript includes the benchmark worker. No existing test assertions or timeouts were weakened.

The canonical JSON and full response are still rewritten/transferred. This phase removes unnecessary projection heap updates and per-record SQL statement overhead, not all state amplification. Server reads still use existing bounded financial windows; there is no claim of a complete normalization, paged repricer state API or faster pricing calculation algorithm.

## Synchronization and recovery contract

The source commits an immutable event before delivery. The receiver commits its inbox/version/checkpoint transaction before acknowledgement. These are separate local transactions; there is no unsafe attempt to atomically write two Supabase databases.

Delivery is **at least once**, with idempotent SQL effects. `(origin, tenant, event key)` identifies a delivery; a changed payload under the same key rejects. `(tenant, entity, revision)` identifies immutable snapshot content; conflicting content at any retained revision rejects the entire incoming batch. Different event IDs carrying equivalent versions are safe. Older versions may enter history but cannot roll the current snapshot backwards.

The checkpoint is the highest applied full-snapshot revision, not proof that every intervening event arrived. Reconciliation compares desired source snapshots with receiver checkpoints and resends missing state under a reviewed repair key. Exhausted events remain available as dead-letter evidence. This is not a gap-complete financial-ledger replication contract.

Claims are limited to 1–100. Expired fifth-attempt cleanup is separately limited to the requested bound and uses `SKIP LOCKED`; claiming and cleanup together touch at most twice that bound. Leases last 30 seconds, carry a fencing token and permit at most five attempts. Failed deliveries back off exponentially. Old/expired tokens cannot acknowledge a new lease. Receiver batches are limited to 100 events and 1 MiB; enqueue checks the singleton envelope, including its array overhead. A future dispatcher must also pack multiple events by total byte size.

### Persisted recovery evidence

`reports/r2-cloud-recovery.json` records eight actual cloud test groups and post-review boundary checks:

1. Injected network/database unavailability by withholding receiver calls: two committed source events remain pending; receiver has zero rows.
2. Partial synchronization and lost acknowledgement: only the first receiver checkpoint exists while source leases/retries remain durable.
3. Fresh claims from persisted state: retry inserts only the missing event, rejects the old lease token and acknowledges both source records.
4. Revision 3 followed by revision 2: current state remains revision 3 and the stale version remains historical.
5. One valid and one conflicting event: the entire batch rolls back, including the otherwise valid inbox/checkpoint write.
6. A deliberately exhausted missed event: reconciliation restores revision 5 from retained source content while keeping the dead event.
7. Two concurrent bounded claimers: ten distinct source events are claimed and independently persisted at the receiver, then acknowledged.
8. Foreign tenant/origin and direct `authenticated`/`anon` requests are rejected on both development projects.

The driver independently inspected 13 final entity checkpoints and source sent/dead states. After review, cloud checks also verified envelope rejection and exactly one expired row cleaned by a claim limit of one; remaining exhausted records were retained and later cleaned within a larger bound.

Local process tests use separate child processes and on-disk Postgres files. They stop after committing a source lease, then after committing the receiver but before acknowledgement, and finally reopen both stores. Final inspection verifies one inbox effect, revision 5 and a sent source record after three attempts. Embedded databases are closed to flush files between stages; this models worker loss between committed operations, not an unclean PostgreSQL/storage crash.

No Supabase project was paused, no real regional outage was induced, and no deployed production cross-project worker was tested. These boundaries are explicit; successful SQL responses alone are not the recovery evidence.

## Performance evidence

The original October 22 development samples are preserved in `reports/r2-database-benchmark.json`: 60 cases, including 43–51% lower median unchanged-save SQL time at 5,000 listings. The controlled October 23 repeat uses one project at a time, alternating baseline/optimized order, three trials, identical input and independent retained-history checks. It reproduced **39–43%**, not the exact earlier range. Both results are retained rather than selecting the larger percentages.

The additional retained workload uses three observations and simulated price-history executions per listing, unique event IDs, 100/500/1,000/5,000 listings and unchanged/one-edit phases. At 5,000 it retains 15,000 observations and 15,000 executions; canonical JSON is 38.1 MB. It is synthetic and compressible, and excludes actual pricing calculations, provider calls and real seller traffic.

Actual development cloud SQL, three-trial medians (milliseconds):

| Project | Listings | Unchanged: baseline → optimized | One edit: baseline → optimized | Unchanged reduction |
|---|---:|---:|---:|---:|
| 1 | 100 | 39.0 → 14.4 | 42.3 → 14.2 | 63.1% |
| 1 | 500 | 196.4 → 79.7 | 190.4 → 71.4 | 59.4% |
| 1 | 1000 | 518.2 → 196.1 | 394.5 → 160.9 | 62.2% |
| 1 | 5000 | 4,082.1 → 1,930.6 | 4,170.6 → 2,151.5 | 52.7% |
| 2 | 100 | 40.9 → 15.7 | 41.5 → 15.5 | 61.5% |
| 2 | 500 | 212.3 → 83.4 | 207.1 → 78.8 | 60.7% |
| 2 | 1000 | 458.2 → 188.3 | 416.1 → 155.4 | 58.9% |
| 2 | 5000 | 4,389.4 → 1,843.3 | 3,734.6 → 1,967.6 | 58.0% |

Local loopback HTTP + embedded Postgres, three-trial medians (milliseconds):

| Listings | Unchanged: baseline → optimized | One edit: baseline → optimized | Request bytes | Highest sampled process RSS MiB |
|---:|---:|---:|---:|---:|
| 100 | 111.9 → 53.8 | 108.0 → 56.8 | 604,722 | 773.8 |
| 500 | 342.0 → 222.8 | 343.9 → 214.6 | 3,028,722 | 583.2 |
| 1000 | 678.4 → 418.3 | 677.4 → 415.4 | 6,058,722 | 655.8 |
| 5000 | 3,688.6 → 2,400.1 | 3,594.5 → 2,365.4 | 30,386,722 | 1,450.1 |

All 72 local request results retain their CPU/heap/RSS samples. Two client SQL statements are issued per request in both modes. The number of nested DML statements changes from per-record execution to a fixed set of projection statements; index probes/JSON scans still scale with records. No measured nested-query count or WAL reduction is invented. `reports/r2-persisted-benchmark-checks.json` independently verifies final changed assignment values, 15,000 retained history rows per cloud project, and the synchronization experiment’s 1,000 persisted event IDs, partitions and contents. These reads are outside the measured save/transport windows.


Actual cloud numbers are server SQL durations. MCP wall time is separate control-plane latency, not Supabase application REST latency. Lab functions omit application Auth, foreign keys and pruning triggers equally in both modes; production runs an older PostgreSQL build. No production percentage, percentile SLA or repricing-throughput gain is established.

The local HTTP experiment sends and reads back the entire canonical record, validates exact JSON equality, and issues two client SQL statements per request (save RPC plus read). It includes parsing, serialization and loopback transfer, but is not the actual application route or cloud REST. Process before/after CPU/heap/RSS snapshots include embedded Postgres and the client; they are not memory peaks or cloud RAM measurements. At 5,000, the request is about 30.4 MB and observed process RSS after a sample reaches roughly 1.4 GiB. This remains a concrete storage/transfer bottleneck.

Synchronization comparison uses five alternating trials: a common read-only core metadata barrier plus one 100-event destination versus two parallel 50-event destinations. Both modes persist equivalent-sized synthetic payloads. Median MCP workflow time is 5.405 s versus 8.577 s; requests rise from two to three. This shows overhead in the tested control-plane workflow, not a quantified penalty for a deployed application data plane. It establishes no distributed performance improvement.

## Security, resources and operating cost

Private development schemas deny usage to `anon` and `authenticated`; their functions are service-only, use explicit schema qualification and empty search paths, and their tables have RLS. Fixed laboratory tenant/origin allowlists are not a general production multi-tenant authentication solution. A future deployment needs separately scoped server credentials and core-derived tenant authorization; no secret was placed in frontend code, reports or Git.

Core security policies/grants are unchanged. Current project identity, resource and advisor evidence is in `reports/r2-project-verification.json`. The existing core leaked-password-protection warning and intentional private credentials/OAuth no-policy INFO findings remain. Both development security advisors are clean. Their performance advisors report INFO findings for an unindexed composite replica foreign key, two deliberately minimal lab tables without primary keys (membership/audit fixtures), and an unused outbox index on the receiver. The replica current primary key already narrows an entity lookup to at most one row; no speculative extra application index was added. These lab-only findings and the core’s existing unused-index INFO findings remain recorded with remediation links.

All three show a 60-connection limit and 224 MB shared buffers. Core is about 31.4 MB; after retained workloads the two development databases are roughly 62.2 MB and 61.3 MB at the recorded snapshot. These are database/storage and connection observations, not CPU/RAM utilization series. No host peak memory, WAL volume, disk-IO series or production query percentile was available from the connector.

Both organizations were observed on Free plans. No plan change, new paid service or purchase occurred. Current incremental platform cost can remain $0 within free quotas. For planning only, the [published pricing](https://supabase.com/pricing) checked October 23 lists Pro from $25/month with one Micro covered and additional Micro compute from $10/month: three such projects in one paid organization are approximately $45/month base, or one plus two across two paid organizations approximately $60/month base. These estimates exclude other projects, overages, tax, backups, transport hosting and optional add-ons; they are not an account invoice. Free project pausing and lack of a production availability guarantee prevent treating spare projects as assured HA capacity.

## Migration, deployment and rollback

No application migration was applied to core; its migration count remains 24. Development changes were confined to `sellerpiece_r2_lab` and recorded lab migrations in the two explicitly authorized projects. Synthetic records are retained for independent inspection; no customer record or Auth user was deleted.

For a later separately authorized deployment: capture a recoverable current backup and function definition, verify schema/version alignment, apply the single function migration in staging, repeat tenant/CAS/rollback and representative load checks, then schedule the core function replacement with lock/latency monitoring. No cross-project routing or live workload migration is part of that SQL change. Existing `(tenant_id,id)` primary keys support the conflict paths; no speculative application index was added.

If validation fails, restore `supabase/rollback/automation_projection_batching.sql`; the rollback test verifies canonical/history preservation and a subsequent original-style save. Do not drop records or reset a project. Keep auxiliary laboratories isolated until a separately validated application transport and operational plan justify their use.

## Verification and remaining limits

Final isolated automated run: **331/331 checks in 48 files passed**, 79.77 s, zero failures/skips. This includes the existing 38 migration/RLS checks, six R2 application database checks, eight recovery checks and the separate persisted child-process restart check. Financial arithmetic/protections, listings, bulk submission, images/storage/recovery, repricer, PPC, inventory, reports, authentication protocol and tenant isolation remain covered by the unchanged existing suites. The R1 baseline was 315 checks and 54 browser tests.

Full browser run: **54/54 passed**, 297.20 s, zero unexpected/flaky/skipped tests. Existing screenshot tolerances and assertions remain unchanged. Desktop/mobile/accessibility and session flows pass; the invalid-financial-record console error belongs to its intentional error-boundary recovery test. No new real email delivery or Amazon acceptance test was performed.

Final TypeScript + production build and lint pass. The dependency audit reports **0 known vulnerabilities**. Existing bundle-size/worker build advisories remain. The built-asset smoke passes public demo/chart/cashflow, XLSX/PDF exports, repricer/PPC safety controls, read-only listing routes, anonymous protected-API denial and optional tracking disabled; page status 200, live-mode health and no browser errors. It ran through an isolated temporary server with a private fixture path and **no background worker**, without starting the production job processor.

Actual cloud recovery and independently read checkpoints pass, including the two post-review boundary checks. Core unauthorized-role reads return zero tenant/business rows and cannot execute the service-only save function. Development schemas deny direct client access. This verifies the laboratory contract, not a deployed cross-project application or a general multi-tenant replication implementation.

Machine-readable evidence: `reports/r2-verification.json` indexes exact commands/outcomes, source/report checksums, raw local verification artifact digests and the seven retained cloud/local evidence reports. Raw browser/unit reports and screenshots remain ignored local artifacts. Built-in review identified singleton-envelope and unbounded expired-lease cleanup issues; failing tests reproduced them before bounded fixes, passing regressions and cloud checks. No external CLI review or paid AI request was run.

The earlier image timeout remains an **intermittent observation with unconfirmed cause**, not a confirmed fix. The original tests subsequently passed unchanged (112 ms / 93 ms in the recorded focused run), and the new bounded concurrent image fixture check adds coverage. No timeout increase or image-validation bypass was made. Investigate again only if the failure recurs.

Remaining boundaries: no production cutover; no deployed cross-project dispatcher/auth integration or regional failover; no actual paused-project disaster test; no production REST latency, repricing throughput or financial uplift claim; canonical full-state/retained-history growth remains; checkpoints prove latest snapshots rather than complete event coverage. Original accounting, financial safety and marketplace write gates remain unchanged.

Verified implementation commits: `8c95729` (application save migration/rollback and database contract tests) and `e61d5ca03e073375d829599ee22a0186c72e9334` (recovery laboratory, benchmarks and regression coverage). The final evidence/documentation commit is identified by Git HEAD and reported in the handoff; a commit cannot embed its own hash.
