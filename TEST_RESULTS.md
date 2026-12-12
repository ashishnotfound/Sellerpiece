# Test results — integrated source, 20 November 2026

## Final premium UI increment, 12 December 2026

Application source `6adb45794440aace15806f20add99f5a793457d9` on `codex/premium-ui-overhaul`.

- Complete Vitest passed 625 of 625 across 94 files in 187.37 seconds. Complete Playwright passed 111 of 111 in 9.1m on the final source.
- TypeScript, ESLint, Vite and the serverless bundle passed. The visual matrix captured 188 core route views, 70 extra operational preset views and 20 account or public entry views with zero document overflow.
- The 1,000-row workbook and 10- through 500-listing image workloads passed locally. Paired baseline measurements preserve seven scoped Overview startup requests and zero full-workspace reads. [Acceptance, screenshots and timings](docs/PREMIUM_UI_OVERHAUL_PROGRESS.md#final-premium-ui-increment)

## Premium UI overhaul continuation, 12 December 2026

Final application source `fb08d055ade4c880f81728996ca1f8a91472d6c8` on `codex/premium-ui-overhaul`.

- Vitest passed 625 of 625 unit and integration tests across 94 files in 159.13 seconds.
- All 110 Playwright cases passed on the final source across two runs. The first 28 cases completed before the listing photo file, and the fresh resumed run passed the remaining 82. The separate visual matrix passed with 188 authenticated and 20 entry captures.
- TypeScript, ESLint, Vite production build and the serverless bundle passed. The existing Vite large-chunk advisory remains.
- Overview startup used seven scoped reads, 20,757 JSON response bytes and zero full-workspace reads in all five paired fixture runs. Rendering time was comparable to `6131e31`. The progress report records limitations, screenshots and exact evidence. [Overhaul verification and performance](docs/PREMIUM_UI_OVERHAUL_PROGRESS.md#qualification-on-fb08d05)

## Unified Hybrid UI, 11 December 2026

Application source `16d3b20c32b318460516a1ec8ca9e3becf98a129` on `codex/unified-hybrid-ui`.

- Complete Playwright passed **101/101** in **7.8 minutes**. This includes startup and appearance reset, saved workspace preferences, scoped date sorting and downloads, linked chart selection, fee and expense summaries, existing authorization, reports, editing, approvals and recovery workflows.
- Complete standalone serial Vitest passed **620/620 in 93 files** in **172.74 seconds** on the final application commit.
- TypeScript, ESLint, production Vite build and serverless bundle passed. Vite retains the existing large-chunk warning.
- The synthetic Overview retained **seven scoped requests, 20,296 JSON response bytes and zero full-workspace reads** on the established fixture. The visual matrix recorded zero document overflow on 188 authenticated and 20 entry page samples. Four additional preset menu scans passed their scoped axe checks. [Visual and performance evidence](docs/UNIFIED_HYBRID_UI_PROGRESS.md#verification-and-performance)

## Hybrid design system — 10 December 2026

Source `70ce37fb17c54d9e552286cb1a41409e6f3abe3e` on `codex/hybrid-design-system`.

- Complete Playwright suite passed **100/100** in **8.3 minutes** on the final rerun. This includes the Hybrid preference and investigation checks, dot-matrix and drag-zoom checks, and existing authorization and approval workflows.
- Complete standalone serial Vitest passed **618/618 in 93 files** in **176.77 seconds**. Two unchanged database tests hit their limits in earlier runs alongside browser activity and passed in isolation and in the final suite.
- TypeScript, ESLint, Vite production and serverless builds passed. The local synthetic preview retained seven scoped startup requests and zero full-workspace startup reads. [Hybrid visual and performance verification](docs/HYBRID_DESIGN_SYSTEM_PROGRESS.md#visual-and-performance-qualification)

## Business Command Center — 10 December 2026

- Complete serial Vitest run passed **617 tests in 93 files** in 203.79 seconds. The scoped HTTP tests cover authorized ranking, unknown stock classification, and a `413` at 10,001 records.
- The full UI integration Playwright file passed **14 tests** in 53 seconds. The test for manual reveal now uses keyboard activation after a pointer-based test raced with automatic scroll reveal. The loading, failure, empty and incomplete assertions are unchanged.
- TypeScript, ESLint, Vite and the serverless build passed. Vite reported its existing large-chunk advisory.
- Isolated Chromium screenshots and accessibility checks covered the Command Center, its editor and its responsive states. Overview startup remained at seven scoped requests and zero full-workspace reads. [Visual evidence and limitations](docs/INTERACTION_STUDIO_PROGRESS.md#business-command-center-reconstruction)

## Engineering remediation qualification — 7 December 2026

Qualified implementation `70eee4412996127c5261e1839604a1b7930965b1` on `codex/engineering-remediation`.

- `npm test -- --maxWorkers=1 --reporter=dot` completed on the frozen implementation with **608/608 passing across 91 files** in 176.01 seconds.
- `npm run test:e2e` completed with **81/81 passing** in 7.0 minutes. The invalid-finance recovery test deliberately logged its rejected synthetic record.
- The targeted database, legacy compatibility and frontend HTTP run passed **73/73 in five files**. The first hydration failure was traced to the test transport putting PostgREST projection syntax into raw SQL. The transport now translates the alias and checks that raw import payloads stay outside workspace responses. The added API tests first failed on missing routes, then verified role/auth enforcement, cursor scope and projected data, reviewed-zero profit, daily metrics and product-page SQL filters. The original assertions, timeouts and screenshots remained in place.
- `npm run lint` and `npm run build` passed. The build ran `tsc --noEmit`, Vite and the serverless build, with the existing large-chunk advisory.
- Local PostgreSQL 17.12 concurrency check returned exactly one true reconciliation and one false, with terminal status `failed` and one audit entry. Tests used the dedicated synthetic cluster. Managed migrations and service activation remain approval-gated.
- Updated local HTTP, embedded SQL and finance computation timings are in [engineering-scale.json](reports/engineering-scale.json). The full and production-only dependency audits each report six moderate, zero high and zero critical. [Release readiness](docs/RELEASE_READINESS.md)

## Local PostgreSQL recovery toolchain — 20 November 2026

Official EDB PostgreSQL 17.12 Windows binaries were unpacked outside Git, signature valid, with a local SCRAM cluster bound to `127.0.0.1:55439`. `scripts/local-pg17-recovery.ps1 -Action Verify -Root 'E:\Sellerpiece-recovery-local'` returned `17.12|127.0.0.1|55439`. `scripts/test-local-pg17-recovery.ps1 -Root 'E:\Sellerpiece-recovery-local'` passed an encrypted native `pg_dump`/`pg_restore` round trip of synthetic data: **2 rows, minor-unit sum 500**, encrypted archive SHA-256 `DF85397CFBA8AF8C3F7284B3D7CF152BCAB54026BA5625EF70C4E5639A1B3B76`. A separate `-VerifyOnly -RunDirectory 'E:\Sellerpiece-recovery-local\smoke-dde08164276f'` run passed with the same row count, sum and archive hash. The retained archive and DPAPI-sealed synthetic key are outside Git; plaintext temporary files were absent afterward. Initial GnuPG path handling failed and was repaired before the passing runs. This verifies local tools only: **no Dev B backup or restore occurred**, no pending migration was run on Dev B data, and no managed Auth/Storage recovery was proven. Application unit/typecheck/lint/build suites were not rerun because application source did not change.

## Authorized seven-day India canary preparation — 20 November 2026

Regression-first failures: the eight-day `/sync` request returned **202** before the route cap; the India date helper was absent and order requests used UTC midnight; the selected order window used `lastUpdatedAfter/Before` instead of creation-date filters. After the local fixes, `npx vitest run tests/amazon-private-http.test.ts tests/amazon-read-page.test.ts tests/amazon.test.ts tests/database.test.ts tests/fin01.test.ts --maxWorkers=1` passed **93/93 across five files**. Full `npm test -- --maxWorkers=1` passed **584/584 across 86 files** in 168.48 seconds. A last end-of-day millisecond refinement was then covered by focused Amazon tests **36/36**; the full suite was not repeated after that tiny change. `npx tsc --noEmit`, `npm run lint`, `npm run build` passed; build retained the large-chunk warning. `npx playwright test tests/e2e/r40a-amazon-wizard.spec.ts` passed **4/4** (20.2 s), synthetic only. Dev B read-only check found zero connected Amazon accounts/read runs and neither pending migration; no actual SP-API call, managed restore/migration or deployment was run.

On `codex/founder-mvp-integration` (R4 `be5ce1d` plus FIN/November `011a4ff`), local PGlite/FIN focused tests passed **57/57** after two observed red→green integration fixes: R4 stock/inbound missing flags and R4 importer unreviewed-zero COGS. Full unit passed **581/581 across 86 files** in 175.18 s. TypeScript typecheck, lint and production build passed; build retained a large-chunk warning. The full existing browser suite passed **79/79 in 6.9 minutes**. A newly added Settings logout browser test failed before the fix (remained on `/app#Settings`) and passed **1/1** after clearing session storage and routing to `/login`. Typecheck/lint/build passed after that source edit. No managed integrated SQL, real owner browser, Amazon account or deployment was exercised. Historical branch totals below describe their own source versions.

# Historical test results — 29 October and earlier snapshots

## R4.0A FBM/Easy Ship inventory correction — 29 October 2026

Full automated regression: **546 tests /80 files pass**, zero failures/pending,158.66seconds. Full browser regression: **73 pass**,7.4minutes, zero failures/flaky/skipped. TypeScript/build/lint pass and dependency audit0. Source-specific import, binding, reports and real embedded PostgreSQL persistence tests cover FBM/FBA separation, explicit zero, missing/ambiguous merchant quantity, partial FBA inbound, preserved saved quantities/timestamps, connected-seller/marketplace rejection, manual-save missing flags and rollback retention. Final browser and hosted delivery selections are recorded separately in `reports/r40a-inventory-verification.json`. The initial534/72 R4.0A results below remain historical. Expected financial negative-input error-boundary messages are retained; no global console-clean or throughput claim.

Managed Dev B synthetic SQL passes independent populated tenants, source/saved-quantity preservation, explicit manual zero and service-only grants; all qualification users/data roll back. Only additive routine migration `20261029132137_r40a_saved_inventory_availability.sql` was applied. Core and earlier experiments remain untouched. Review's two Required findings were fixed and rechecked. Raw red/green attempts are retained in `reports/r40a-inventory/`. Credentials remain absent: no live owner inventory/SP-API qualification is claimed. FBA is not complete inventory coverage, DEFAULT does not prove Easy Ship enrollment, and no combined warehouse total is inferred. See [the correction report](SELLERPIECE_R4_0A_INVENTORY.md). All original release/security/performance blockers remain; R4.0B has not started.

Correction runtime d508728 is READY in the existing staging project. Exact asset/API/admission checks pass on actual and stable hosts; fresh signed-out Chromium passes signup/reload and protected-route denial. No authenticated owner inventory acceptance is implied. Delivery uses explicit non-production target staging/Preview; the following evidence-only commit does not change runtime.

## R4.0A owner access and private Amazon reads — 29 October 2026

Current automated regression: **534 tests / 79 files passed**, zero failures/pending, 159.98 seconds. Full browser regression: **72 passed**, 5.9 minutes, zero failed/flaky/skipped. TypeScript/lint/frontend+serverless build pass; dependency audit0. Installed-SDK protocol checks cover durable encrypted signup/resend verifiers persisted before mail dispatch, fresh-browser exchange, flow-specific/legacy verifier lookup, atomic replay, code/identity mismatch, recovery rejection and persistence failure without email dispatch. Browser qualification and delivery selections are recorded in `reports/r40a-verification.json`; historical R3.4 results below remain their original snapshot. The browser log retains expected negative-input error-boundary messages and Windows file-watcher EBUSY warnings while evidence files were copied; no global console-clean claim.

Managed Dev B PostgreSQL17.11 applied additive read-import and confirmation-capsule migrations. Independent populated SQL tenants, pagination/lease/retry fences, atomic failed pages, manual protection/COGS preservation, cancellation/drained rollback, capsule expiry/replay and service-only grants pass. Capsule checks also execute as `service_role`; all synthetic qualification data rolls back. No Core or prior experiment changes. The owner attested original inbox delivery, but its link required manual login: corrected real new-account onboarding, actual owner persistence/expiry and independent populated hosted tenants remain pending. No authorized live Amazon request/import has succeeded; credentials are absent.

Hosted runtime9bfd265 is READY in the existing staging project; actual URL and stable alias pass entry/asset/backend/configuration, unauthorized API denial and missing confirmation-capsule checks. Fresh signed-out Chromium passes signup/reload and onboarding/connect/app denial with zero uncaught page errors; native in-app browser unavailable, Playwright fallback. This is bounded public-entry qualification, not hosted owner acceptance. Delivery and machine receipts record the exact runtime SHA separately from the evidence-only successor.

Failed runs remain evidence: a full automated run concurrent with browser tests hit the unchanged 5-second retained-history timeout (523 pass/1 fail). Its isolated unchanged rerun passed in3.72s; contention is an inference, not a proven cause or permanent fix. A later new test submitted a null SDK flow ID (533 pass/1 fail); the harness now explicitly exercises the generated namespaced slot, followed by the complete534-pass run. No existing assertions, timeouts or screenshot tolerances were weakened. Historical image-timeout cause remains unconfirmed. The repeated5000-product first-screen regression, leaked-password protection warning and hosted operational/load gaps remain unresolved. See [R4.0A report](SELLERPIECE_R4_0A.md) and [owner guide](docs/R40A_OWNER_AND_AMAZON_GUIDE.md). Acceptance is pending; do not begin R4.0B.
# Test results — updated 20 November 2026

## 20 November 2026 Founder MVP Sprint 1 owner-access checks

Local branch `codex/fin01`, pre-handoff HEAD `2e5c13cd173801db95e2dc585beec5e5d71b86f5`; no source change. `npx vitest run tests/staging.test.ts tests/staging-http.test.ts tests/sessions.test.ts tests/auth-emails.test.ts --maxWorkers=1` passed **10/10 across 4 files** in 36.90 seconds. `npx playwright test tests/e2e/staging.spec.ts tests/e2e/auth-emails.spec.ts` passed **5/5** in 1.1 minutes on isolated fixture servers. `npx tsc --noEmit` passed. No full unit, lint or build rerun because this increment is documentation and read-only hosted verification. Earlier FIN-01 530/530 and 67/67 results below remain historical local source evidence.

Vercel alias metadata resolved to READY non-production Preview deployment `dpl_7oVXsg3VqszUNh3Hvd4Yeds1mpEL`, source SHA `921ed4634ca8fd2ec596a3d6936cdae28d3339f4` on divergent R4 branch. Anonymous hosted GET checks: `/api/health` **200/live**, `/api/account/session` **401**, `/api/live/workspace` **401**, `/api/fixture/workspace` **404**. `/api/config` identified Dev B; its publishable key was omitted from reports. No owner credential/session was used. The deployed R4 release recorded **559 automated and 79 browser tests passing** in its own historical release evidence; those tests were not rerun here.

Dev B read-only metadata: project ACTIVE_HEALTHY, PostgreSQL 17.11.0.003; private staging admission enabled with **2** addresses; **2** admitted Auth accounts were confirmed, onboarded, default-workspace members and signed in within 30 days. This is account readiness, not proof of the founder's present browser workflow. FIN-01 columns/revision table absent; current `store_product_configuration` is security invoker, anon/authenticated EXECUTE denied and service_role allowed. Ledger ends at R4 wizard `20261030124146`. Core was INACTIVE and not queried for migrations. No managed database, Vercel configuration/deployment, marketplace account or production data was changed. Owner login/reload/logout and fresh signup/email acceptance remain pending.

## 20 November 2026 FIN-01 remediation

Local branch `codex/fin01`, source baseline `57a6353706ba39ed9840c37a5debb71d6d737c31`. No remote database, deployment or marketplace mutation. The nested copy and `.repair-backup/` were not edited.

- TDD red: the first FIN-01 suite failed 5/5 on missing completeness, reviewed zero, historic cost, pack/refund and order-estimate behavior.
- Focused financial, report, history and period tests passed **32/32** after the first repair. Expanded FIN-01 suite passed **7/7**, including CSV/XLSX/PDF and dashboard-row/chart warnings.
- Final `npm test -- --maxWorkers=1` passed **530/530 across 78 files** in 148.78 seconds. Prior baseline: **522/522 across 77 files**. An earlier post-repair run passed 529/529 before the SQL provenance regression was added. The final added SQL regression and FIN-01 suite also passed **50/50 across 2 files** via `npx vitest run tests/database.test.ts tests/fin01.test.ts --maxWorkers=1`; this includes application migrations under PGlite.
- `npx tsc --noEmit`, `npm run lint` and `npm run build` passed on the final source; build emitted its existing large-chunk warning. Focused FIN-01 7/7 passed after the P&L edit and before the final order-estimate date guard; the final full suite covers that guard.
- `npm run test:e2e`: **67/67 passed in 6.4 minutes** on isolated fixture servers. The invalid-financial-record case logged its expected recoverable error. The historical intermittent image-timeout cause remains unconfirmed. No managed Supabase or real SP-API path was exercised. The new migration has local PGlite coverage but remains unapplied and unqualified in managed Storage/Auth/Core.

Production readiness remains **NOT READY**. SEC-01 and SEC-02 managed acceptance, current production backup/restore, owner first use and read-only Amazon reconciliation remain open.

## 19 November 2026 continuation

Local only; no live Supabase, Amazon, Docker, deployment or production mutation. New changes cover an unapplied listing-media Storage migration, non-JSON client errors, ROAS display, overnight UTC repricer windows, PDF header verification and order-page pacing. The nested project copy remains untouched and Git metadata is absent.

- Storage migration regression: failed before migration because the bucket was absent; a later signing-operation test also failed before the operation gate. Isolated PGlite database suite **42/42 passed** after both repairs. The test reapplies the migration and checks private limits, tenant separation, readiness, suspension, session removal and denied direct upload, listing and signing. Managed Storage remains untested.
- Non-JSON HTTP tests: **2/2 failed before repair**, then focused client/automation transport **4/4 passed**; later structured JSON error compatibility test passed.
- ROAS test: failed before repair (`formatRoas is not a function`); focused advertising/PPC tests **10/10 passed**.
- Overnight UTC schedule test: failed before repair; focused repricer/automation tests **40/40 passed**.
- PDF multi-page header test: focused report-file tests **3/3 passed**; confirms repeated table headers in the generated PDF.
- Fixed order-page pause test: failed before removal; focused Amazon/schema tests **19/19 passed** with rate-header and `Retry-After` coverage.
- Velocity scoping test: failed before repair because cross-market orders were counted; then focused repricer tests **33/33 passed**. Strategy and baseline use marketplace/currency-scoped seller-date velocity.
- `npx tsc --noEmit`: passed after the final sync edit.
- `npm run lint`: passed after the final velocity edit.
- `npm test -- --maxWorkers=1`: **522 passed across 77 files** in 139.60 seconds after the final velocity edit; an earlier continuation run passed 521/521.
- `npm run build`: passed after the final sync edit, with large-chunk warnings.
- `npm run test:e2e`: **67 passed in 6.5 minutes** before the final sync edit. The intentional invalid-financial-record case logged its expected recoverable error. Historical intermittent image-timeout cause remains unconfirmed.

Remaining verification: managed Supabase Storage/RLS with separate tenant JWTs, Amazon mock sync interruption/checkpoints, live read-only SP-API qualification, Docker runtime, and production backup/canary. Production readiness **NOT READY**.

## 19 November 2026 local repair increment

Scope: root copy only, no Git metadata, no cloud/production operations. The interval bulk worker switched to the existing database eligibility RPC; tests cover the authorization gate and revoked actors. The nested project copy remains untouched and is excluded from root lint. No Amazon writes or deployments occurred.

- `npx vitest run tests/bulk-worker-auth.test.ts --maxWorkers=1`: failed before implementation (`eligibleBulkWorkerJobs is not a function`), then passed.
- `npx vitest run tests/bulk-worker-auth.test.ts tests/database.test.ts --maxWorkers=1`: 42 tests passed after correcting a test fixture that initially violated the existing one-row minimum.
- `npx vitest run tests/bulk-api.test.ts tests/dispatch.test.ts tests/bulk-worker-auth.test.ts tests/database.test.ts --maxWorkers=1`: 50 tests passed.
- `npx tsc --noEmit`: passed.
- `npm run lint`: initial run failed with 685 parser errors because the nested copy created multiple TypeScript roots; passed after excluding that copy and `.repair-backup/`.
- `npm run build`: passed, with existing large-chunk warnings.
- `npm test -- --maxWorkers=1`: 511 tests passed across 75 files in 167.64 seconds.

Limits: no live Supabase authorization test, Docker build, browser suite, or Amazon integration run. The full audit request is not complete; production readiness remains **NOT READY**.

## R3.4 protected first contact — 28 October 2026

Retained qualification: **509 automated tests / 74 files passed**, zero failures/pending; **67 browser tests passed**, zero unexpected/flaky/skipped. TypeScript/lint/frontend+serverless build pass; audit0. Existing financial/PPC/listing/Auth assertions, timeouts and screenshot tolerances remain. Historical intermittent image timeout has no confirmed permanent cause. Raw failed and successful R3.4 reports are retained; `reports/r34-verification.json` records authoritative selections and hashes.

Managed Auth/REST6groups and complete managed application5groups passed; actual protected Vercel application5groups passed login/onboarding, independent populated tenants, forged workspace denial, COGS/effective-date/stock edit, cash replay/currency checks, report/draft persistence, guarded execution, browser navigation/reload and logout. Actual expiry test: expired bearer401 beyond documented30s skew, hosted cookie recovery200, Secure/HttpOnly, default3600s lifetime explicitly restored and verified. These synthetic accounts do not prove owner signup or email delivery; Gate4 remains pending.

Native PostgreSQL17.11 restored the actual repeatable-read Dev B application snapshot:81tables/145rows, exact row multisets,93FKchecks/0violations, injected missing Auth reference detected/removed, eight concurrent fallback calls deduplicated, invalid-user rollback and R3.4 rollback retain data. Minimal Auth reference metadata reconstructed; Auth secrets/sessions, Storage, infrastructure and activated-R3 sequence recovery remain outside this check. Backup digest revalidated in finalization without rerunning cloud mutations.

Local retained-history100/500/1000/5000/7500 first screen before→after:367→369 /435→428 /637→454 /664→747 /967→926ms. Reverse100/5000:401→392 /816→855ms. The repeated5000regression remains; payloads unchanged. Hosted100product median HTTP479ms/firstscreen1.33s after login, five samples/one discarded warmup, temporary rows removed. No broad hosted load/throughput or peak-memory claim.

Finalization repeats full-repository typecheck/lint, staged/history/exact-value secret scans and read-only protected deployment/SHA/API checks; it validates retained full-suite evidence rather than claiming those suites reran. R3/R33/workers/Amazon/paidAI gates off; leaked-password protection warning and operational gaps retained. Owner acceptance is recorded separately using [the first-tester guide](docs/FIRST_TESTER_GUIDE.md). See [R3.4 readiness](SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md).

## R3.3.5 resident workers and operations — 28 October 2026

Fresh baseline **468 tests / 67 files**; final **501 tests / 72 files passed**, zero failures/pending (154.11 seconds). Final browser **66 passed** (362.45 seconds), zero unexpected/flaky/skipped; worker-free six-route built smoke passes with zero browser errors. Current TypeScript/lint/build pass; audit **0 vulnerabilities**. Existing assertions, image timeouts and screenshot tolerances remain unchanged; historical image-timeout cause remains unconfirmed. Evidence: `reports/r335-verification.json`; [methods and limits](SELLERPIECE_R3_3_5_OPERATIONS.md).

Native PostgreSQL 17.11 passes restricted persistent login, reconnect/database restart, idle future retry, cooperative shutdown, independent claim/renewal/stop/cancel races, stale fences, checkpoint preservation, capacity and additive/full rollback. Timed fault-to-new-job completion: **990 ms** connection termination / **7,774 ms** disposable restart, including submission/polling/computation. Clusters stopped. Managed Dev B **14 groups pass** actual Auth/PostgREST/SQL with local worker-free app/built browser; worker Management API transport uses restricted SQL role, not a dedicated hosted psql login. Namespace exposure and temporary SET grant restored exactly; earlier experiments preserved.

Five-size retained-history native profiles: 100-product medians **2.68–3.37 s spawn / 0.70–1.07 s persistent**, five samples each. Full 7,500 plus four 100 sellers completes with four-global/one-tenant sampled maxima; all small sellers finish first. Two-minute idle:16polls/77ms parent CPU; sampled memory is not peak or long-soak proof. Spawn stays default. Matched app payloads unchanged **78,106 / 2,372,286 bytes**. Initial 5,000 first screen **702.3→827.6 ms**; reverse-order follow-up **731.6→781.0 ms**. These measured regressions remain unresolved; raw runs and small interaction regressions are retained.

Independent source-review approval amount/currency finding and self-review storage-failure pending-state bug were reproduced and fixed with focused browser assertions. Conservative global generation remains; explicit exact-listing regeneration may stale another proposal. Provider/Amazon writes remain disabled. No Core application/configuration access, Dev A change, new project, production deployment/activation, PPC spend or paid application AI. Mandatory pre-beta signup/provisioning/email confirmation and hosted/production operational qualification remain blockers.

Verified qualification source commit: 78363af14c816eeb8247e73127f73e8b0c680c96. The following documentation commit records the manifest; the manifest excludes itself and this documentation commit.

## R3.3 durable recommendation processing — 27 October 2026

Final browser **65 passed** (360.09 seconds), zero unexpected/flaky/skipped. TypeScript/lint/build pass; audit **0 vulnerabilities**; worker-free six-route built smoke passes with zero browser errors. Evidence source commit: 69ec42a72eb186c0e930fab914956e381a8b9df3. The following documentation commit records the manifest.

Final evidence: `reports/r33-verification.json`; methods/limits: [R3.3 report](SELLERPIECE_R3_3_DURABLE_PROCESSING.md). Baseline **434 tests / 65 files**; final **468 / 67 passed**, zero failures/skips (134.58 seconds). Focused SQL/runtime/HTTP **42 passed**. Existing financial/PPC/listing/Auth/image assertions, timeouts and screenshot tolerances remain intact; historical intermittent image-timeout cause remains unconfirmed.

Native PostgreSQL 17.11 passes all-three-migration concurrent claims, stale fences, heartbeat race, backend termination before/after commit, stop/cancel races, four-global/one-per-tenant bounds with five eligible tenants, dedicated-login runtime and overprivileged-login denial. Retained key/status/results and drained rollback preserve normalized history/receipts; clusters stopped. Managed Dev B **11 groups passed**, real Auth/PostgREST plus local complete app/built browser, two populated tenants per run and prior experiments retained. Manifest records final browser/static/build/audit/smoke.

Matched local first screen: 100 **339.63→366.77 ms**, 5,000 **717.10→724.27 ms**; identity bytes unchanged. Five worker profiles process 100 selected products at each 100/500/1,000/5,000/7,500 catalog size. Separate full fairness sweep and corrected lease sampling retained. No production throughput/peak-memory claim. Independent final read-only review has no actionable findings. Initial adapter/timezone, SET-role and restoration-probe failures remain recorded. Core/production/provider gates untouched, all flags default off; pre-beta signup/provisioning and other production limits remain.

## R3.2.6 current qualification — 27 October 2026

The CLI 403 blocker is resolved after authorized lab-account login. Actual managed Auth/PostgREST/application recovery passed in a new Dev B schema, with two independently populated synthetic tenants. Temporary API exposure was restored (REST 406/PGRST106); old experiments remain. Core application data/configuration, Dev A, production deployment/activation and provider gates were untouched. R3 remains default-off. No Amazon writes, PPC spend, paid application AI or R3.3 workers.

Automation code now loads while reconciliation runs; the editing workspace remains unmounted until the existing recovery/authority gates clear. Matched local five-sample comparisons at 100/500/1,000/5,000/7,500 listings retain histories and another populated tenant. First screen: 100 listings **1,086 → 378 ms**, 5,000 **1,270 → 700 ms**; 5,000 transfer remains **2.372 MB**. Incremental Products latency rose while total first-screen-plus-Products readiness improved. No backend speedup, production capacity or hosted-runtime claim follows.

Final checks: **434 tests / 65 files**, **64 browser tests** (zero unexpected/flaky/skipped), TypeScript/lint/build, zero-vulnerability audit, six-route worker-free smoke and native PostgreSQL 17.11 recovery/CTE/activation checks pass. Local native cluster stopped. One separate managed workflow passed nine groups: real login/refresh/logout, RLS/tenant isolation, durable replay/CAS/cancellation/expiry, stale approval protection, lost-response recovery, two tabs and emergency stop. No existing assertions/timeouts/screenshot tolerances were weakened; historical image-timeout cause remains unconfirmed.

**Release acceptance remains partial**: public signup/provisioning helper/email confirmation, elapsed JWT expiry, hosted app runtime and production readiness remain unqualified. Initial managed provisioning failed on auth.users permissions; fixtures explicitly seed application records without widening Auth grants. Preserve failed/interrupted trials. R3.3 may be separately scoped for development from this evidence; no activation or workers are authorized by this result.

Start with [R3.2.6 qualification](SELLERPIECE_R3_2_6_CLOUD_QUALIFICATION.md) and reports/r326-verification.json. Source commits: 8382cc8eb7af23d321e87f268b0be4f076a58dc2 and 5cbd8d3a5563a76d8b3a30e48f94e00af83ef8cd. The following evidence commit records final checks. Unrelated .agents/ and skills-lock.json remain preserved and untracked. Earlier checkpoint statements below describe their historical dates, not current access status.

## R3.2.5 final local qualification — 26 October 2026

Safe implementation and available isolated lab SQL work are complete. **Acceptance remains partial**: managed Auth, PostgREST and complete development-cloud application qualification are blocked by API-key endpoint access denial (403). No Core production changes, activation, provider writes, PPC spend, paid application AI calls or R3.3 workers. Default-off remains. Start with [the final optimization report](SELLERPIECE_R3_2_5_OPTIMIZATION.md) and `reports/r325-verification.json`; checkpoint entries below are historical.

Final unrestricted checks: **434 automated tests / 65 files**, **64 browser tests** (zero failures/skips/flaky), TypeScript/lint/build, zero-vulnerability audit and worker-free six-page built smoke pass. Automated duration 118.69 s; browser duration 354.84 s. Existing assertions, timeouts and screenshot tolerances remain. Native PostgreSQL 17.11 recovery/CTE/activation and independent populated-tenant concurrency checks pass; local clusters stopped.

Five-sample complete local application comparisons with synthetic authentication/SDK transport, actual SQL/RLS, retained histories and a shared second populated tenant cover 100/500/1,000/5,000 listings. At 5,000, initial identity transfer 21.16 → 2.37 MB, HTTP median 2,286 → 287 ms, first screen 7,844 → 1,327 ms. At 100, first screen regresses 521 → 1,049 ms; later pages and durable writes add round trips. Optimized-only 7,500 stress passes (3.55 MB, HTTP 478 ms). These are not managed Auth/PostgREST/cloud or production capacity figures. Full samples/resource measurements and rejected experiments are retained.

Both existing labs passed dedicated-schema synthetic SQL qualification, preserving old experiments with zero public application tables/Auth users. Read-only review found no further required findings after unsafe read-during-recovery was removed. Production rollout and R3.3 readiness are not established. Source qualification commit: `3621ef293b24cd859e4f8fb377f39ce94ae64607`; the following documentation/evidence commit records final results and hashes. Unrelated `.agents/` and `skills-lock.json` remain preserved and untracked.

## R3.2.5 SQL and isolated cloud checkpoint — 26 October 2026

Nine input-invalidation regressions pass, including moved-key chains, both modifying-CTE orders, populated tenant isolation, authenticated-role/session-expiry checks and rollback. Six recovery browser checks pass (37.9 s), including a stalled request with an independently available emergency stop. Native PostgreSQL 17.11 confirms cancellation ordering, interrupted commit, exact CTE counters and dormant-writer/activation lock serialization; cluster stopped (`reports/r325-final-native.json`). Matched original/batched/restored SQL profiles are retained separately. Both development labs passed dedicated-schema SQL qualification (`reports/r325-cloud-sql.json`); synthetic claims/session stubs do not establish managed Auth or PostgREST, which remain blocked by lab API-key access denial (403). Final full suites/build/lint and scale qualification remain pending.

## R3.2.5 recovery checkpoint — 26 October 2026

424 automated checks in 63 files passed in 105.15 s (`reports/r325-recovery-tests.json`), with the unchanged R2 process recovery test passing in this unrestricted run. TypeScript passed. Five focused browser recovery checks passed in 31.9 s, including independent emergency stop with unreadable local metadata; the earlier combined loading/R3.1/recovery run passed eight checks. Native PostgreSQL cancellation ordering, concurrent replay and transaction connection loss passed with cluster stopped (`reports/r325-recovery-native.json`). The SQL optimization placeholder was empty in that native run. Full final browser/lint/build and SQL/cloud/scale qualification remain outstanding. This is an implementation checkpoint, not R3.2.5 acceptance; historical results below are preserved.


## R3.2.5 loading checkpoint — 26 October 2026

R3.2.5 remains **in progress**. Fresh pre-edit baseline: 403 automated tests / 59 files passed. Loading checkpoint: 409 passed and one sandbox process-startup failure (Windows account lookup ENOMEM); the unchanged failed recovery test passed separately outside the sandbox. Lint hit a backup-directory EPERM inside the sandbox and passed outside it; TypeScript passes. Five focused normalized/date-race/financial browser checks pass. Full final regression, persistent recovery, trigger/query and cloud/scale qualification remain outstanding. See [the checkpoint report](SELLERPIECE_R3_2_5_PERFORMANCE.md) and `reports/r325-loading-checkpoint.json`. Original assertions/timeouts/tolerances remain.

## R3.1/R3.2 local application integration — 24 October 2026

- Fresh baseline: **366 automated tests / 52 files passed** before edits. Final regression: **403 / 59 files passed**, zero failures/skips (100.72 s). Seven actionable strategy comparisons preserve R1 outputs; SQL-backed tests cover scoped safety evidence, financial revision continuity, changed-input approval rejection, authoritative PPC spend caps, tenant isolation, replay/CAS and rollback.
- Final browser run: **57 passed**, zero unexpected/flaky/skipped (322.15 s). Includes real normalized UI/repository persistence, compact saves without catalog reload, lost-response replay, stale conflicts, both save/date-range response orderings, cursor histories, listing inspection and scoped accessibility. Existing legacy repricer/PPC, financial, listing/image/bulk, Auth, reports, responsive and screenshot assertions pass unchanged. The expected invalid-financial-record error boundary is still exercised.
- The first full browser run was **54 pass / 1 fail**: the prior revision-1 expectation conflicted with corrected monotonic review history. The assertion now checks the incremented current revision and preserved prior model. New race regressions were observed failing before fixes; independent review findings and harness corrections are recorded in `reports/r31-review-regressions.json`.
- TypeScript, lint and production build pass; existing bundle-size advisory remains. Built assets + worker-free `createApp` fixture smoke covered six pages with zero browser errors. Dependency audit: **0 known vulnerabilities** after compatible body-parser/fast-uri security patches.
- Final native/benchmark evidence, source hashes and acceptance limits are recorded in `reports/r31-verification.json`. Previous successful checkpoints and initial failed native/benchmark trials remain separately retained. Initial large-catalog hydration remains approximately 21 MB; small edit receipts do not establish full-application/cloud capacity.
- Default-off and provider gates remain. No Core migration, production activation/deployment, remote mutation, Amazon call/write, PPC spend or paid provider call. Controlled identity/PGlite and loopback PostgreSQL tests do not qualify managed Auth/PostgREST, exact production versions, inactive-trigger overhead or cloud performance. R3.3 remains unimplemented. See [integration report](SELLERPIECE_R3_1_R3_2.md).
- Image regression tests passed without timeout/tolerance changes. The historical intermittent timeout still has an unconfirmed cause; no permanent fix is claimed.

## Historical R2.5 and dormant R3 storage/edit increment — 23 October 2026

R2.5's exact function migration is qualified within isolated staging/local compatibility scope; production deployment is blocked pending separate authorization, current verified backup and exact-version preflight. Core remains on its original 24 migrations. **R3 is incomplete and remains disabled**: normalized initial loading, recommendation/approval/PPC integration, UI cursor/patch behavior, durable repricer jobs and complete application/cloud performance qualification are unfinished. These are remaining engineering work, not external blockers.

- Full automated suite: **366 passed in 52 files**. Latest focused database/repository/HTTP validation: **34 passed** after final envelope/grant assertions. No existing assertions, screenshots or timeouts were weakened.
- **54 browser tests passed**, zero unexpected/flaky/skipped, including image/bulk workflows, R1 financial provenance, repricer/PPC, reports, Auth screens, desktop/mobile and accessibility. Existing recoverable invalid-financial-record error is expected.
- TypeScript, production build, lint and built-app smoke passed. Smoke used fresh built assets and an isolated helper without background workers; zero browser errors. Full dependency audit: **0 known vulnerabilities**. Existing bundle-size advisories remain.
- Native PostgreSQL observed real lock waits and tested current-state rollback, backup restore, financial identity rejection and a terminated uncommitted connection. Every public-table snapshot remained unchanged after termination; a fresh-process retry persisted one effect/receipt. This is connection/transaction failure recovery, not host power-loss durability or a completed worker-checkpoint test. Its loopback server was stopped.
- Actual Dev B isolated R3 SQL checked persisted assignment/version/receipt, immutable histories/receipts, stale/conflicting retries and populated two-tenant RLS. Managed Auth/session parity remains unverified for R3; core was not migrated.
- Image tests passed unchanged; earlier intermittent timeout still has **no confirmed cause**. No timeout increase or permanent image fix is claimed. No new real SMTP, Amazon or paid AI test was performed.
- Controlled local repository HTTP benchmarks cover 100/500/1,000/5,000 listings and clean/retained histories. They do not measure complete application requests or recommendation throughput. Comparable cloud SQL timing varies by workload; all results and non-controlled initial observations are retained.

Reports: SELLERPIECE_R2_5_DEPLOYMENT_READINESS.md, SELLERPIECE_REPRICER_R3.md and reports/r3-verification.json. The final verified increment commit is supplied in the handoff/Git history; this does not declare R3 complete.


## SellerPiece R2.5 qualification — 23 October 2026

- **332 automated checks / 49 files pass**, 78.41 s, including full 24-migration compatibility, a pre-migration physical backup restored into a separate instance, every-public-table snapshots and populated R1 models/protections/products/orders/observations/approvals/price/execution histories. TypeScript, production build and lint pass.
- Actual development PostgreSQL v2 qualification: one of two competing CAS saves commits, stale writer rejects; malformed writes roll back atomically, two populated seller tenants remain isolated, client privileged calls reject, 5,000 assignments persist. Function rollback leaves all 32 tables identical; old-save recovery and R2 reapplication/save succeed. Final revision 6 / six audits inspected; other 29 tables and non-assignment canonical fields unchanged.
- Cloud pre-migration synthetic backup: 32 tables / 20 rows restored exactly against independent inventory; deliberately missing table rejects. This is an isolated laboratory backup, not a production backup. Three directly relevant migrations are schema-remapped in cloud; full 24-migration compatibility is local. Managed Auth and exact production PostgreSQL-build parity are not claimed.
- No application source, core function, production record or marketplace gate changed. Prior 54-browser pass remains the R2 baseline; final browser/regression acceptance will run after R3 changes. Earlier intermittent image timeout remains unconfirmed; no timeout change.
- See [R2.5 deployment readiness](SELLERPIECE_R2_5_DEPLOYMENT_READINESS.md), reports/r25-cloud-qualification.json and reports/r25-backup-restore.json. Isolated qualification passes; production rollout remains blocked on separate authorization, current verified production backup and version/policy preflight.

## SellerPiece R2 verification — 23 October 2026

- Final isolated automated suite: **331 checks / 48 files passed**, 79.77 s, zero failures/skips. Includes 38 existing migration/RLS checks, six R2 database contract checks, eight recovery checks and persisted recovery across three child processes. Existing financial, listing/bulk, image/storage, repricer/PPC, inventory, reporting and authentication assertions remain intact.
- Full browser suite: **54 passed**, 297.20 s, zero unexpected/flaky/skipped tests. Desktop/mobile/accessibility/session and all previous listing/image/repricer/PPC flows pass. Original snapshots/tolerances unchanged; the deliberate invalid-financial-record error-boundary test still recovers as expected.
- TypeScript, production build and lint pass; dependency audit **0 known vulnerabilities**. Existing bundle-size/worker advisories remain. Built live-mode assets pass the existing smoke script (public demo, exports, safety controls, protected API denial, optional tracking disabled), zero browser errors. An isolated temporary server excluded background workers and used a private fixture; no production jobs were processed.
- Actual development Supabase recovery: **eight groups plus two post-review boundary checks pass**, with persisted outbox states, inbox contents, immutable versions and 13 entity checkpoints independently inspected. Includes injected receiver unavailability, partial delivery/lost acknowledgement, fenced retries, duplicate/conflicting events, stale revisions, atomic batch rollback, exhausted-event reconciliation and concurrent claims. Faults were injected by withholding calls/expiring synthetic leases; no real project was paused. Local child-process tests verify persisted restart recovery between committed database operations, not unclean database-storage crash durability.
- All three intended project identities/resources/advisors were verified. Core remains authoritative and unchanged (6 Auth users, 6 tenants, 8 Storage objects, 24 migrations, automation revision 2). Actual unauthorized-role core reads expose zero business rows; development labs deny client roles. The isolated fixed-tenant lab is not a production multi-tenant replication service. Existing core advisor warnings and lab-only performance INFO findings are recorded, not silently waived.
- Original 60 cloud samples preserve the earlier **43–51%** 5,000-listing unchanged-save SQL reduction. The controlled 60-case repeat reproduced **39–43%** on comparable input; realistic retained synthetic histories measured **53–58%**. Measurements cover 100/500/1,000/5,000 listings, changed/unchanged saves and persisted history checks. These are development SQL timings, not production REST latency or repricing throughput.
- The 72-request local HTTP experiment records full JSON save/readback latency, two client SQL calls/request and sampled CPU/heap/RSS. Full retained state remains about 30.4 MB at 5,000; roughly 1.4 GiB sampled embedded-process RSS is not peak/cloud memory or evidence of memory improvement. Five synchronization comparisons show 5.405 s single-destination versus 8.577 s two-destination median MCP workflow time, not production transport performance. No distributed performance benefit was established; auxiliary databases remain private development capacity.
- Original image tests passed unchanged (82/80 ms in final full run), concurrent six-image coverage passed (138 ms). Earlier timeout remains **intermittent, cause unconfirmed**. No timeout was raised and no image fix is claimed; investigate only if it recurs.
- No production cutover, destructive migration, Amazon publishing/price changes or paid AI calls. No new real email or live marketplace acceptance claimed. Full-state growth, deployed distributed transport/failover and actual infrastructure outage acceptance remain limitations, not passed tests.
- Details, diagrams, migration/rollback and all evidence: [R2 architecture](SELLERPIECE_R2_DISTRIBUTED_ARCHITECTURE.md), `reports/r2-verification.json`. Implementation commits: `8c95729`, `e61d5ca03e073375d829599ee22a0186c72e9334`; final documentation commit supplied by Git HEAD/handoff.

## Repricer R1 verification — 22 October 2026

- Starting audit baseline: **270 checks / 53 browser tests** at `982396b`. Final isolated `npm test -- --maxWorkers=1`: **315 checks in 45 files passed**, 62.34 s. Includes all prior modules, exact tier/rounding/tax arithmetic, current COGS dates, listing/account binding, seven strategies, unknown eligibility, recovery evidence, approval mutation/CAS and live-write refusal. SQL tests preserve new/legacy/history JSON and existing tenant isolation through actual migrations in isolated PGlite.
- TypeScript, production build and lint passed. Existing large bundle/worker warnings remain. One earlier run overlapped unit/build/browser work and hit the unchanged 5 s bulk API timeout; the isolated final run passed without changing timeouts or weakening assertions.
- Final `npx playwright test --reporter=list,json,html`: **54 passed**, 349.50 s, zero skipped/flaky/unexpected results. All 53 prior browser checks remain; one new R1 flow verifies the review UI. Existing screenshots/tolerances are unchanged. The invalid-financial-record error-boundary console error is intentional and its recovery test passes. These Auth checks use the existing controlled browser protocol/fixtures; no new real email delivery test was performed.
- An external editor removed proposal explanations during that browser run. At the user's instruction the committed implementation was restored; **all three affected repricer/PPC browser checks passed again**, 30.6 s. No other application source changed after the passing build/unit checks.
- Reviewed legacy inputs start Unknown; missing dates remain blank until explicit review. Browser coverage verifies decimal currency/percentage conversion to saved minor units/basis points, two fee bands, reload/history, decision provenance, 320px/desktop containment and accessibility.
- Synthetic benchmark completed at **10 / 100 / 500 / 1,000 / 5,000 SKUs**, 26 cases. At 5,000: recommendation executor **12,098.63 ms**, loopback fixture HTTP/file persistence **21,132.08 ms**, process RSS afterward **351.2 MiB**. These are local synthetic measurements, not peak memory, Supabase latency or Amazon capacity. Rich financial snapshots increase retained-state size; orchestration/storage scaling remains R2.
- No SQL migration, cloud data change, real Amazon request, paid AI call, marketplace write or autonomous worker activation. Live Automatic and price application remain disabled. Real SKU-offer/fee/tax acceptance and production performance remain unverified.
- Details and evidence: `SELLERPIECE_REPRICER_R1.md`, `reports/repricer-r1-verification.json`, `reports/repricer-r1-performance.json`. Existing audit artifacts remain historical evidence.

## Phase 3C verification — 22 October 2026

- Baseline before changes: **249 checks / 40 files passed**, 47.38 s.
- Final `npm test -- --maxWorkers=1`: **256 checks / 42 files passed**, 67.47 s. Includes 38 SQL/migration checks and new schema-reference/conditional/group, family relationship/inheritance and 4 MiB recovery-byte integrity checks. A prior concurrent build/browser/unit run hit the unchanged 5 s bulk API timeout; the isolated full rerun passed without increasing timeouts or weakening assertions.
- Build, TypeScript, lint, built live-mode production smoke and both full/production-only dependency audits passed; **0 known vulnerabilities**. Existing worker/ExcelJS bundle warnings remain. Smoke observed health/live mode, no browser errors, public demo and anonymous API denial.
- Actual existing Supabase project `owrztiubkhgfnsyiczzi`: **10 controlled cloud flow groups passed**, including the built bulk editor's 50-product Mass Submit, interruption after 20 actual accepts, refresh/local restore/resume/replay and exactly 50 independently inspected drafts/checkpoints/image sequences. Latest editor interval: **13,055 ms**, four unique PNG/JPEG files totaling 3,995,390 bytes, with existing owned-media deduplication. Separate authenticated API-driven 50-draft recovery: 13,838 ms. Synthetic definitions/products/test identities only; no email delivery or Amazon category acceptance claim.
- Cloud checks also verify single edits/immutable revisions, duplicate rejection, partial category rejection/correction, private Storage exact-byte round trips, anonymous/foreign access denial, forged workspace rejection, direct authenticated PostgREST RLS/no-change checks and actual Auth refresh triggered by an expired sealed-cookie timestamp. Controlled test users/data are retained; no customer data was deleted, no migration or policy changed.
- Security advisors: no new finding; existing leaked-password protection warning and two intentional private-schema/no-policy INFO findings remain. Amazon publication, price/PPC writes and paid AI calls: **0**. No deployment.
- Final `npx playwright test`: **53 passed, 7.2 minutes**. Retains all 47 previous tests; adds two category workflows and four textured-image workloads. Financial, repricer, PPC, reports, local persistence, authentication protocol, snapshots, desktop/mobile and accessibility checks pass. The unchanged raw-attribute regression now passes with its editor visible when no definition exists. New schema tests select the exact SKU row rather than racing debounced search against an existing 25-row result. Existing snapshot tolerances and test assertions were not weakened. The intentional invalid-financial-record error-boundary console error remains expected and its test passes.

Final local-file photo workload observations (not remote cloud throughput):

| Products | Unique images | Image bytes | Import | Grid edit | Submission | Sampled renderer JS heap |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 10 | 5,995,006 | 665 ms | 100 ms | 3,431 ms | 68,908,624 bytes |
| 50 | 50 | 34,866,938 | 2,823 ms | 232 ms | 19,462 ms | 102,147,528 bytes |
| 100 | 50 | 34,866,938 | 2,113 ms | 148 ms | 19,916 ms | 110,365,572 bytes |
| 500 | 50 | 34,866,938 | 2,750 ms | 177 ms | 32,812 ms | 100,551,500 bytes |

Each image request adds 120 ms of fixed latency; no bandwidth cap is simulated. The 50-product case aborts one image request and recovers through refresh/local restore in 18,526 ms. Sequential image decoding observations: 172 / 927 / 967 / 802 ms. Every saved image association is verified across paged API results. PNG/JPEG textures vary dimensions/encoding/content; 100/500 products reuse 50 files. These are not 500 distinct production photos. Browser origin quota/usage and full fixture dimensions/bytes are in `reports/listing-phase3c-performance.json`.

Heap is sampled Chromium renderer JavaScript only, not native/GPU/browser-process/server peaks. Earlier automated-buffer recovery imports sampled roughly 0.9 GB; a same-mode repeat after decoder changes did not demonstrate lower aggregate heap. The final local-file path avoids automation's Base64 transfer overhead. Do not attribute cross-mode differences to the decoder alone or treat these observations as memory guarantees. JSON/base64 recovery still has whole-file costs. Baseline/control reports preserve the measurements.

Reproduce: `npm test -- --maxWorkers=1`, `npx playwright test`, `npm run build`, `npm run lint`, `npm audit --fetch-retries=0 --fetch-timeout=20000`, `npx tsx scripts/production-smoke.ts`. Cloud harness: `npx tsx scripts/accept-listing-cloud.ts --run` (creates retained isolated accounts/data) or `--run --reuse` (reuses only verified test identities from its previous report). Credentials remain in ignored server configuration/process memory. `SELLERPIECE_PHOTO_BUFFER_INPUT=1` selects the separate automation-buffer measurement mode; default photo tests use actual local files. See [Phase 3C](SELLERPIECE_PHASE3C.md) for exact scope, retained-data behavior and remaining external acceptance.

## Phase 3B final verification — 22 October 2026

- `npm test -- --maxWorkers=1`: **249 checks in 40 files passed**, 72.70s. Includes all 38 SQL checks, durable intake/image APIs, restart/replay, partial rejection, image budgets/decoding/checksums, inheritance and stateless AI accounting.
- `npx playwright test`: **47 passed**, 3.4m. Previous 37 retained; ten new tests cover manual/image/local recovery, 10/50/100/500 submissions, interrupted-request recovery, private single images, AI partial approval, IndexedDB upgrade, navigation flush and storage failure/export. Controlled manual preparation observed zero listing-data mutation requests before Mass Submit.
- Build, lint and `npx tsx scripts/production-smoke.ts`: passed. Built live-mode health OK; no browser errors; read-only public demo; anonymous listing media, Mass Submit and draft-assistance access denied. Existing ExcelJS/worker size warnings remain.
- `npm audit --omit=dev --fetch-retries=0 --fetch-timeout=20000`: **0 vulnerabilities**. An earlier audit timed out; the bounded retry succeeded.
- Both Phase 3B migrations applied (24 total), cloud RLS/grants verified. Private Storage round-trip/anonymous denial/own-probe removal passed. Signed-in seller cloud submission is not claimed. No new advisor security warnings; existing leaked-password protection warning remains.
- Phase 3B live inference calls/spend: **0**. Positive AI UI responses are explicitly mocked; actual fixture denial, partial approval and discarded accounting-result semantics are tested. Marketplace writes: **0**. No public deployment.

Final measured Review Mass Submit to first durable completion:

| Products | Elapsed | Accepted | Unique images |
| --- | --- | --- | --- |
| 10 | 1,094 ms | 10 | 5 |
| 50 | 4,145 ms | 50 | 5 |
| 100 | 2,963 ms | 100 | 5 |
| 500 | 15,951 ms | 500 | 5 |

The 50-product case includes a deliberately failed request and reload/resume. Each batch reuses five compressible 1000×1000 PNGs (65,687 bytes), not hundreds of unique full-resolution photos. Every saved product's image association is checked across pages; replay preserves draft counts. Renderer metrics after replay are not peak process memory or cloud throughput. See [performance](reports/listing-phase3b-performance.json), [storage](reports/listing-phase3b-storage.json), [verification](reports/listing-phase3b-verification.json) and [Phase 3B guide](SELLERPIECE_PHASE3B.md).

Test infrastructure now uses isolated synthetic listing files, version-aware IndexedDB inspection, consistent fixture-date automation clocks on server/browser, and a polling resize assertion with the same overflow threshold. Production freshness rules, financial formulas and screenshot tolerances are unchanged. The financial error-boundary test deliberately emits its expected console error and passes.

Implementation commits: `62de5eb`, `5b74e82`. Earlier results below are historical.

## Phase 3A final verification

- `npm test -- --maxWorkers=1`: **236 checks / 37 files passed**, 51.41s. Includes SQL tenant isolation/atomic budget/idempotency/cache, provider validation/errors, API persistence/exports/approved bulk draft application.
- `npx playwright test`: **37 passed**, 2.7m. Previous 35 preserved; two Research persistence/review/builder reuse and mocked AI/vision tests added. Research 390px accessibility and document-overflow checks passed; screenshots inspected.
- `npm run build`, `npm run lint`, `npx tsx scripts/production-smoke.ts`: passed. Built smoke returned health live, no browser errors, read-only Research demo and denied anonymous research/admin AI APIs. Existing ExcelJS/worker size warnings remain.
- Four authorized real Groq diagnostics: final text and image passed; two earlier image failures retained. Reported 4,579 input / 118 output tokens; estimated **$0.004137**, actual billing unknown. No further inference. NVIDIA discovery passed; inference blocked pending reliable pricing. See [live report](reports/ai-phase3a-live-smoke.json).
- Cloud permission checks denied browser private AI access/privileged RPCs. Advisors: no new security warnings; existing leaked-password protection disabled, intentional private credential/OAuth no-policy notices and informational unused indexes remain. Live keyword-content generation and public deployment were not tested.

See [Phase 3A guide](SELLERPIECE_PHASE3A.md). Earlier results below are historical.

## Current SellerLayer email implementation

- **148 automated checks in 22 files**, including 25 isolated PostgreSQL migration/RLS checks, all passed. Authentication protocol checks cover unverified login denial, one-time confirmation, onboarding destination, expired/invalid/reused links, resend normalization/cooldown and sealed PKCE/recovery behavior.
- **25 browser tests passed**, retaining all 21 baseline tests and unchanged screenshot tolerances. New tests cover signup/inbox/resend, invalid/used-link UX, explicit confirmation before consumption, server-selected onboarding and all five email layouts at 320px/600px with accessibility/contrast checks. The latest mobile confirmation capture was visually inspected.
- Build, lint and production smoke passed. Built API/assets returned HTTP 200; genuine Excel/PDF demo downloads, repricer/PPC screens and no browser errors were verified. An initial browser run was disrupted by concurrent frontend edits/HMR; the complete clean rerun passed without changing checks or snapshots.
- Live read-only configuration/database checks confirm open signup, mandatory email confirmation, double email-change confirmation, exact localhost callbacks, 60-second send cooldown, 3,600-second OTP expiry, default two-emails/hour quota, approved-access defaults, verified-email RLS guard and **14 applied migrations**.
- Security advisors show no warning/error findings. The existing two private deny-by-default no-policy notices remain informational. No business calculation or automation module changed.
- **Controlled Gmail delivery is verified by the recipient.** On 15 October, signup verification was received and the recipient completed verification/onboarding. Independent API checks passed verified workspace access, persistence, refresh and logout revocation. Recovery was requested successfully; an old-password probe still passed and the recipient clarified that Update password had not been submitted. Recovery completion/new-password login/security notification remain pending. See reports/auth-email-live-flow.json.
- The earlier 18 cloud flow groups below are historical evidence from the prior backend task, not a new real-mail test. That cleanup-based cloud script was not rerun under the current no-user-deletion instruction. Current tenant/isolation and recovery checks use the isolated database and protocol simulator.

## Previous backend reset verification (historical)

Retired privileged credentials are additionally probed as both API keys and bearer tokens with fresh publishable access. All return HTTP 401 after revocation of the previously-used legacy signing key. Fresh-key cloud flows still pass. This catches the legacy bearer-token path that API-key deactivation alone did not remove.

Baseline before changes: **132 automated checks / 17 browser tests**, all passed. Final automated suite: **141 checks in 21 files**. Browser suite: **21 passed**, retaining prior scenarios and screenshot tolerances. Build and lint passed; production dependency audit found **0 known vulnerabilities**.

Actual Supabase verification passes **18 flow groups**: two independent reserved Auth identities; OTP verification without email delivery; pending/approved/suspended access; empty ownership/onboarding; atomic/idempotent records and effective costs; persisted repricer profiles/enrollment/bounds/protection/PPC/report settings; direct REST RLS attacks; refresh/logout/recovery/password changes; built desktop/mobile login, reload, persisted profile and logout. Generated users/workspaces are removed. Evidence: `reports/cloud-saas-verification.json`.

Manual orders preserve sales/COGS estimates and actual replacements separately. Server aggregation verifies sales 10,000 minor units, costs 4,000 and net profit 6,000 without double-counting. Database tests also check actual replacements posted outside the selected window. Local PKCE protocol tests prove browser binding and separate account/recovery privileges; they are not mail-delivery tests.

Backups: **15 payloads**, **30 original tables / 52 rows**, **two original users**, **one 1,642,933-byte private report**. SHA-256/row digests and both isolated restores passed; post-reset payload hashes remain unchanged. Current cloud has **40 application tables / 13 migrations**, no original Storage policies/buckets/users and no remaining test identities. Security advisors have no warning/error findings. Private deny-by-default credential tables have informational no-policy notices; unused indexes on the fresh database are retained.

Built-app smoke passed: HTTP 200, healthy live API, CSP, real Excel/PDF downloads and no browser errors. Public desktop/mobile/signup captures were inspected. Accessibility and viewport containment passed. The intentionally injected-invalid-money test logs its expected handled React error and remains a passing recovery check.

Email delivery is unverified by user agreement. Public hosting, SMTP, operator legal/support details, real Amazon consent/reconciliation/execution, durable workers and concurrency certification remain unverified. The existing large lazy export-library chunk warning is retained; it is not a build failure. Historical entries below describe earlier stages, not current backend state.

## Executed checks

| Check                            | Result                           | Evidence / scope                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                       | **132 passed**, 19 files         | Prior 125 checks plus explicit enrollment, three-SKU assignment including a shared ASIN, approval revalidation, atomic profile/bounds updates, currency guards, precise conflict reasons, API persistence and tenant-scoped enrollment projection persistence                                                                  |
| `npm run build`                  | **Passed**                       | TypeScript check and production Vite build. Main JS ~307KB; charts, cashflow and automation pages lazy-loaded; fonts self-hosted. Excel ~929KB and PDF libraries load only when requested; large export-chunk warning remains visible                                                                                          |
| `npm run lint`                   | **Passed**                       | ESLint / TypeScript rules, no errors                                                                                                                                                                                                                                                                                           |
| `npm audit --json`               | **0 known vulnerabilities**      | Checked installed/locked dependency graph; not a blanket supply-chain certification                                                                                                                                                                                                                                            |
| `npm run test:e2e`               | **17 passed**                    | Windows Chromium; isolated fixture servers/files; full regression run without snapshot updates. Added simple profile creation, three-SKU assignment without enrollment, searchable paused enrollment, pricing preview, reload, pause/removal, rejected boundaries and protection preservation; all previous scenarios retained |
| Automated accessibility          | **Passed for implemented pages** | Axe WCAG2A/AA/2.1AA tags on existing pages and new populated automation workflows; not a manual screen-reader certification                                                                                                                                                                                                    |
| Responsive layout                | **Passed**                       | 320, 768, 1024, 1440 × 900; no document overflow; table scrolling is contained                                                                                                                                                                                                                                                 |
| Local screenshot regression      | **Passed**                       | Reviewed intentional chart grouping layout change, updated Chart baseline without tolerance changes; final full run passed without updates                                                                                                                                                                                     |
| Built-app browser smoke          | **Passed**                       | Port 3001 served built assets, Chart/Cashflow, all three automation pages and real Excel/PDF downloads; HTTP 200, API healthy, CSP present and no browser errors                                                                                                                                                               |
| Public-reference tile comparison | **Compared, not accepted**       | Same-size 1668 × 342 crops; 132,555 different pixels, **23.2367%** difference at threshold 0.1, anti-alias pixels excluded                                                                                                                                                                                                     |

## Browser workflows verified

1. Tile expansion; SKU search; product details; filter clearing; chart metric and previous-period comparison; P&L/Trends; marketplace switches currency.
2. Custom dates and an empty order state.
3. Expense creation, persistence across reload, CSV download and removal.
4. Purchase order draft → ordered → stock receipt.
5. Order pagination/detail, campaign daily detail and custom report download.
6. Responsive capture and dashboard contrast/semantics checks.
7. Injected invalid financial data produces a recoverable review screen and can navigate to Settings. Its deliberately triggered React error is expected test evidence, not a normal-page console failure.
8. All implemented pages render, capture screenshots and pass automated accessibility checks without unexpected page errors.
9. Local Tiles/Chart screenshot regression.
10. Cash entry create/edit/reload/remove; pending settlement and forecast; record a differing receipt; Review status and immutable receipt label; CSV download; daily grouping; axe and 320px overflow check.
11. Daily/weekly/monthly/yearly profit chart selection, with separate unit tests proving conserved totals and Monday week boundaries.
12. Save/reload/load report configuration; download and reopen Excel; generate/inspect PDF; remove saved report. PDF rendered via PDFium and visually reviewed; P&L preserves all rows and includes product filter context. XLSX literal-text cells and Context sheet tested.
13. Repricer observation refresh, rule creation, bulk assignment, manual approval, protected SKU persistence and emergency stop; populated axe check and screenshot.
14. Paused PPC campaign/ad-group/target creation, profit-aware rule and guarded dry run; populated axe check and screenshot. A subsequent focused two-test run also passed monthly chart grouping, accessible data table and 320px populated layout checks.
15. Three automation page screenshot regressions and 320px overflow checks; final full run passed without baseline updates.

16. Seller-friendly Repricer: fixed profile bounds and collapsed advanced defaults; exactly three SKU assignments remain unenrolled; search/select paused enrollment; per-product override and financial preview; reload persistence; UI/API rejection of reversed limits; explicit resume/dry run/pause; confirmed removal retains protection/configuration/history. Profile selector checked at 320, 768, 1024 and 1440 pixels; pricing dialog at 320 and 1440 with axe checks. Only the intentional Repricer baseline was regenerated; final full run passed without updates.

## Database checks

The actual SQL migration runs in embedded PostgreSQL (PGlite), using test auth roles and a minimal auth schema. Checks include tenant read isolation, cross-tenant insert/update rejection, membership self-escalation rejection, viewer write rejection, anonymous denial, 20 separate sellers, financial-event uniqueness, private credential and RPC restrictions, OAuth expiry/replay, atomic purchase receipts, and atomic cost/history/audit rollback.

This does **not** verify Supabase Auth, PostgREST, cookie refresh against a real instance, advisor output, RLS under every production JWT claim, backups or concurrent seller load. Docker/psql are unavailable and the full local Supabase stack was not launched.

All five migrations execute in the PostgreSQL harness. Added checks cover cash/settlement/saved-report tenant isolation, denied direct client cash writes, atomic receipt/audit replay, rejection of receipt mutation and changed replay, and protection of removed cash tombstones. Automation checks additionally cover tenant reads, denied client approval writes, stale revisions and forged writer actors in the transactional state/audit RPC.

## Visual evidence

`artifacts/screenshots` contains desktop module images, four responsive dashboard captures and a wide reference-aligned dashboard. `artifacts/reference-comparison` contains the published crop, local crop, diff image and JSON report. The local baselines live in `tests/e2e/visual.spec.ts-snapshots`.

Material differences include independent fixture currency/values/dates, accessible color contrast, unsupported forecast tile, custom shell and unverified private layouts. Chart/P&L screenshots were inspected but corresponding full-reference pixel comparisons are not complete. No pixel-perfect claim is made.

## Not executed / remaining acceptance

- Live Amazon consent, token rotation/revocation, API imports, advertising reports or financial settlement reconciliation.
- India GST/TCS/TDS/COD/Easy Ship actual settlement tests or all Amazon fee categories.
- Full Supabase auth lifecycle, actual staging/production migrations, deployment, CI hosted run, Docker build, backup/restore drill or operational load test.
- Missing modules listed in FEATURE_PARITY_MATRIX.md.

The project is a tested local beta, not an accepted full replica or production launch.

## Dedicated Repricer refinement verification

The starting `b414f34` baseline was rerun before changes: 102 checks / 15 browser tests. The revised full suites pass 125 checks / 16 browser tests; no test was removed or screenshot tolerance weakened. The intentional Repricer layout baseline was reviewed and updated, while dashboard/PPC baselines remain stable. Empty-state visual tests fix the browser date so rolling 30-day analytics do not cause unrelated future-day diffs. The existing injected-invalid-money test deliberately logs its handled React error.

New checks cover profile duplication/edit/deletion, unassignment, inherited formulas and fixed overrides (including unsolvable inherited formulas), profit/margin/ROI at candidate fees, non-recoverable inclusive GST, separate SKU strategies, progressive profit tests, sales hold tolerance, liquidation pace/goal/date, stale/missing/protected/stopped/scheduled states, landed threshold shipping, median/initial envelopes, ownership coverage, transactional projection pruning and preserved audit history. Browser coverage includes missing-date validation, a detailed cost/competitor/history dialog, filtered product selection and 320px containment. The built-app smoke passed with HTTP 200, healthy fixture API, CSP and no browser errors.

Synthetic production-asset catalog measurements (one local Chromium run; ten orders per SKU): 100 products / 4,200 financial events rendered in 1,026ms and searched in 55ms; 500 / 21,000 rendered in 911ms and searched in 80ms; 1,000 / 42,000 rendered in 1,427ms and searched in 141ms. No browser errors occurred and no data was persisted. These are bounded interactive measurements, not a concurrency/throughput guarantee. An earlier generator that duplicated the complete fixture history exhausted the Node benchmark process's memory; this failure is not counted as an application pass. Full-history aggregate payload scaling remains open. Evidence is `artifacts/repricer-reference/catalog-performance.json` and the reproducible script.

Both public September articles and the demo were inspected at 1440 × 900. The demo exposed loading/maintenance confirmation, not an actual Repricer. No Sellerboard same-screen Repricer pixel comparison or actual authorized Amazon pricing request passed. REPRICER_REFERENCE_AUDIT.md distinguishes documented behavior, approximation and remaining acceptance.

## Initial Gmail SMTP attempt — 15 October 2026 (historical)

Verified saved Gmail SMTP settings and exact remote content/subject matches for all five SellerLayer templates. Password-change notification is enabled. The single user-authorized signup attempt returned HTTP 400; restricted log inspection identified Gmail SMTP **535 / Username and Password not accepted**, without printing raw logs, tokens or passwords. No recipient Auth account was created. No delivery, received link, post-verification login or recovery via received mail can be claimed. A fresh Google App Password is pending private entry. Fixed the status inspector to read the correct supported notification flag, mailer_notifications_password_changed_enabled. Existing test counts above remain prior implementation evidence; targeted authentication protocol/template checks were rerun for this deployment.

## Live Gmail signup and recovery progress — 15 October 2026

The replacement Gmail App Password resolved the SMTP 535 rejection. The second authorized signup request returned 202; pre-verification login returned 403 without a session. The recipient confirmed receiving the branded message and completed verification/onboarding. Independent live API checks passed verified login, approved access without operator review, own-workspace access, cookie persistence, token refresh and test-session logout revocation. One recipient account was retained; no users were deleted.

A separately authorized recovery request returned 202. The original test password still signed in during an independent check; the recipient then clarified that Update password had not been submitted. Recovery completion, old-password rejection and the resulting security notification are therefore pending, rather than recorded as passed. No new password was requested or exposed.

Regression rerun: **148 checks in 22 files and all 25 browser tests passed**, with existing screenshot tolerances unchanged. Build and lint passed. Targeted Auth/template checks also passed (8 checks). The expected invalid-money recovery test logs its handled error. No repricer, PPC, financial, inventory or reporting implementation changed.

## SellerPiece listing Phase 1 — 15 October 2026

**168 automated checks in 25 files / 28 browser tests passed.** The starting 148 automated checks / 25 browser tests remain covered, and no screenshot baseline or tolerance was changed. Build/lint pass; production dependency audit reports 0 vulnerabilities.

Added tests cover conditional Amazon 2019-09 schema requirements, UTF-8 byte limits, selector uniqueness, schema scope/staleness, protected product enrollments/global/SKU/ASIN/parent scopes, payload-ASIN protection, offer-ASIN consistency and variation-publish denial. Provider contracts test checksum/host restrictions, encoded seller/SKU paths, nonpersistent preview and no automatic retry for persistent writes. API tests cover creation, paginated search, duplicate SKU/stale-write rejection, revision history, duplicate drafts, unavailable requirements, fixture write gating, unsafe JSON/image URLs and origin denial. Database tests cover RLS, service-only helpers, transactional revisions, immutable submission binding and duplicate IDs per snapshot.

Actual Supabase checks: four new RLS tables, 16 migrations total, browser roles cannot execute save/helper functions. A transaction against the real project tested service-role saving, own-workspace reads, cross-workspace denial and denied direct writes, then rolled back all temporary rows. This is not a live Amazon API test. No Auth users were created/deleted.

Browser coverage includes save/copy/review/export, reload/search, history restore, blank-SKU duplication, archive, malformed JSON, inaccessible provider actions, 320px containment and axe. Desktop/mobile captures were visually inspected after disabling finite CSS transitions for screenshots. Built smoke additionally checks read-only public listing views and anonymous /api/listings rejection; existing Excel/PDF and automation smoke remains green.

Amazon Product Listing authorization is unverified, so real schema retrieval, listing import/preview/publishing/status and marketplace acceptance remain blocked. Provider tests use explicit synthetic contract fixtures without fabricated market metrics. The current Supabase advisor reports one Auth warning (leaked-password protection disabled) plus the two existing informational private no-policy notices. See SELLERPIECE_IMPLEMENTATION.md and reports/listing-phase1-verification.json.

The development-server privacy regression test blocks both ordinary and /@fs/ access to .testdata and local data files using non-secret canaries. Private scratch/configuration files are excluded from Vite serving and watching; real credentials were not requested or printed during testing. This was reproduced before the deny-rule fix and now passes with HTTP 403.

## Phase 2 bulk listing verification

See reports/listing-phase2-verification.json and reports/listing-phase2-performance.json for final counts and measured 100/500/1,000-row results. The complete prior browser suite remains intact, including financial, repricer, PPC, inventory, reporting, Auth and visual checks. New tests cover actual browser bulk editing/families/feed export, RLS, original files, malformed/oversized uploads, source row gaps, concurrency, lease exhaustion and report identity. Actual Amazon processing is unverified; tests use isolated synthetic contracts. Cloud permission/persistence probes were rolled back.


## Phase 2.5 — 15 October 2026

208 unit/API/database checks in 34 files pass with one worker; no assertions or baseline timeouts were relaxed. Parallel baseline bulk API tests previously hit their existing five-second timeout under local CPU/I/O contention; serial execution passed. Full 34-browser suite passed in 3.2 minutes, including all 29 prior checks, followed by the added MFA-approved admin operational-view test. Total 35 distinct browser checks passed. Build, lint and typechecking pass. Built-app smoke passes with HTTP 200, live health, CSP, real export downloads, no browser errors and anonymous admin/listing/bulk/local-context denial. The intentional invalid-financial-record browser test logged its expected recoverable error. Admin UI AAL2 rendering uses explicit synthetic browser fixtures; real owner authenticator enrollment remains pending. Live cloud schema/permission and metadata RPC probes passed. No live Amazon/provider inference was tested. Performance and limitations: SELLERPIECE_PHASE25.md.

# R4.0A signup admission follow-up — 30 October 2026

The targeted diagnosis and release evidence are in [SELLERPIECE_R4_0A_SIGNUP.md](SELLERPIECE_R4_0A_SIGNUP.md) and `reports/r40a-signup-verification.json`. Full automated suite: 548 tests / 80 files pass. Full browser suite: 75 passed, no failures. The new HTTP regressions distinguish admitted signup, non-admitted signup and incorrect-origin/cross-site rejection before provider dispatch; the existing durable confirmation/onboarding tests remain. TypeScript, lint, build and exact-value secret checks pass; dependency audit reports zero vulnerabilities. Exact deployment results are recorded in the delivery receipt. These automated/provider checks do not establish genuine inbox signup or owner acceptance, which remain pending. No database admission or schema was changed.

## R4.0A private Amazon wizard — 30 October 2026

Full final automated regression: **559 tests / 82 files passed**, zero failures (170.69 seconds). Full browser regression: **79 passed**, zero failures (reported 9.3 minutes). TypeScript, ESLint, frontend/serverless build pass; npm audit reports zero vulnerabilities. Credential-boundary tests cover strict input, owner/tenant gates, TLS/origin, encrypted bound storage, safe errors, real-shaped seller read verification, revocation, replacement/password step-up/disconnect, durable revision fencing, shared attempt limits and LWA throttling retries. Existing inventory/financial/idempotency/lease/RLS tests remain intact. Credential browser tests produce no trace/video/screenshot artifacts.

An earlier concurrent automated/browser run retained two unchanged five-second automated timeout failures; the subsequent full automated rerun passed all559. No assertions/timeouts were weakened, and the timeout cause is not independently established. Initial TDD missing-module failure and the obsolete RPC-call-position expectation were resolved with implementation and updated persistence-boundary assertions. See reports/r40a-amazon-wizard-verification.json and the wizard report for deployment evidence and exact limits. No real Amazon credential, seller import or genuine owner/inbox acceptance is represented by mocks.

Hosted runtime `921ed4634ca8fd2ec596a3d6936cdae28d3339f4` is READY on existing Preview;18 access checks pass on both immutable and stable URLs, plus5 automated signed-out browser checks and a native in-app sign-in-gate inspection. Genuine owner/Amazon qualification remains pending. See the wizard hosted receipts.

## SellerPiece UI integration

Qualified implementation `ab393844b260d02d56dbaf13dc0705b860a4e7f5` on `codex/ui-integration`.

| Check | Result |
| --- | --- |
| `npm test -- --maxWorkers=1` | 608 passed across 91 files in 204.84 s |
| `npm run test:e2e` | 87 passed in 7.9 minutes |
| `npm run lint` | Passed |
| `npm run build` | TypeScript, Vite and serverless builds passed. Existing workbook/import chunk warning remains. |
| Responsive Chromium rendering | Dashboard verified at 1920, 1440, 1280, 1024, 768 and 390 px. At 390 px, the Sales history table scrolls inside the viewport. |
| Accessibility | Overview passed WCAG 2.x A/AA axe checks at 1440 and 390 px. Existing signup, account verification and workflow accessibility checks passed. |
| Financial rendering | Preserves missing manufacturing costs, unknown profit, actual settlement amounts, and the 10,000-record range error. |
| Authorization and workflow | Verified denied bootstrap, workspace and actor scope, switching, cursor reset, protected workflow regressions, and access to the existing tools. |
| Performance | Seven scoped dashboard startup reads, zero workspace hydration calls, 984.2 ms production-bundle median with synthetic responses. One-million-order local cursor benchmark passed. |

The [UI integration progress report](docs/UI_INTEGRATION_PROGRESS.md) contains screenshot pairs, implementation limits and full benchmarking context.

## Business Command Center refinement, 11 December 2026

Standalone Vitest passed 625/625 tests in 94 files (165.58 seconds). A concurrent run hit the five-second history-workload deadline. The final full Playwright run passed 101/102 in 8.3 minutes. The emergency-stop test missed its 1.5-second module-request deadline and passed in isolation with the original assertion. All 102 browser cases passed across those runs. TypeScript, ESLint, production and serverless builds passed. [Screenshots and performance measurements](docs/COMMAND_CENTER_REFINEMENT.md)

## Premium UI polish, 11 December 2026

Local source `fc57852` on `codex/premium-ui-polish`. The full Playwright suite passed 106/106 in 9.6 minutes. Vitest passed 625/625 in 94 files. TypeScript, ESLint, production and serverless builds passed. [Bug register, route review, performance and screenshots](docs/PREMIUM_UI_POLISH_PROGRESS.md)

## Repository development standards, 12 December 2026

Setup revision `002b3ba002490179ce9bdd0a69a514f213491b96`. Vitest passed 625/625, targeted UI/visual Playwright Test passed 23/23, and the opt-in screenshot matrix passed with 188 synthetic route/viewport rows. ESLint, TypeScript, Vite and serverless builds passed. [Setup verification](reports/agent-skills-setup/README.md)
