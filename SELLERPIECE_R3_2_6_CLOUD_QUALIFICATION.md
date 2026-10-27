# SellerPiece R3.2.6 — cloud integration and release qualification

26–27 October 2026. Baseline `e217fd47c742a68767ba0fa2b85287e941f2fe46`, branch `codex/repricer-refinement`. This continues R3.2.5 without activating Core or R3.3 workers. The original R3.2.5 reports remain unchanged. `.agents/` and `skills-lock.json` are unrelated, preserved work.

## Access diagnosis and resolution

The previous CLI identity could authenticate but did not list lab organization `qqtqilrwtopzovnsgock`. The connector could read that organization's project metadata. The user signed the CLI into the authorized lab account; organization visibility and the same documented API-key endpoint then succeeded. This resolves the access blocker through authorized identity selection. It is not evidence of an RLS failure. Exact organization-role metadata was not returned; successful scoped access was verified instead of inventing a role.

CLI 2.122.0 command syntax and permissions were checked with `--help`. Current official [access-control documentation](https://supabase.com/docs/guides/platform/access-control), [scoped-token changelog](https://supabase.com/changelog/scoped-personal-access-tokens-ga) and [custom-schema documentation](https://supabase.com/docs/guides/api/using-custom-schemas) informed the investigation. The changelog's relevant TLS change concerns older ciphers and did not explain this authorization failure. CLI help distinguishes `api_gateway_keys_read` from the additional secret-reveal permission. No credentials were requested in chat or printed. Necessary server-side keys and generated synthetic passwords stayed in ignored local configuration, outside reports and browser bundles.

Only Dev B `cmveqcqjfhwlpcgwqhks` was mutated for this phase, under the verified lab organization. Dev A remains the prior isolated SQL lab. A new dedicated `sellerpiece_r326_20261026` schema and private companion preserve all prior experiments. Schema sources were remapped from the version-controlled migrations, excluding the historical retirement migration and the global Auth signup trigger. Actual `auth.users`, `auth.sessions`, session predicates, RLS, function privilege boundaries and normalized transaction logic were retained. No synthetic Auth schema/session stub was used remotely.

The full remapped DDL passed a local PGlite dry run before remote application. The lab API exposure change was reviewed with `config diff`: only the new schema was added, retaining `public` and `graphql_public`. Undeclared Auth/database/storage settings were left unchanged. After qualification, the original exposed-schema list was restored. A real REST request now rejects the temporary schema with HTTP 406 / PGRST106. Synthetic lab records remain for evidence; prior experiments were not deleted or reset. `reports/r326-access.json` records sanitized access and restoration evidence.

## Small-catalog change and safety

CDP network tracing found the 100-listing bootstrap completed around 230 ms and recovery around 310 ms, followed by the automation module request and a delayed Suspense/render transition. Recovery was not a one-second database operation. The former implementation began loading the module only after recovery cleared.

`src/App.tsx` now loads the automation module while reconciliation is in progress and reuses the resolved component afterward. This loads code only: the original busy/authority/period branch still prevents the editing workspace from mounting until reconciliation finishes. No read-while-recovering editor, draft, financial-state cache or approval bypass was introduced. The stalled-recovery browser regression failed before the change because the module was not requested; it passes afterward while proving Safety controls and Products remain absent and the independent stop remains usable.

The initial repeated 100-listing comparison measured first screen 1,102 → 381 ms, Products 64 → 96 ms and next page 93 → 92 ms. These are trial measurements, separate from the final matched scale comparison. Earlier R3.2.5 read-during-recovery and prefetch experiments remain rejected. The readiness definition still requires the actual automation UI after recovery, not a loading shell.

The application profiler now records CDP network timestamps and encoded bytes. The clock-controlled page's ResourceTiming entries can be empty, so they must not be treated as browser byte evidence. HTTP identity-body byte measurements and CDP CPU/heap metrics are separate; earlier reports are preserved with this limitation disclosed. Asset selection and backend loading contract are now reported independently, avoiding the old fixed description that incorrectly described a R3.2.5 UI baseline as full-snapshot transport.

## Managed authentication and application qualification

`benchmarks/r326/cloud.test.ts` starts worker-free `createApp` and built Chromium UI locally and connects them to actual hosted Auth/PostgREST/SQL in Dev B. The only SDK adapter selects the dedicated schema using the documented option. It does not mock getUser, credentials, tokens, session extraction, requests or RLS. Browser traffic is restricted to the local application; server fetch allows only loopback and the selected lab. Amazon/PPC/AI providers cannot be called by the harness.

The final passing workflow created two synthetic managed users with separate populated tenants: 101 products each, 100 modeled/enrolled listings, current financial models/observations and six retained historical rows per modeled listing. Synthetic application records were explicitly seeded rather than installing a global signup trigger. Actual sign-in and all tested app mutations used the real managed API/session path.

Verified groups in `reports/r326-managed-final.json`:

- Actual password sign-in and invalid credentials; encrypted HttpOnly server cookies; actual managed refresh through the server-cookie expiry path.
- Direct REST foreign-row denial, service-only RPC denial, private-schema denial, manipulated tenant/actor/listing rejection, concurrent independent tenant loads.
- Distinct bounded history pages and cross-tenant cursor use without foreign record exposure.
- Durable prepare/resume/replay, one receipt under concurrent replay, same-SKU CAS with exactly one winner and the other tenant's version unchanged.
- Foreign receipt isolation, cancellation fencing and rejection of expired operation identifiers.
- Recommendation creation; protection changes cause the specific stale-proposal rejection and leave approval records unchanged.
- Separate fresh recommendation approval recording succeeds while provider execution remains rejected. It is not a marketplace write.
- Built browser with real server cookies, two tabs, server-pending recovery on startup, committed response deliberately lost followed by reload without a duplicate receipt, independent emergency stop and reload.
- Logout revokes the actual managed session; a still-issued JWT cannot read protected application/tenant rows, and its old refresh cookie fails closed.

This is a local application server using real managed services, not a hosted application deployment. A forced server-cookie expiry exercises real refresh; wall-clock JWT expiry was not waited out. The public email signup/confirmation hook, email delivery and all hosted-runtime behavior remain unqualified. The local container fallback was not used: Docker/Podman/native GoTrue/PostgREST were unavailable and a usable WSL distribution was not established. No new infrastructure was installed to manufacture a result.

## Preserved failures and scope limits

All trial reports remain separate. The first managed run found the service-only fallback provisioning helper attempts to lock `auth.users`, which its managed service role cannot access. That helper is not called by the tested existing-account application path. Explicit synthetic application seeding replaced the intentionally omitted global signup hook; no Auth-table grant or privileged-function shortcut was added. Fresh-account provisioning through the public signup hook is therefore not qualified by this run.

A later test expected 403 instead of the existing actor-mismatch 409, and another expected foreign receipts to error rather than return a non-disclosing `missing` status. Those harness assertions were corrected to the actual contracts. An expiry fixture one second behind the client clock was not reliably past database time; it now uses an unmistakably past timestamp. A browser stop assertion initially polled before its remote response completed; it now waits for the actual response before checking state, without increasing application timeouts.

Independent review rejected a protection assertion that could pass merely because provider execution was blocked. The final test instead requires `Proposal changed or is stale; regenerate recommendations` and unchanged approvals, then verifies provider blocking separately on a fresh proposal. Review also confirmed the module preload preserves editor unmounting. No financial engine, R1 strategy, permission, CAS, receipt, cancellation or immutable-history guarantee was weakened.

Core `owrztiubkhgfnsyiczzi` application data and configuration were not read or mutated in this phase; no direct Core SQL or deployment was performed. R3 remains off by default; no production tenant activation, production deployment/migration, fourth project, Amazon price write, publishing activation, PPC spend, paid application AI call or R3.3 worker was performed. The lightweight full-catalog index and 10,000-record interactive ceiling remain.

## Final matched local performance

Five recorded samples per HTTP/action case after one discarded warmup, five fresh browser contexts per size, same retained histories and independent populated 100-listing tenant. Both variants use bootstrap and durable transport; the baseline selects the original R3.2.5 built assets, the optimized variant the module preload. Runs are sequential and separate from tests/builds. Values are medians; decimal MB, milliseconds.

| Listings | Initial MB (both) | HTTP before → after | First screen before → after | Products after first screen before → after | Next page before → after |
|---:|---:|---:|---:|---:|---:|
|100|0.078|56 → 50|1086 → 378|78 → 95|91 → 92|
|500|0.264|67 → 57|1059 → 400|78 → 108|81 → 82|
|1000|0.496|92 → 91|1100 → 472|81 → 128|123 → 116|
|5000|2.372|291 → 264|1270 → 700|333 → 369|218 → 194|
|7500|3.545|390 → 393|1498 → 891|483 → 581|291 → 253|

The 100-listing first screen is below the historical 521 ms target under these conditions. Large-catalog transfer and selective details are preserved. Products work overlaps an earlier first screen, so its incremental latency rises; total first-screen-plus-Products readiness falls (median of per-sample totals: 1,162 → 459 ms at 100; 1,531 → 1,069 ms at 5,000). No backend/query implementation changed, so modest HTTP/action timing differences are not attributed to the preload. Subsequent paging still requires a detail round trip and catalog-row computation; there is no new page cache/prefetch or claim that these costs were eliminated. The existing full-catalog index preserves search/sort correctness at the known 10,000 interactive ceiling.

At 5,000 listings, listing edit median 20.8 → 20.5 ms; recommendation 38.8 → 36.0 ms; approval recording with blocked execution 38.9 → 38.4 ms; history 14.8 → 13.5 ms. These are descriptive samples, not demonstrated throughput or backend optimization gains. Protocol counts remain separate from internal SQL counts. Five samples support medians/ranges, not production p95.

|5,000-listing resource median|Before|After|
|---|---:|---:|
|HTTP process CPU ms|297.00|281.00|
|HTTP sampled RSS MiB|1074.68|1067.11|
|Browser sampled JS heap MiB|25.22|24.07|
|Browser cumulative task seconds|0.85|0.82|
|Browser cumulative script seconds|0.64|0.61|
|Browser DOM nodes|1636.00|1634.00|

Server CPU/RSS include the embedded database; heap/RSS are samples rather than peaks. Browser task/script totals cover navigation through the second page. No production capacity, cost, field Core Web Vitals or maximum seller-count claim follows. Raw profiles: `reports/r326-application-baseline-accepted.json` and `reports/r326-application-optimized-accepted.json`. The earlier incomplete four-size profile and trials remain separate.

## Managed SQL and retained lab state

Read-only managed database EXPLAIN ANALYZE medians: bootstrap 10.541 ms, ten-listing details 9.179 ms, selected history 4.622 ms. One discarded warmup plus five samples per function; administrator-role SQL/JSON construction, excluding CLI/WAN/HTTP serialization. Connection reuse is not controlled by the harness; the Management API manages it. These are not authenticated request latency or internal query counts. Plans: `reports/r326-cloud-sql-plans.json`. The prior native trigger before/after results remain historical R3.2.5 evidence; no database performance change was introduced in R3.2.6.

Post-state verification: zero public application tables, 11 synthetic Auth users, 10 retained synthetic application tenants/profiles across trial/final runs. One initial user has no application profile because the provisioning trial failed. All previous experiment schemas remain present. No tables in the temporary exposed application schema lack RLS; R3 RPCs remain security-invoker and denied to anonymous/authenticated callers. Only the explicitly scoped server role can invoke them. The temporary schema exposure is removed. See `reports/r326-cloud-poststate.json`.

## Final verification and acceptance

Final unrestricted regression: **434 automated tests in 65 files pass** (130.58 s), **64 browser tests pass** (344.03 s; zero unexpected/flaky/skipped), TypeScript, lint and production build pass. Dependency audit reports zero vulnerabilities. Worker-free built smoke covers six routes with zero browser errors. Native PostgreSQL 17.11 recovery, cancellation ordering, concurrent replay, interrupted commit, both modifying-CTE orders and dormant-writer/activation serialization pass; the local cluster was stopped. Existing build chunk-size/plugin timing advisories remain. Original financial/PPC/listing/Auth/image assertions, timeouts and screenshot tolerances remain. The historical intermittent image timeout has an unconfirmed cause; passing this run is not proof of a permanent fix.

The managed result is one external integration workflow with nine check groups, separate from the 434 automated and 64 Playwright tests. Initial failures, interrupted four-size comparison and corrected harness assertions remain in reports/r326-experiments.json and their original raw files. Final cloud execution preceded only nonbehavioral const/type-nullability corrections; the final typecheck/lint cover those corrections. Credentials and current generated synthetic passwords were checked against 38 source/evidence files with zero leaks; this task's temporary raw credential/identity copies were then removed. The CLI's secure user login remains available.

**Acceptance is partial for release qualification.** The access blocker is resolved, managed existing-account Auth/PostgREST/application recovery is qualified within the stated lab scope, the small-catalog target is met locally, large-catalog transfer is preserved, and full regressions pass. Public fresh-account provisioning/email confirmation, elapsed JWT expiry, hosted application runtime, production backup/restore/canary and production capacity remain unqualified. The failed service-only provisioning helper was not repaired or hidden by broader grants. No production rollout is approved. A separately scoped R3.3 development plan can use this evidence; no R3.3 workers have begun and this phase does not authorize their activation.

## Reproduction and commits

Run local checks from the repository root: npm test -- --maxWorkers=1; npm run test:e2e; npx tsc --noEmit; npm run build; npm run lint; npm audit --json. The browser configuration starts isolated test servers. Use npx tsx scripts/smoke-r31-built.ts reports/<new-name>.json for worker-free built smoke; never start server/index.ts for qualification.

For matched local profiles, build baseline commit e217fd47c742a68767ba0fa2b85287e941f2fe46 in a separate checkout and copy its dist to an ignored baseline directory. Set R325_ASSETS to that directory, R325_RUN to a fresh baseline name, R325_REPORT_PREFIX to r326-application and R325_SIZES to 100,500,1000,5000,7500, then run npx vitest run --config benchmarks/r325/application.config.ts. Repeat alone with current built dist, no R325_ASSETS override and a distinct run name. Keep reports separate; do not overwrite accepted or failed evidence.

Managed reproduction is an authorized mutation of Dev B, not a general smoke command. Review scripts/prepare-r326-stage.ts, its generated manifest and dedicated-schema DDL; run scripts/verify-r326-stage-local.ts first. An existing schema is intentionally not overwritten: preserve this experiment and use an explicitly reviewed new namespace for another run. With an authorized CLI identity, verify project and organization, review a minimal api.schemas config diff, and apply only that exposure change using supabase config push --project-ref cmveqcqjfhwlpcgwqhks --workdir <isolated-config-directory>. The before/during TOMLs are versioned. Place the authorized API-key listing directly into ignored .testdata/r326-secrets/dev-b-keys.json without printing it, then run npx vitest run --config benchmarks/r326/cloud.config.ts against a current built dist. This creates new synthetic Auth users and lab records. Read-only scripts/profile-r326-cloud-sql.ts uses the generated ignored identity manifest before cleanup. Restore the original API schemas immediately afterward, verify REST PGRST106, inspect poststate.sql, scan evidence for credentials and remove only this run's temporary secret copies. Restoring API exposure also applies on failure. Do not run this workflow against Core or introduce global Auth triggers.

Implementation/performance commit: 8382cc8eb7af23d321e87f268b0be4f076a58dc2. Managed qualification sources/evidence commit: 5cbd8d3a5563a76d8b3a30e48f94e00af83ef8cd. A following documentation/evidence commit records final regression files and reports/r326-verification.json. The verification manifest hashes normalized LF text and excludes itself; its source HEAD refers to the preceding qualification commit.
