# SellerPiece R3.2.5 — final optimization and qualification

26 October 2026. This report completes the safe local implementation and available isolated lab SQL work based on `b05ba5f1db1b7013457b5ef3305be4a7a04f7868`. **Acceptance is partial:** managed Supabase Auth, PostgREST and complete cloud application qualification remain unverified. R3.3 has not started and is not cleared by these results. Core production is untouched; R3 defaults off and provider gates remain off.

## Implementation and bottlenecks

The original 5,000-listing workspace was about 21 MB. Current reviewed financial bodies and competitor observations accounted for about 89%; the Products view also calculated every listing before discarding normalized suggestions. Bootstrap now transfers shared controls, a lightweight whole-catalog product/assignment index, bounded recent decisions and the exact flat PPC model projection. Selected financial/observation bodies load on demand, at most 100 IDs and 4 MiB per response. The existing ten displayed rows preserve measured rendering behavior. Full-catalog search/sort still uses the lightweight index; the existing 10,000-record interactive ceiling remains. This is selective hydration, not unlimited server-side catalog pagination.

Pending detail reads coalesce only in flight under actor/tenant/account/configuration/generation/listing-version scope. Late or mismatched responses are discarded. Compact receipts invalidate detail bodies; authoritative decision generation and approval still load complete validated inputs. No financial engine or seven-strategy formula was changed. Historical pages remain bounded; no speculative cache or index was introduced.

Durable recovery stores validated intent server-side with stable actor/tenant/event identity and existing CAS. Browser storage contains identifiers/digest/time only. Scope-wide Web Locks coordinate tabs. Completed receipts and body purge are transactional; cancellation/expiry fence late writers. Unknown cancellation shares the writer's header lock. Errors require authoritative refresh before editing resumes. Emergency stop uses fresh server context independently of browser recovery/storage, including the loading screen. Ordinary pending work is capped at 50; stop is exempt. Rollback retains operation fences and refuses unresolved unexpired work.

Stable-key product UPDATE invalidation now batches authorization/locks and per-listing increments by statement. Inserts/deletes and other input guards retain their behavior. Moved-key capture preserves exact invalidation for overlapping key changes; scratch is private, transactional and emptied after successful statements. Rollback restores the row trigger without dropping versions/history.

## Measurement scope

Historical loading-only experiments and SQL analysis are retained in [the detailed phase report](SELLERPIECE_R3_2_5_PERFORMANCE.md). Final scale results use `benchmarks/r325/application.test.ts`: complete `createApp` middleware/live routes/authentication code, actual migrated PGlite SQL/RLS, built Chromium UI, two independent populated tenants in the same database and six retained historical rows per listing. Session extraction and Supabase SDK transport are controlled synthetic doubles. This is not managed Auth/PostgREST or cloud HTTP.

The controlled baseline uses original `b05ba5f` built assets/full-snapshot loading and original direct action transport against the current backend/schema. It isolates loading and recovery transport changes; it is not an exact old deployed server comparison. Each case records five HTTP/action samples after one discarded warmup and five fresh browser contexts. Final Products timings wait for the detail response and an enabled action. Baseline and optimized profiles run alone. Identity HTTP body bytes are observed transfer; offline compression estimates elsewhere are not observed compressed traffic. CDP heap/RSS are samples, not peaks; CPU includes the local process/embedded database. Protocol query/RPC counts are distinct from internal SQL calls. Five samples support medians/ranges, not credible production p95 or capacity claims.

Native PostgreSQL 17.11 separately measures SQL with real simultaneous connections, a 5,000-listing tenant and independent 100-listing tenant, the same retained histories, and synthetic roles. Fresh local clusters are stopped after tests. PGlite serialization must not be described as a production connection pool.

## Recovery, isolation and financial safety

Local tests cover before/after-commit network loss, reload replay, two tabs, stale/conflicting versions, account/session changes, cancelled/expired requests, foreign identifiers, protected inputs, emergency stop and approval-time revalidation. Native interruption kills the backend before commit and retains recoverable intent without a receipt; concurrent replay commits one receipt. Same event IDs remain independent across tenants, foreign receipts are denied, and a competing same-SKU CAS writer is rejected without changing the other tenant.

Recommendation and approval timing uses the existing engine with Manual approval configured through the API. Approval records can be created, but executions are rejected under provider-off gates; these timings never represent Amazon price writes. R1 financial parity, BigInt/minor-unit calculations and all seven strategies remain covered by the regression suite. No production credentials/financial data were copied into labs or browser bundles.

## Cloud work and limitations

Existing Dev A `cciccdynztlmujiudkcu` and Dev B `cmveqcqjfhwlpcgwqhks` were verified healthy, same authorized organization, PostgreSQL 17.11. Only dedicated `sellerpiece_r325_20261026` schemas and private companions were added; earlier experiments remain intact. Each lab qualified two synthetic 100-listing tenants, direct SQL role/RLS scoping, service-only grants, compact/details reads, exact receipts/body purge/replay, cancellation/expiry, batched versions and history pagination with retained observations. Public application tables and managed Auth users remain zero. Sources/results are portable in `benchmarks/r325/` and `reports/r325-cloud-sql.json`.

Managed Auth/PostgREST could not be qualified: CLI lab API-key lookup returned HTTP 403 because the account lacks endpoint privileges, and available connector operations did not provide usable admin credentials. No secrets were requested in chat or manufactured through SQL. SQL claim/session stubs are explicitly synthetic. Real managed session expiration, concurrent authenticated cloud users, complete cloud application latency and production capacity remain unknown.

## Rejected experiments and retained failures

A 50-row display and small-catalog prefetch did not improve measured interaction cost and were removed; original trial reports remain. A later read-while-recovering experiment exposed a stale settings draft that could overwrite a recovered safeguard. The experiment was removed entirely before final profiling; checking again unmounts the editing workspace while independent stop remains available. No claimed performance gain depends on that unsafe path.

Initial harness failures included browser evaluation referencing a Node import, missing explicit approval confirmation and Recommendations mode rejecting approval. The harness was corrected through real API contracts, without weakening application validation. A TypeScript check caught use of a Playwright matcher on Vitest expect; the benchmark now polls the enabled state. Earlier sandbox ENOMEM/EPERM and local seed/CAS errors remain recorded in checkpoint evidence. Historical image timeout cause remains unconfirmed; a passing rerun would not establish a permanent fix.

## Reproduce

- `npm test -- --maxWorkers=1 --reporter=json --outputFile=reports/r325-final-tests.json`
- `npx playwright test`
- `npm run lint`, `npm run build`, `npm audit --json`
- `npx tsx scripts/smoke-r31-built.ts reports/r325-built-smoke.json` (worker-free fixture app)
- `R325_PROFILE=baseline R325_RUN=baseline-final npx vitest run --config benchmarks/r325/application.config.ts` (set environment using the host shell; original built assets required at `.testdata/r325-baseline-dist`)
- `R325_RUN=optimized-final npx vitest run --config benchmarks/r325/application.config.ts`
- `npx tsx scripts/profile-r325-native-tenants.ts` (fresh native synthetic cluster only)

Never use the production `server/index.ts` entrypoint to reproduce these checks. Native/local scripts are synthetic qualification tools, not instructions to migrate Core. New migrations and rollback sources live under `supabase/`. No distributed routing, fourth project, durable R3.3 workers, live Amazon actions, PPC spend or paid application AI call was introduced.

## Final scale results

Medians, local controlled complete application; decimal MB and milliseconds. Products time begins after the first screen and includes initial detail readiness; it is not total time from navigation.

| Listings | Initial MB before → after | HTTP ms before → after | First screen ms before → after | Products ms before → after | Next page ms before → after |
|---:|---:|---:|---:|---:|---:|
|100|0.453 → 0.078|79 → 53|521 → 1049|80 → 63|38 → 89|
|500|2.139 → 0.264|238 → 56|1113 → 1041|200 → 66|45 → 98|
|1000|4.248 → 0.496|444 → 75|1857 → 1053|371 → 80|37 → 88|
|5000|21.164 → 2.372|2286 → 287|7844 → 1327|1577 → 307|37 → 242|

At 5,000 listings, listing edits measured 21.9 → 25.6 ms, recommendation generation 31.1 → 37.9 ms, approval recording with blocked execution 32.4 → 41.7 ms, and 50-row history pages 13.8 → 14.8 ms. Direct edits use three repository RPCs; durable prepare/resume uses five and two POSTs. Reliability adds cost rather than demonstrating repricing throughput gains.

The independent 100-listing tenant measured 71 → 2,347 ms solo versus concurrent with the original large tenant, and 49 → 477 ms after optimization. This embedded database serializes SQL, so these figures describe local contention only. Native PostgreSQL separate connections measured small-tenant SQL 80 → 80 ms original solo/concurrent and 23 → 21 ms bootstrap solo/concurrent; large-tenant SQL 2,588 → 156 ms solo and 2,507 → 163 ms concurrent. Function JSONB text sizes differ from full application wire payloads.

Matched native 1,000-row UPDATE medians: dormant 90.314 → 29.345 ms, activated 116.415 → 38.764 ms; restored originals 96.178 / 130.538 ms. Nested SQL/PLpgSQL calls fell 4,000 → 5 dormant and 5,000 → 6 active. Required version-write WAL remains roughly 1.20/1.67 MB. Dormant safeguards still cost more than bare pre-R3 (12.641 ms); single-row updates and inserts have no demonstrated gain.

### Resource samples

Same local process includes the HTTP server and embedded database; cumulative browser metrics end after the second page. Samples are not process peaks or isolated SQL CPU.

| 5,000-listing sample median | Before | After |
|---|---:|---:|
|HTTP process CPU ms|3077.00|282.00|
|HTTP sampled RSS MiB|1139.34|1073.85|
|Browser sampled JS heap MiB|49.36|9.86|
|Browser cumulative task seconds|4.89|0.92|
|Browser cumulative script seconds|4.41|0.68|
|Browser DOM nodes|1377.00|1636.00|

Raw samples and ranges: `reports/r325-application-baseline-final.json`, `reports/r325-application-optimized-final.json`, `reports/r325-native-tenants.json`. Earlier application runs and harness failures remain separate; they were not rewritten to appear current.

To reconstruct baseline assets on a fresh checkout, export commit `b05ba5f1db1b7013457b5ef3305be4a7a04f7868` into a separate temporary directory, install its locked dependencies, run its build, and copy that directory's `dist/` to `.testdata/r325-baseline-dist/` in this checkout. Keep current `dist/` from the final build for optimized runs. No server entrypoint is needed. The baseline artifact is an ignored build product, not the sole evidence: original sources remain in Git and raw samples remain in `reports/`.

The additional optimized-only 7,500-listing stress case passed with 45,000 retained rows plus the independent 100-listing tenant: 3.545 MB identity workspace transfer, median HTTP 478 ms, first screen 1316 ms and Products 616 ms. This exceeds the 5,000-listing 1–3 MB target and is not an unlimited-catalog claim. No matched original 7,500 case was run. Source/raw result: `reports/r325-application-stress7500.json`.

## Acceptance and review

Local implementation and the available lab SQL qualification are complete within the recorded scope. Overall R3.2.5 acceptance is **partial**, because managed Auth/PostgREST and complete development-cloud application behavior could not be demonstrated. A smaller catalog also retains a measured first-screen regression from recovery gating; subsequent pages trade larger initial hydration for bounded detail requests. Provider-off approval timing is not execution timing. No production savings or maximum seller count is claimed.

Read-only independent review found cancellation ordering, partial-recovery refresh, cross-tab coordination, stop visibility, moved-key invalidation and the rejected stale-form experiment; required findings were resolved or the experiment removed. Final follow-up found no further required findings in the pending qualification sources and confirmed recovery again unmounts the editing workspace. Review did not rerun tests or benchmarks.

R3.3 durable workers remain outside scope and **not ready for production rollout**: complete managed Auth/PostgREST/cloud qualification, controlled canary/rollback and backup readiness, production authorization, provider-specific validation and operational capacity evidence are still required. Existing normalized interfaces and recovery fences provide a development foundation without enabling workers.

## Final verification and commits

434 automated tests in 65 files passed (118.69 s); all 64 browser checks passed (354.84 s), zero failures/skips/flaky results. TypeScript, lint and production build passed; existing large-chunk advisories remain. Audit found zero known vulnerabilities. Worker-free built smoke passed six routes with zero browser errors. Assertions/timeouts/screenshot tolerances were preserved. Accepted final application comparison runs passed in 214.33 s baseline / 87.04 s optimized; optimized-only 7,500 stress passed in 67.18 s.

Full evidence: `reports/r325-final-tests.json`, `reports/r325-final-browser.json`, `reports/r325-final-audit.json`, `reports/r325-final-build.txt`, `reports/r325-built-smoke.json`, and `reports/r325-verification.json`.

Implementation/qualification commits:

- `8bed92f1399ee4d29e4cdd4efea3ca9e752948ed` — selective loading and lazy details.
- `3f395f74afe2f6be1451396a70384a235c7f3a6a` — durable recovery and independent stop.
- `11370e987d826fa313eb1ce05f8e9201cc624e5e` — emergency stop on stalled-recovery loading screen.
- `442751becdc717cb25ce7fe930b13a3a9cf5a112` — measured invalidation batching and isolated cloud SQL qualification.
- `3621ef293b24cd859e4f8fb377f39ce94ae64607` — retained-history complete application profiles and native tenant concurrency.

The following evidence/documentation commit contains this report. Locate it with `git log -1 --format=%H -- SELLERPIECE_R3_2_5_OPTIMIZATION.md`; its own hash is deliberately not embedded into its hashed contents.
