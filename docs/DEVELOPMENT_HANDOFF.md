# SellerPiece development handoff

## 12 December 2026 final premium UI qualification

The local branch `codex/premium-ui-overhaul` qualifies application source `6adb457` with the final synthetic browser and unit suites. Campaign attribution, approval and recovery, draft editing, bulk workflow and account journey evidence are in the [overhaul acceptance matrix](PREMIUM_UI_OVERHAUL_PROGRESS.md#final-premium-ui-increment). The Folio × Atlas default and scoped Overview budget are preserved. Owner and external-provider acceptance remain release gates.

## 11 December 2026 Command Center refinement

The existing Command Center on `codex/unified-hybrid-ui` now combines scoped financial comparisons, evidence-backed actions, product ranks and stock inspection. Its browser-local layouts retain existing compatibility. The [refinement report](COMMAND_CENTER_REFINEMENT.md) records the rendering and request evidence and the Keyword Intelligence and Reyo Pack integration boundaries.

## 11 December 2026 unified Hybrid UI

Continue application-wide appearance work on `codex/unified-hybrid-ui`. The approved Hybrid Design System branch remains at `bb6412d` with qualified application source `70ce37f`. The unified branch defaults to Hybrid Light and retains the Original and saved theme paths. Shared controls and semantic surfaces reach the authenticated shell and embedded tools. The scoped changes add order collection date sorting, linked charts and fee and expense analysis. The [unified progress report](UNIFIED_HYBRID_UI_PROGRESS.md) contains the route checklist, visual evidence, performance measurements and open acceptance work. [Release readiness](RELEASE_READINESS.md)

## 10 December 2026 Hybrid appearance

The local `codex/hybrid-design-system` branch adds the opt-in Hybrid Overview, workspace chart presets, new Studio chart types, contextual investigation and the Advertising attribution trend. `codex/interaction-studio` at `06a47bdfe4433b602d783ee8c7e368f29fa74f7c` is the source rollback point. See the [hybrid design report](HYBRID_DESIGN_SYSTEM_PROGRESS.md) for screenshots, local verification and open work. The contextual investigation uses the existing scoped read data and requires separate configuration for conversational analysis.

## 10 December 2026 Business Command Center

Use `codex/interaction-studio` for the local Command Center and inline expanded navigation. The earlier implementation remains available at `3cae8096c7e2ae36df0d18c97ad0a07614dbc13b`. The current Overview adds the Command Center only on reveal. Its data comes through scoped finance, product ranking, recorded inventory, sync and recommendation reads. The new aggregate reads preserve the 10,000-row limit, tenant scope and missing-cost semantics. Review the [implementation and visual evidence](INTERACTION_STUDIO_PROGRESS.md) and [frontend contract](FRONTEND_INTEGRATION_CONTRACT.md) before changing the panels.

## 7 December 2026 engineering remediation

Use `codex/engineering-remediation` for the integrated local changes. It preserves Founder FIN-01 and the existing UI and carries forward verified R5 behavior. See [engineering remediation](ENGINEERING_REMEDIATION.md) and [release readiness](RELEASE_READINESS.md) for evidence, rollout gates and the separate former-project recovery workstream.

The locally qualified implementation is `70eee4412996127c5261e1839604a1b7930965b1`. The [frontend read contract](FRONTEND_INTEGRATION_CONTRACT.md) defines session bootstrap, cursor pages, scoped finance and operating status. Keep the prototype separate until its code is supplied. For advisory status see the [dependency review](DEPENDENCY_SECURITY.md).

## 20 November 2026 integration (current local source)

Branch `codex/founder-mvp-integration` combines R4 owner/Amazon read/FBM-FBA inventory with local FIN-01 and November repairs. The R4 Preview remains on deployed SHA `921ed4634ca8fd2ec596a3d6936cdae28d3339f4`; this integration is undeployed. The FIN migration additionally preserves R4 inventory missing-flag edits and blocks unreviewed configured-zero COGS from the R4 SQL page importer. Settings logout now clears session storage. Focused database/FIN **57/57**, full unit **581/581**, existing browser **79/79**, new logout browser **1/1**, typecheck/lint/build passed. The media and FIN migrations are unapplied; no managed backup/restore, owner acceptance or live Amazon India read was performed. `docs/FOUNDER_MVP_ROLLOUT.md` records the approval-gated procedure. Older sections below are dated historical evidence, not the state of the integrated branch.

## R4.0A private Amazon wizard — 30 October 2026

Read [the wizard implementation](../SELLERPIECE_R4_0A_AMAZON_WIZARD.md) and `reports/r40a-amazon-wizard-verification.json`. The original confirmed owner's exact default Dev B workspace is bound by existing Preview operator configuration. Amazon credentials are now entered in Settings → Connections or `/connect-amazon`, verified against the seller-specific Listings endpoint, and encrypted together with owner/tenant/revision binding in canonical private credentials. New additive Dev B migration `20261030124146_r40a_amazon_connection_wizard.sql` supplies service-only connection metadata/attempt budgets and transactionally fences the existing importer on replacement/disconnect. No browser credential reads, public OAuth, workers, Amazon writes, paid AI, Core/Dev A/production mutations. Password step-up and confirmation protect replacement/disconnect. The existing browser-driven importer now loops with durable real progress, selection, wait, pause/resume/reload and cancel. Unknown totals/ETA remain unavailable; no Reports API backfill is claimed.

Runtime `921ed4634ca8fd2ec596a3d6936cdae28d3339f4` is pushed and READY on existing Preview `dpl_7oVXsg3VqszUNh3Hvd4Yeds1mpEL`, with the canonical staging alias verified. Full559/82 automated and79 browser tests pass; types/lint/build/secret checks pass, audit0. Eighteen deployed entry/access checks pass on both immutable and stable URLs, including credential/test/disconnect401 and foreign-origin403. Fresh automated and native in-app browsers confirm the signed-out gate. No owner session was available for a real credential-form submission. Actual Amazon authorization, seller data qualification and genuine owner browser acceptance remain pending. The second tester's previously recorded SMTP blocker remains separate and unchanged. Runtime/deployment identity, completed checks and remaining limits are in the new receipt; historical reports below are preserved.

## R4.0A second testing address admitted — 30 October 2026

The owner explicitly authorized the second testing address from the failed signup investigation. Existing Preview and Dev B admission entries are preserved; the exact address was appended at both gates, with restrictions still enabled. Runtime `d8f01597b33faad704a2bce50d51aee2a00178cd` is unchanged, redeployed as READY Preview `dpl_29ywxyevwvmtQhV5fXxRRV3kJ7Ej` with the stable alias reassigned and hosted admission/access checks passing. No testing account was created. **Inbox acceptance remains blocked:** Dev B has no custom SMTP host, and the address is not an organization team member eligible for its default sender. Mail/confirmation settings and organization access were not changed. Read [the precise prerequisite and owner test](R40A_SECOND_TESTER_ACCEPTANCE.md) and `reports/r40a-second-admission.json`; no owner acceptance or R4.0B claim. Core, Dev A and production remain untouched.

## R4.0A signup admission explanation — 30 October 2026

Read [the signup diagnosis](../SELLERPIECE_R4_0A_SIGNUP.md) and `reports/r40a-signup-verification.json`. The owner's attempted signup was denied by the server email-admission guard, independently of origin checking; the testing address is also absent from Dev B admission. Public signup now initializes public configuration and explains invitation-only access, distinct origin/admission errors and configuration failure. Both guards, all existing admission lists and the database remain unchanged. Genuine inbox signup/automatic onboarding acceptance is still blocked by missing exact-address admission and remains unverified; do not start R4.0B or invent acceptance evidence. Release identity and regression counts are in the new receipt; earlier reports remain unchanged.

Delivered runtime `d8f01597b33faad704a2bce50d51aee2a00178cd`, READY Preview deployment `dpl_8u9vchK2tmyFLtMvqeLavPW1vzuF`; actual host and stable alias pass hosted entry/API/signup-notice checks. Full548/80 automated and75 browser tests pass, static/build/secret checks pass, audit0. The following evidence-only commit leaves runtime unchanged. Testing-address admission remains absent at both gates; no allowlists, database schema, Core or Dev A were changed.

## R4.0A inventory acceptance correction — 29 October 2026

Read [the targeted correction](../SELLERPIECE_R4_0A_INVENTORY.md) and `reports/r40a-inventory-verification.json` before owner testing. FBA alone is not complete coverage: merchant DEFAULT, FBA fulfillable and complete FBA inbound now persist as independent bound/timestamped observations. Import does not replace generic saved stock/inbound; missing values preserve prior source observations, explicit zero remains valid. UI/CSV/reports show separate sources and reject mismatched connected sellers/marketplaces. DEFAULT does not prove Easy Ship enrollment. New Dev B-only migration `20261029132137_r40a_saved_inventory_availability.sql` clears stock/inbound missing flags only for explicit manual saves; cost history, audit and service-only grants remain. Earlier unsourced stock stays unclassified until fresh reads. Current delivery receipt supersedes the initial R4.0A runtime below; earlier evidence is retained unchanged.

Credentials remain absent and live seller inventory qualification is pending. Do not treat mocked/SQL checks as authorized SP-API acceptance or start R4.0B. Keep every earlier security, financial, operational and production restriction.

Verified correction runtime `d508728119af5dab0952e4c4c9220b408a2aa73d`, READY deployment `dpl_GrPBX7G1eB2Ns1kTD6uasMi8QWQW`; the stable alias points to this source. Full546/80 automated and73 browser tests pass; static/build pass, audit0. Hosted entry/API and fresh signed-out browser checks pass. The evidence-only successor retains the runtime unchanged; exact receipt/hashes are in `reports/r40a-inventory-verification.json`.

## R4.0A owner access and private Amazon reads — 29 October 2026

Start with [R4.0A status](../SELLERPIECE_R4_0A.md), `reports/r40a-verification.json` and [owner acceptance/configuration instructions](R40A_OWNER_AND_AMAZON_GUIDE.md). **Acceptance is blocked; do not start R4.0B.** Automatic verification/server-session continuation, consistent resend PKCE, returning-user routing and optional Amazon onboarding with Skip are implemented. The original owner email arrived but required manual login; a fresh real new-account corrected journey is still pending. Do not delete/reset the existing owner account or substitute an admin-created/synthetic user for inbox acceptance.

The owner explicitly authorized removing Vercel SSO from the existing staging project. This supersedes the older R3.4 instruction below to keep Standard Protection on. The stable URL remains https://sellerpiece-r34-private-reyostore9.vercel.app; SellerPiece/server/database email admission, confirmed Auth, live sessions, membership and RLS remain required. Use branch `codex/r4-0a-owner-amazon`, existing owner-authorized Vercel team/project and explicit Preview only. No production promotion, auto Git deploy or new project. Exact publication/deployment/evidence are in the R4.0A reports.

Verified deployed runtime SHA `9bfd26592f9dec8f84e3b99807e943ff1d7c0f9e`, deployment `dpl_9rgcS3Dwg2FVc6CQ5SJHhxhGtjcY`; both actual host and stable alias pass safe API/entry checks. Signed-out hosted Chromium passes signup/reload and route denial. Following documentation/evidence commit leaves runtime unchanged. Full534/79 automated and72 browser tests pass, static/build pass, audit0. Retained failed attempts and exact LF-canonical hashes are in `reports/r40a-verification.json`; no owner-session or authorized Amazon acceptance claim.

New signup/resend uses encrypted service-only PKCE capsules, persisted before email dispatch and atomically consumed with one-hour expiry and confirmed-identity checks. It supports a separate browser without the initiating cookie; recovery remains cookie-bound. Failed exchange consumes the flow, requiring resend/login. Managed capsule migration `20261029085832_r40a_signup_confirmation_flows.sql` and rolled-back SQL qualification pass. The optional token-hash template update was rejected by the free default sender; it is not needed for this new path. No upgrade or disabled confirmation policy. Default SMTP team-address limits remain. Await a second admitted email or configured Dev B SMTP for genuine new-account acceptance. Actual owner browser persistence/expiry and new populated hosted-tenant qualification remain pending.

Private SP-API reads are Dev B-only and bound to the exact authenticated owner workspace. Credentials are absent; no authorized live Amazon request/import has succeeded. Await secure local/server credentials, valid roles and self-authorization. Private flag remains unconfigured/off; public approval/write gates stay off. The read path uses bounded requests and private persisted cursor/lease state, atomic page commits, operation-aware rate/retry eligibility, cancellation and replay fences. Resume explicitly with Continue; no background daemon. Unsupported profitability/attribution/forecasts stay unavailable, including finance-only imports.

Additive migration `20261029081046_r40a_resumable_amazon_reads.sql` is applied only to Dev B with its matching managed version. Rolled-back managed synthetic SQL checks pass with no retained qualification users/runs; no private table SELECT or RPC EXECUTE for browsers. Local rollback refuses active imports and retains application records/receipts after drain. Preserve all R3.4 limitations: leaked-password warning, distributed rate limits/load/operations/production recovery gaps, measured 5k regression and historical image-timeout uncertainty. Core, Dev A and previous experiments untouched; no Amazon writes, PPC spend, paid AI or worker activation. Unrelated `.agents/` and `skills-lock.json` remain preserved/untracked.
## 20 November 2026 FIN-01 local remediation

The active root recovered private `staging/r3.4` Git history without replacing source; the older nested copy was left untouched. The local November source state is committed as `57a6353706ba39ed9840c37a5debb71d6d737c31` on `codex/fin01-baseline`; development continues on `codex/fin01`. The FIN-01 branch has not been pushed. Preserve untracked `.repair-backup/` and the nested copy. The baseline commit is the source rollback point.

FIN-01 now keeps unreviewed zero cost unknown, requires explicit reviewed-zero confirmation, stores reviewer/time in an additive unapplied migration and audits same-date revisions. Synchronization no longer creates a zero COGS estimate from missing cost; live analytics and dashboards/reports withhold complete profit where an order line has no applicable SKU/currency/effective-date cost. Later historical cost edits can derive a COGS estimate for an existing uncosted sale without changing the persisted source event. Existing financial formulas and source IDs remain. The migration must precede application deployment, and managed Core use requires separate project/backup/restore authorization. Do not drop the provenance columns as an easy rollback; revert the app build first and retain the audit history.

The initial 5 FIN regressions failed before repair. Focused finance/report/history tests, final **530/530** unit baseline comparison, typecheck, lint, production build and **67/67** isolated browser tests passed; the PGlite provenance regression passed in the full suite. Exact commands and limits are in `TEST_RESULTS.md`. `production.md` has the ordered SEC-01/SEC-02 managed test plan. No external marketplace or production changes occurred. R3/provider gates stay off; production remains **NOT READY**.

## 19 November 2026 continuation — local repairs

Continue from the compact [repair tracker](../reports/2026-11-19-repair-tracker.md). The first audit attachment is available; the underlying second-pass audit report was not present in this workspace or attachments, so NEW-001–015 are tracked from the continuation summary. The specified root remains without Git metadata, and the nested project copy remains untouched. Recovery copies for edited existing files are in `.repair-backup/`.

Added an unapplied private listing-media bucket migration with 5 MiB PNG/JPEG limits and an authenticated SELECT policy requiring matching tenant membership, approved account, active session and ready metadata. The policy permits only authenticated object download; direct listing, URL signing and writes remain denied. The server continues to use the service role for inspected uploads and cleanup. Isolated PGlite Storage-stand-in tests pass, including cross-tenant, revocation and operation checks. **Managed Storage behavior is not yet qualified and the migration was not applied remotely.** [Supabase bucket creation](https://supabase.com/docs/guides/storage/buckets/creating-buckets?language=sql&queryGroups=language), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control) and [operation-aware policies](https://supabase.com/docs/guides/storage/schema/helper-functions) document these primitives; inspect the target project's actual Storage schema/policies and obtain separately authorized migration scope before application.

The shared browser API client now retains HTTP status on non-JSON proxy errors and rejects malformed successful responses without leaking body text. Campaign ROAS displays `—` when undefined. Repricer UTC windows can now cross midnight; validation, decision generation and approval-time recheck share one exclusive-end predicate, and the UI explains it. UTC was already the explicit rule contract; seller-local schedule semantics were not introduced. Sales velocity strategy and baseline now share the same seller-date calculation and exclude orders from another marketplace or currency. A multi-page PDF test confirms the installed table library repeats headers, so NEW-015 is a false positive for this path.

Removed the fixed 180-second pause between order pages. The existing Amazon client uses the response rate header, `Retry-After` and bounded retries; mock tests cover pacing. This does not add durable sync checkpoints or prove live SP-API operation. No Amazon write, deployment, production database change or paid AI call occurred. The broadest verification and remaining limits are in `TEST_RESULTS.md`. Production readiness remains **NOT READY**.

## 19 November 2026 local repair increment

The root checkout contains the application and an untouched nested `Sellerpiece-staging-r3.4/` copy; neither has Git metadata. The specified root is the working source. File-level recovery copies are in `.repair-backup/`; the database test copy was taken after its first edit. They are local recovery material, not portable evidence or a substitute for Git history. Do not infer the historical branch/commit below from this filesystem snapshot.

The interval bulk worker now obtains only currently eligible validation/poll jobs through the existing `eligible_bulk_dispatch` RPC. That RPC checks the stored job actor's approved owner/admin membership; the worker identity is no longer forged as `owner`. The service-role client still requires careful review at every worker boundary. The provider write gates remain off. A database regression covers reader demotion, suspension, and membership removal, and a worker regression checks the authorized candidate path. This is a bounded SEC-01 repair, not an end-to-end production qualification.

The nested copy is excluded from root ESLint so the root source can be checked. No nested files were changed. The reported `pause(180000)` in `server/sync.ts` and missing listing-media bucket migration remain confirmed open findings; Amazon and Storage integrations have not been live-qualified. See the 19 November entry in `TEST_RESULTS.md` for commands and outcomes. Production readiness remains **NOT READY**.

## R3.4 protected first contact — 28 October 2026

Start with [R3.4 readiness](../SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md), `reports/r34-verification.json`, [first-tester guide](FIRST_TESTER_GUIDE.md) and [deployment guide](VERCEL_STAGING_DEPLOYMENT.md). The prior phase sections below are historical. **NOT YET READY — BLOCKERS REMAIN:** the protected full-stack Preview and bounded engineering checks pass; genuine owner signup/inbox/confirmation/onboarding acceptance is pending. The owner deferred testing. Never substitute synthetic accounts or a profile row for owner acceptance.

Private GitHub `ashishnotfound/Sellerpiece`, branch `staging/r3.4`. Protected alias: https://sellerpiece-r34-private-reyostore9.vercel.app. Existing project `sellerpiece-staging`, team `reyostore9-9227s-projects` (`team_iNcQ5N0Y2shi0LXRT5QH9lB9`). Keep Standard Protection on. Explicit Preview only: automatic Git deployments are disabled; Git production-branch metadata currently names staging/r3.4. No production promotion. Node24 Express ESM bundle exports createApp without listen/daemon startup. Never start server/index/npm start/npm run server for a handoff.

Dev B only (`cmveqcqjfhwlpcgwqhks`), public/private staging schemas; prior named lab experiments preserved. Real signup trigger and service fallback repaired without broadening managed Auth grants. Database admission and final Preview server allowlist retain only `sellerlayer@gmail.com`; synthetic qualification users' access was revoked, their data retained. Core and Dev A untouched; no Amazon writes, PPC spend or paid AI. R3/R33/resident/provider gates remain off; dispatcher/bulk background execution and platform administration explicitly unavailable. Amazon integration is not qualified.

Retained engineering evidence: **509 tests / 74 files**, **67 browser tests**, zero failures/flaky/skips; static/build pass and audit0. Managed6groups and complete managed/hosted app5groups pass. Actual elapsed JWT expiry beyond documented30s skew returns401, hosted cookie refresh200; Dev B lifetime restored3600. Actual populated backup:81tables/145rows,93FKchecks0violations, generated columns recomputed, orphan detector exercised, concurrency/rollback pass. Local private backup digest rechecked; no Auth secrets/Storage/infrastructure or activated-R3 sequence recovery claim.

Hosted100products median HTTP479ms /dashboard1.33s after login. Local five-size comparison covers100–7500; repeated5000first-screen regression664→747ms and reverse816→855ms remains unresolved. Workloads differ; no production capacity claim. Leaked-password protection remains disabled; SMTP/longer hosted/pooled load/multi-instance rate limits/worker supervision and production backup/canary remain limitations. Preserve failed attempts and historical image-timeout uncertainty.

Runtime qualified commit `51f6237b2e18b091c362688c6f941938133d44c7`; finalized qualification tools `5e5885f9a834b33b4701b763290d31784784d49f`; the following evidence commit records source/evidence hashes and is deployed/verified separately. This finalization validates existing evidence and repeats typecheck/lint/secret/read-only hosted checks; it does not claim fresh full regression or cloud mutation reruns. Do not rerun mutating qualification scripts to prepare a handoff: synthetic access is deliberately revoked. Unrelated `.agents/` and `skills-lock.json` remain untouched/untracked.

Delivery follow-up: clean CLI upload was blocked despite GitHub recognizing the author; the same exact pushed commit built through the existing GitHub source connection. REST uses legacy non-production target `staging`. Actual backend startup proves Preview mode. Local OIDC probing of this target returns Trusted Sources environment mismatch; authenticated Vercel CLI curl checks pass, with protection unchanged. The original OIDC verification script does not handle this mismatch. Use CLI HTTP checks and inspect exact Git SHA; do not broaden protection. Delivery receipt is `reports/r34-finalization-delivery.json`; genuine owner acceptance stays pending.

## R3.3.5 resident workers and operations — 28 October 2026

Start with [the operations report](../SELLERPIECE_R3_3_5_OPERATIONS.md) and `reports/r335-verification.json`. The sections below are historical. Final automated **501 tests / 72 files pass** (baseline468/67); current static/build/audit pass with zero vulnerabilities. Final browser **66 passed** (362.45 seconds), zero unexpected/flaky/skipped; worker-free six-route built smoke passes with zero browser errors.

Dedicated supervised development command `npx tsx scripts/run-r335-worker.ts` adds explicit resident activation, adaptive500ms–10s idle polling and finite lifetime (default1h). It reuses existing database claims/fences/checkpoints/retry eligibility/fairness; future retries are discovered while idle. Optional persistent restricted psql sessions reconnect/reverify identity; spawn remains default. No integration with app/server/index/bulk/deployment startup. Keep R3/R33/worker/resident/provider flags off. SQL calls/shutdown are bounded and cooperative; no power-loss or hosted-process guarantee.

Jobs UI provides saved/current/stale review, explicit exact-listing durable regeneration and individual authoritative approval/rejection with current old/new price, currency and reason. Global generation is deliberately preserved; regenerating one listing can stale others. Scoped ID-only tab/review restoration survives save remount. Intent-storage failure fails closed with visible error and clears pending state. Scoped durable operations and bounded process-local diagnostics stay distinct. Explicit acknowledged prune archives <=100 terminal metadata rows older than30days; receipts/history stay immutable, archived failed retry needs fresh selection, finite archive backpressure stays.

Additive `20261027135757_automation_r335_operations.sql` adds timing/summary/index only; apply `supabase/rollback/r335_operations.sql` before full R3.3 rollback. Native17.11 passes actual restricted login, DB restart/reconnect, future retry, races/fencing/stop/cancel, four-global/one-tenant, retention/rollback. Managed Dev B14groups pass real services with local worker-free app/browser; managed worker uses Management API restricted-role transactions, NOT qualified hosted/dedicated remote psql login. Exposure/temporary role grant restored exactly, prior experiments retained. No Core data/configuration access, Dev A changes or production actions.

Local retained-history worker medians100products:2.68–3.37s spawn /0.70–1.07s persistent across100/500/1000/5000/7500catalogs. Full7500+four100 fairness and two-minute idle pass within sampled scope. Current app keeps78KB/2.372MB initial bytes, but matched5000first-screen regressions remain:702→828ms initial,732→781ms reverse-order. See all raw timings, memory/SQL-count limits and failures in the report; no production capacity/savings claim.

Production remains unqualified: mandatory pre-beta signup/provisioning/email confirmation, elapsed JWT beyond refresh-path coverage, hosted/pooled load, supervised operations/alerts/retention/longer soak and current production backup/restore/canary/rollback. R3.4 needs separate scope/authorization. No Amazon/provider writes, publishing, PPC spend, paid application AI or deployment. Do not use npm start/npm run server for smoke: server/index starts the unrelated bulk worker. Unrelated `.agents/` and `skills-lock.json` remain preserved/untracked.

Verified qualification source commit: 78363af14c816eeb8247e73127f73e8b0c680c96. The following documentation commit records the manifest; the manifest excludes itself and this documentation commit.

## R3.3 durable recommendation processing — 27 October 2026

Final browser **65 passed** (360.09 seconds), zero unexpected/flaky/skipped. TypeScript/lint/build pass; audit **0 vulnerabilities**; worker-free six-route built smoke passes with zero browser errors. Evidence source commit: 69ec42a72eb186c0e930fab914956e381a8b9df3. The following documentation commit records the manifest.

R3.3 implements scoped durable database jobs, leased/fenced bounded checkpoints, safe interruption/retry/dead letter, cancellation/stop, retained result references and a lazy Background jobs UI. Start with [the R3.3 report](../SELLERPIECE_R3_3_DURABLE_PROCESSING.md) and `reports/r33-verification.json`; later sections are historical. Reuse R1/R3 machinery and preserve manual approval. Recommendation audit rows do not authorize execution.

Baseline **434/65**; final automated **468 tests / 67 files passed**, focused **42 passed**. Native PostgreSQL 17.11 passes independent races, backend termination before/after commit, four-global/one-per-tenant capacity, actual dedicated-login runtime, overprivileged-login rejection, retention and drained rollback. Managed Dev B passes **11 groups**, with actual Auth/PostgREST, populated tenants and restricted SQL capabilities through a local worker-free app/built browser. Full browser/static/build/audit/smoke and exact commits/hashes are in the manifest. Historical failures remain separate.

Core application data/configuration, Dev A and previous experiments were untouched. No production deployment/activation, Amazon/provider writes, PPC spending, paid application AI or fourth database. All three flags default off. The explicit development runner is bounded and exits when no immediately claimable work exists; future retries need another invocation. Do not start server/index.ts/npm start/npm run server for smoke checks: it starts the unrelated bulk worker. Native clusters stopped; temporary exposure/SET-role grants restored and raw qualification key/password copies removed.

Independent final review has no remaining actionable issues after renewal-race, retry/timeout, connection override, atomic DDL, lower-ceiling and retention fixes. Selection <=7,500/checkpoint <=25; one lease/tenant, four global; 20 queued, 1,000 hot rows/tenant, finite archived registrations. Independent batches retain prior commits on cancellation. Pruned failed jobs need fresh selection; existing generation guards may require regenerating earlier proposals after later checkpoints.

Matched local 100/5,000 comparisons preserve prior loading gains with small absolute regressions: first screen 340→367 / 717→724 ms; unchanged 78 KB / 2.372 MB payloads. Five-size worker profiles and full 7,500-versus-100 fairness are local driver measurements, not managed/production capacity. Read precise sampling limits. Production stays unqualified: mandatory pre-beta signup/provisioning/email confirmation, elapsed JWT, hosted/pooled load, worker/retention operations and current production backup/canary/rollback remain. R3.4/deployment require separate scope/authorization. Unrelated `.agents/` and `skills-lock.json` remain preserved/untracked.

## R3.2.6 current qualification — 27 October 2026

The CLI 403 blocker is resolved after authorized lab-account login. Actual managed Auth/PostgREST/application recovery passed in a new Dev B schema, with two independently populated synthetic tenants. Temporary API exposure was restored (REST 406/PGRST106); old experiments remain. Core application data/configuration, Dev A, production deployment/activation and provider gates were untouched. R3 remains default-off. No Amazon writes, PPC spend, paid application AI or R3.3 workers.

Automation code now loads while reconciliation runs; the editing workspace remains unmounted until the existing recovery/authority gates clear. Matched local five-sample comparisons at 100/500/1,000/5,000/7,500 listings retain histories and another populated tenant. First screen: 100 listings **1,086 → 378 ms**, 5,000 **1,270 → 700 ms**; 5,000 transfer remains **2.372 MB**. Incremental Products latency rose while total first-screen-plus-Products readiness improved. No backend speedup, production capacity or hosted-runtime claim follows.

Final checks: **434 tests / 65 files**, **64 browser tests** (zero unexpected/flaky/skipped), TypeScript/lint/build, zero-vulnerability audit, six-route worker-free smoke and native PostgreSQL 17.11 recovery/CTE/activation checks pass. Local native cluster stopped. One separate managed workflow passed nine groups: real login/refresh/logout, RLS/tenant isolation, durable replay/CAS/cancellation/expiry, stale approval protection, lost-response recovery, two tabs and emergency stop. No existing assertions/timeouts/screenshot tolerances were weakened; historical image-timeout cause remains unconfirmed.

**Release acceptance remains partial**: public signup/provisioning helper/email confirmation, elapsed JWT expiry, hosted app runtime and production readiness remain unqualified. Initial managed provisioning failed on auth.users permissions; fixtures explicitly seed application records without widening Auth grants. Preserve failed/interrupted trials. R3.3 may be separately scoped for development from this evidence; no activation or workers are authorized by this result.

Start with [R3.2.6 qualification](../SELLERPIECE_R3_2_6_CLOUD_QUALIFICATION.md) and reports/r326-verification.json. Source commits: 8382cc8eb7af23d321e87f268b0be4f076a58dc2 and 5cbd8d3a5563a76d8b3a30e48f94e00af83ef8cd. The following evidence commit records final checks. Unrelated .agents/ and skills-lock.json remain preserved and untracked. Earlier checkpoint statements below describe their historical dates, not current access status.

## R3.2.5 final local qualification — 26 October 2026

Safe implementation and available isolated lab SQL work are complete. **Acceptance remains partial**: managed Auth, PostgREST and complete development-cloud application qualification are blocked by API-key endpoint access denial (403). No Core production changes, activation, provider writes, PPC spend, paid application AI calls or R3.3 workers. Default-off remains. Start with [the final optimization report](../SELLERPIECE_R3_2_5_OPTIMIZATION.md) and `reports/r325-verification.json`; checkpoint entries below are historical.

Final unrestricted checks: **434 automated tests / 65 files**, **64 browser tests** (zero failures/skips/flaky), TypeScript/lint/build, zero-vulnerability audit and worker-free six-page built smoke pass. Automated duration 118.69 s; browser duration 354.84 s. Existing assertions, timeouts and screenshot tolerances remain. Native PostgreSQL 17.11 recovery/CTE/activation and independent populated-tenant concurrency checks pass; local clusters stopped.

Five-sample complete local application comparisons with synthetic authentication/SDK transport, actual SQL/RLS, retained histories and a shared second populated tenant cover 100/500/1,000/5,000 listings. At 5,000, initial identity transfer 21.16 → 2.37 MB, HTTP median 2,286 → 287 ms, first screen 7,844 → 1,327 ms. At 100, first screen regresses 521 → 1,049 ms; later pages and durable writes add round trips. Optimized-only 7,500 stress passes (3.55 MB, HTTP 478 ms). These are not managed Auth/PostgREST/cloud or production capacity figures. Full samples/resource measurements and rejected experiments are retained.

Both existing labs passed dedicated-schema synthetic SQL qualification, preserving old experiments with zero public application tables/Auth users. Read-only review found no further required findings after unsafe read-during-recovery was removed. Production rollout and R3.3 readiness are not established. Source qualification commit: `3621ef293b24cd859e4f8fb377f39ce94ae64607`; the following documentation/evidence commit records final results and hashes. Unrelated `.agents/` and `skills-lock.json` remain preserved and untracked.

## R3.2.5 continuation — 26 October 2026

SQL/cloud continuation: bulk product UPDATE invalidation is batched with exact moved-key handling and rollback; nine focused checks and native CTE/activation-race qualification pass. `reports/r325-sql-matched-final.json` separates SQL timings, internal calls and WAL. Both existing labs passed dedicated-schema SQL qualification with two synthetic tenants; public/Auth tables remain empty and old experiments preserved. Managed Auth/PostgREST remain unverified because CLI API-key access is denied (403). Retained-history/concurrent application measurements and final broad checks are still pending. Current recovery fixes are `3f395f74afe2f6be1451396a70384a235c7f3a6a` and `11370e987d826fa313eb1ce05f8e9201cc624e5e`.

Recovery continuation: the loading commit is `8bed92f1399ee4d29e4cdd4efea3ca9e752948ed`. Durable server-side intent recovery and independent emergency stop are now implemented locally; 424 automated checks / 63 files and five focused browser recovery checks pass. Native cancellation/concurrency/interruption checks pass and the cluster is stopped. SQL optimization, cloud qualification and retained-history/concurrent scale measurements are still ongoing. Read the phase report and recovery checkpoint before proceeding; keep production/default-off/provider boundaries.

Performance/reliability implementation is ongoing. Read [the current checkpoint](../SELLERPIECE_R3_2_5_PERFORMANCE.md) for measured loading changes, retained experiments and unfinished recovery/SQL/cloud/scale work. The R3.1/R3.2 evidence below remains historical. Preserve default-off/provider gates and unrelated untracked work. Do not infer R3.2.5 acceptance or R3.3 readiness.

## R3.1/R3.2 continuation — 24 October 2026

The documentation-only session below is historical. The subsequent execution assignment implemented local authority-aware hydration, compact UI updates, selected inspection, cursor histories and normalized critical actions, preserving default-off/provider gates. Start with [the integration report](../SELLERPIECE_R3_1_R3_2.md) and `reports/r31-verification.json` for actual results, source hashes, remaining acceptance gaps and current commits. The original October 23 evidence is retained unchanged. Root `.agents/` and `skills-lock.json` remain unrelated untracked work.

Current boundaries: no Core migration/deployment/activation, remote mutation, Amazon call/write, PPC spend or paid AI call. R3.3 has not begun. Native tests use a fresh synthetic loopback cluster and stop it afterward; browser tests use controlled identity. Local tests do not establish managed Auth, full application/cloud performance, production capacity, or inactive-tenant trigger overhead. Read the final verification before claiming the assignment accepted.

Final local verification: **403 automated checks / 59 files**, **57 browser checks**, TypeScript/lint/build, zero-vulnerability audit and six-page worker-free built smoke pass. Native PostgreSQL 17.11 interruption/concurrency/current-state/schema rollback passed and the fresh cluster is stopped. Sequential 5,000-SKU samples: 350-byte limit receipt, 2,245-byte recommendation receipt, three repository RPCs; direct snapshot hydration remains ~21 MB. Overall acceptance is partial for the qualification limits above.

Implementation commits: `489b0c9`, `3bb513c`, `cde9fcc`, `725f353`, `a00ac82`; the following evidence commit records final portable reports and scripts. Check actual Git status/HEAD before continuing. Do not enable R3 or begin R3.3 by implication.

## Historical documentation handoff

Prepared **24 October 2026 (Asia/Calcutta)**. This session is documentation-only. **Do not begin R3.1/R3.2 in the handoff session.** The next session may continue the assignment below; production authorization boundaries remain in force.

## Verified repository snapshot

| Item | Inspection result |
|---|---|
| Repository | `E:/sellerboard` |
| Branch | `codex/repricer-refinement` |
| Verified development HEAD | `9b2779707572f4113200597f1afc0e445c8b572c` — matches the requested baseline |
| Initial tracked changes | None staged or unstaged |
| Existing untracked work | `.agents/` and `skills-lock.json`; preserved and excluded from this documentation commit |
| Instructions | No existing root, ancestor-drive-root or nested repository `AGENTS.md` found in the inspected tree; this handoff adds the root guide |
| Current phase | R2.5 qualified within isolated scope; R3 storage/edit foundation implemented but dormant; R3 incomplete |

This is the **pre-handoff development snapshot**, not a promise that HEAD will always equal that hash. The handoff commit is its documentation-only successor. Locate this document's commit with `git log -1 --format=%H -- docs/DEVELOPMENT_HANDOFF.md`; verify current `git status --short`, branch and HEAD at the start of the fresh session. The final handoff message supplies the actual documentation commit hash. After this commit, expected tracked changes are clean while the two existing untracked paths remain.

### Completed milestones in Git

| Commit | Verified milestone |
|---|---|
| `7056350` / `4d85496` | R1 input/approval integrity, reviewed costs and decision explanations |
| `a2198b9` | R1 verification and documented performance limits |
| `8c95729` | R2 batched projections and unchanged-row preservation |
| `e61d5ca` / `fc4915b` | R2 recovery lab, benchmark evidence and architecture handoff |
| `77ef2e0` | R2.5 migration, backup restore, rollback and concurrent-save qualification |
| `9b27797` | Dormant normalized R3 storage, bounded listing edits and verified evidence |

Read [R1](../SELLERPIECE_REPRICER_R1.md), [R2 architecture](../SELLERPIECE_R2_DISTRIBUTED_ARCHITECTURE.md), [R2.5 readiness](../SELLERPIECE_R2_5_DEPLOYMENT_READINESS.md) and [R3 status](../SELLERPIECE_REPRICER_R3.md) rather than rebuilding these milestones. Later target-contract sections describe intended work, not already implemented features.

## Application and database ownership

React/TypeScript/Vite UI calls Express/TypeScript APIs; shared domain modules perform financial/repricer/PPC calculations. Live mode uses Supabase Auth, server sessions, tenant memberships/RLS and server-only privileged operations. Fixture mode uses labeled synthetic local data. Main modules include public website/Auth/account settings; financial dashboard/orders/expenses/cashflow/reports; inventory; repricer/profiles; PPC; single/bulk/local/mass listing tools and media recovery; Research and optional AI; private platform administration. See [architecture](../ARCHITECTURE.md) and [schema](../DATABASE_SCHEMA.md). Historical names in older docs/package identifiers are not a rename assignment.

Last infrastructure verification is **23 October 2026**, recorded in [project evidence](../reports/r3-project-verification.json), not a fresh cloud audit performed by this handoff:

| Role / label | Project ID | Owner organization ID | Recorded region / PostgreSQL |
|---|---|---|---|
| Core, `reyo-image-host` | `owrztiubkhgfnsyiczzi` | `mtfbolnxgpzcckgsfucs` | Mumbai / `17.6.1.166` |
| SellerLayer development A | `cciccdynztlmujiudkcu` | `qqtqilrwtopzovnsgock` | Mumbai / `17.11.0.003` |
| SellerLayer development B | `cmveqcqjfhwlpcgwqhks` | `qqtqilrwtopzovnsgock` | Mumbai / `17.11.0.003` |

Development labels avoid copying personal account names; project/organization IDs identify the recorded ownership. Reverify access/identity before any remote mutation. Core remains authoritative for application/Auth/business data. The last read showed **24 deployed core migrations**, with neither R2 nor R3 applied. Dev A contains private R2/R2.5 qualification; Dev B contains private R2/R3 experiments, including `sellerpiece_r3_stage_v2`. These labs use synthetic data and are not production routes, replicas or fallback services. Do not copy production financial records/credentials into them.

Production was unchanged by the verified increment and is unchanged by this documentation-only handoff. No new live-state/cloud inspection is claimed. Amazon publishing, live repricing and PPC financial actions must remain disabled; AI remains optional with no paid calls authorized for the next repricer work.

## Implemented versus unfinished

| Area | Actual state |
|---|---|
| R2.5 | Exact R2 function migration qualified locally and in isolated staging; production deployment still needs explicit authorization, current verified backup and exact-version preflight |
| Normalized R3 storage | Implemented, dormant: header/configuration, records, input versions, archive, receipts, RLS/grants, activation/legacy fence and current-state rollback |
| Bounded listing-edit API | Implemented for `assignment`, `pauseListings`, `listingBounds`; default off; at most 100 distinct selected SKUs with exact versions |
| History storage API | `automation_v3_page` SQL cursor RPC implemented/tested; no integrated history HTTP/UI flow yet |
| UI capability/loading/receipt merge | Incomplete; current UI still expects a complete `Workspace` and refreshes live data after saves |
| Financial/recommendation/approval/PPC repositories | Not integrated into normalized persistence; engine/legacy paths still operate |
| Durable recommendation jobs | Not implemented; no new repricer worker/checkpoint acceptance |
| Cloud/full-application performance | Incomplete; current local repository and R2 cloud SQL timings are separate, limited evidence |

## Code map for the next agent

| Concern | Actual path / symbols |
|---|---|
| Shared Repricer/PPC UI | [AutomationWorkspace.tsx](../src/pages/AutomationWorkspace.tsx), `AutomationWorkspace`; [RepricerFinancialReview.tsx](../src/components/RepricerFinancialReview.tsx), `RepricerFinancialReview` for reviewed model editing |
| UI transport/state | [api.ts](../src/api.ts): `request`, `loadWorkspace`, `mutate`; [context.tsx](../src/context.tsx): `useWorkspaceState`/`save`, `WorkspaceProvider`, `useWorkspace` |
| App/API mounting | [app.ts](../server/app.ts): `createApp`; [live.ts](../server/live.ts): `liveRouter`, `/automation/actions`, `/automation/offers`, `/automation/v3/actions` mounted under `/api/live` |
| Auth and legacy loading | [supabase.ts](../server/supabase.ts): `authenticate`, `requireWriter`, `serviceClient`, `loadLiveWorkspace`, `readRows`; [sessions.ts](../server/sessions.ts) handles server sessions/same-origin checks |
| Legacy persistence | `loadLiveWorkspace` reads `automation_state`; `/automation/actions` and `/automation/offers` call `save_automation_state` and reload the workspace |
| R3 bounded repository | [automation-v3-repository.ts](../server/automation-v3-repository.ts): `listingEditRequest`, `selectedListings`, `executeListingEdit`, `saveListingEdit`, `EditContext`, `MutationReceipt` |
| Action validation/engine | [automation-validation.ts](../server/automation-validation.ts): `automationActionSchema`; [automation-engine.ts](../server/automation-engine.ts): `executeAutomation`, internal `validate`/`propose`/`apply`, action branches |
| State/model contracts | [automation-types.ts](../src/domain/automation-types.ts): `AutomationState`, `CostModel`, `Observation`, `Proposal`, `Execution`, `Approval`; [automation.ts](../src/domain/automation.ts): `defaultAutomation` |
| Financial safety | [repricer-financial.ts](../src/domain/repricer-financial.ts): `financialSchema`, `validateFinancial`, `contribution`, `financialFloor`; [repricer-integrity.ts](../src/domain/repricer-integrity.ts): `listingBinding`, `sameBinding`, `inputIntegrity` |
| Strategies and input evidence | [repricer.ts](../src/domain/repricer.ts): `reprice`, `costAt`, `isProtected`, `selectRule`, `changeGate`; [repricer-profiles.ts](../src/domain/repricer-profiles.ts): `latestObservation`, `sellerDate`, `velocityAt`, `effectiveBounds` |
| Observations/provider boundary | [amazon-automation.ts](../server/amazon-automation.ts): `readCompetitorOffers`; offers route in `live.ts`. Existing read adapter is not permission for live calls |
| Listing protection readers | [listing-protection.ts](../server/listing-protection.ts): `checkListingProtection` and other protection checks still read legacy `automation_state`; include these consumers in any authority-routing audit |
| PPC | [ppc.ts](../src/domain/ppc.ts): `selectedPpcRule`, `profitAcosLimit`, `ppcGate`, `optimizeBid`, `optimizeBudget`; shared engine and UI above |
| Listings/bulk/media | [listings.ts](../server/listings.ts), [listing-repository.ts](../server/listing-repository.ts), [listing-media.ts](../server/listing-media.ts), [bulk-repository.ts](../server/bulk-repository.ts), [bulk-worker.ts](../server/bulk-worker.ts) |
| Optional AI | [ai-engine.ts](../server/ai-engine.ts): `AiEngine`/`PostgresAiStore`; [ai-provider.ts](../server/ai-provider.ts) and [Research.tsx](../src/pages/Research.tsx); existing budget/accounting, no new paid smoke calls |

### Existing R3 contract: reuse it

`saveListingEdit` validates the strict envelope, replays a prior receipt before recomputation, reads `automation_v3_edit_context`, calls the existing R1 edit logic and sends changed selected assignments to `automation_v3_commit`. Client tenant/actor fields are not accepted; the route supplies authenticated identity. The receipt returns changed records, listing versions, generation and configuration version, **not a full Workspace**. Reuse its stable event/intent semantics on retry.

The context currently contains selected products/assignments, profiles and required velocity orders; it is not a full financial recommendation context. Limits fail closed: 100 selected listings, 1,100 profile/assignment records and 10,000 qualifying orders. SQL also bounds payloads/records and cursor pages (maximum 100). Enrollment preserves the existing UTC order-window upper bound plus seller-calendar velocity behavior.

Do not recreate activation/archive/CAS/receipt/history infrastructure. The first migration implements `activate_automation_v3`, `automation_v3_export`, `automation_v3_commit`, `automation_v3_page`, `deactivate_automation_v3` and private authorization, immutable/financial guards, legacy fence and input invalidation. The second adds edit-context/replay and the order index.

### Integration traps to preserve

- `mutate` currently returns `Workspace`; `save` replaces state and then reloads live data. Feeding it a compact receipt directly would break the UI. Normalized initial loading, patch merge and refresh handling are unfinished.
- Existing recommendations store/check the **global** automation revision; UI and approval branches compare it. Per-listing/configuration proposal provenance is future work. Removing stale checks is not integration.
- The legacy `model` action archives the previous model then replaces it without `financial`; `financialModel` derives expected revision from the current financial model. R3 forbids conflicting historical revision bodies. Resolve monotonic financial revision continuity deliberately when integrating these actions; do not weaken immutable-history guards.
- Global daily counts, latest cooldown/increase evidence, relevant orders/costs and protection state must remain exact or fail closed. Never truncate history silently to obtain a decision.
- Audit **all** legacy `automation_state` readers/writers, including listing protection, before activating application routing. An active normalized tenant cannot safely fall back to its stale canonical archive.
- Shared-header locking serializes normalized commits. Input invalidation also acquires tenant advisory locks before activation; installing the migration has inactive-tenant overhead not yet benchmarked. The API flag does not remove installed triggers.
- Reactivation after deactivation currently rejects; rollback retains normalized records/archive and materializes current state into legacy. Do not implement a shortcut that revives stale original JSON.

## Flags and migration boundaries

These are **repository defaults/gates**, not the contents of any private environment file:

| Setting | Verified meaning |
|---|---|
| `APP_MODE` | `.env.example` defaults to `fixture`; live mode uses authenticated APIs |
| `SELLERPIECE_R3_ENABLED` | Defaults false; route requires exact string `true`; no automatic tenant activation or UI integration |
| `AMAZON_AUTHORIZATION_VERIFIED` | Defaults false; provider authorization gate, not a statement that developer review is approved |
| `AMAZON_LISTINGS_WRITE_ENABLED` | Defaults false; preserve publishing prohibition even if credentials exist |
| `DISPATCH_SECRET` | Separate machine-dispatch protection; not permission to start workers or publish |

See [example configuration](../.env.example). Never copy private configuration into this document. Live repricer `apply` rejects actual execution outside allowed dry-run simulation; automatic live control mode is also rejected. Preserve those guards independently of environment flags.

| Artifact | Status / use |
|---|---|
| [R2 migration](../supabase/migrations/20261022121225_automation_projection_batching.sql) | Pending core deployment; qualified isolated function optimization |
| [R2 rollback](../supabase/rollback/automation_projection_batching.sql) | Function rollback only; recheck compatibility with any later ownership/fence changes |
| [R3 foundation migration](../supabase/migrations/20261023090829_automation_v3_incremental.sql) | Pending core deployment; additive normalized storage/guards/RPCs |
| [R3 repository migration](../supabase/migrations/20261023123534_automation_v3_repository.sql) | Pending core deployment; context/replay/order index |

No automatic migration/push/deployment is approved. Authorized production work later requires verified external backups and restoration, dependency/version/grant preflight, separate explicit authorization and a validated rollback plan. Source hash checks and synthetic lab backups are not current production backups. See [migration guidance](../DATABASE_MIGRATIONS.md), [deployment guidance](../DEPLOYMENT_GUIDE.md) and the phase-specific readiness reports.

## Verified tests, measurements and limits

Recorded on **23 October**, not rerun during this documentation-only handoff:

- Full suite: **366 tests / 52 files passed**; latest focused R3 database/repository/HTTP suite: **34 passed** after final assertions.
- Browser: **54 passed**, zero unexpected, flaky or skipped; approximately 310.5 seconds. Includes listing/media/bulk, R1 provenance, repricer/PPC, Auth screens, financial reports, responsive layouts and accessibility.
- TypeScript, build, lint and isolated built-app smoke passed; full dependency audit reported **0 known vulnerabilities**. Existing bundle-size advisories remain.
- Native PostgreSQL tests observed real lock waits, independent-table backup restore and current-data rollback. A terminated uncommitted backend left every public-table snapshot unchanged; fresh-process retry committed exactly one receipt/effect. This is connection/transaction failure, not power-loss durability or repricer-worker checkpoint qualification.
- Actual Dev B SQL verified persisted edits/versions/receipts and populated two-tenant RLS in an isolated schema. Managed Auth/session parity for R3 and overlapping cloud transactions are not established; session/authentication mocks/stubs must not be described as live Auth acceptance.
- Image tests passed unchanged. Earlier intermittent timeout has **unconfirmed cause**; no timeout increase or permanent fix is claimed. Investigate if it recurs.
- Local PGlite/HTTP harnesses measured 100/500/1,000/5,000 listings with clean/retained histories, bytes, CPU and sampled memory; they are not complete application HTTP, cloud REST, production capacity or repricing throughput. Initial overlapping observations remain retained separately. Current Dev A R2 SQL repeat at 5,000 showed 54.9% unchanged-save reduction on original-comparable data and 34.0% retained-history reduction; this is not an exact reproduction of the historical 43–51% range.

Canonical evidence: [test results](../TEST_RESULTS.md), [R3 verification manifest](../reports/r3-verification.json), [R2.5 verification](../reports/r25-verification.json), [native qualification](../reports/r3-native-qualification.json), [cloud qualification](../reports/r3-cloud-edit-qualification.json), [cloud timing repeat](../reports/r25-cloud-reproduction.json), [local edit timings](../reports/r3-edit-benchmark.json). Do not rewrite historical manifests merely because new documentation was added.

### Commands and fixtures for future implementation

From repository root:

```text
npm test -- --maxWorkers=1
npx vitest run tests/automation-v3-database.test.ts tests/automation-v3-repository.test.ts tests/automation-v3-http.test.ts --maxWorkers=1
npm run test:e2e
npx tsc --noEmit
npm run build
npm run lint
npm audit --json
```

[package.json](../package.json) is authoritative. `db:test` runs only `tests/database.test.ts`; it is not the full database/RLS set. [Playwright config](../playwright.config.ts) uses one worker and starts test API on 3002 and Vite on 5174. [Test server](../scripts/test-server.ts) resets isolated synthetic fixture files; do not point it at real data.

Key fixtures/tests: [R1 audit fixture](../tests/fixtures/repricer-audit.ts), [full prior-migration fixture](../tests/fixtures/r25-database.ts), [R2 fixture](../tests/fixtures/r2-database.ts), [R2.5 qualification](../tests/r25-qualification.test.ts), [R3 database](../tests/automation-v3-database.test.ts), [R3 repository](../tests/automation-v3-repository.test.ts), [R3 HTTP](../tests/automation-v3-http.test.ts), [R1 financial](../tests/repricer-financial-r1.test.ts), [R1 behavior](../tests/repricer-r1.test.ts), [PPC](../tests/ppc.test.ts), [image storage](../tests/listing-media.test.ts). Full-suite regression coverage includes other listing, bulk, Auth and financial tests.

Qualification/benchmark tools: [prepare R2.5 stage](../scripts/prepare-r25-stage.ts), [verify exported backup](../scripts/verify-r25-backup.ts), [prepare R3 stage](../scripts/prepare-r3-stage.ts), [native verification](../scripts/verify-r3-native.ts), [R2 local benchmark](../scripts/benchmark-r2-local.ts), [R3 edit benchmark](../scripts/benchmark-r3-edits.ts). Generated SQL lives in `benchmarks/r25/` and `benchmarks/r3/`. Stage generators write files; they do not authorize applying them. Native verification requires the ignored Windows PostgreSQL runtime/test cluster on loopback port 55439, validates its data directory and mutates synthetic databases. Do not rerun it blindly against other infrastructure.

**Safe startup:** [server/index.ts](../server/index.ts) calls `startBulkWorker` before serving. `npm start`/`npm run server` therefore start work, not just a passive web server. The previous built smoke used an ignored isolated helper mounting `createApp`/synthetic `FixtureStore`, static `dist` and SPA fallback on loopback 3001, excluding the worker entrypoint; [smoke script](../scripts/production-smoke.ts) targets that port. No permanent safe-helper source is committed. Recreate/inspect a safe helper if needed; do not assume ignored scratch or native runtime is portable to a fresh checkout. Prior temporary smoke/PostgreSQL servers were stopped; inspect current processes before starting/stopping anything.

## Next approved assignment: R3.1 + R3.2

This authorization records the user's next assignment, **not work begun in the handoff session**. Continue from this implementation; do not restart R3, redesign the three-project architecture unnecessarily, or recreate completed storage infrastructure.

### R3.1 — UI integration acceptance

1. In an authorized synthetic/staging environment, resolve normalized capability and initial authoritative state safely; leave unactivated/default-off tenants on the existing path. Never serve the archived canonical state as current for an active tenant.
2. Connect existing bounded listing edits, preserve stable intent/envelope across retry and merge compact receipts without an unnecessary full-workspace rewrite/reload. Keep exact selected listing/config versions, clear stale/conflict/failed-action handling and bounded selections; do not silently split an atomic request into partial batches.
3. Wire bounded cursor history and individual SKU inspection, with provenance/current-versus-historical prices, loading/error states, keyboard/mobile accessibility and existing design. Do not fetch thousands of unrelated history rows for one listing.
4. Prove reload/session persistence, own/foreign workspace boundaries, independent SKU edits, stale conflicts and retry behavior through browser → API → persisted records. Keep legacy/PPC/protection consumers consistent with the chosen authority.

### R3.2 — critical repricer repository acceptance

1. Add scoped financial models/history, relevant observations, recommendation generation and approval/rejection/rollback persistence with exact identity, financial and strategy revalidation. Preserve immutable explanations/approvals/audit and current-state recovery; resolve monotonic financial revision continuity.
2. Preserve current COGS, fee tiers, tax/revenue assumptions, required contribution, currency/marketplace, fresh competitor evidence, protection/enrollment, bounds, cooldowns, daily/movement limits, explicit manual approvals and emergency stop. All seven strategies must remain financially equivalent for equivalent inputs. Document/test deliberate revision semantics separately.
3. Use bounded/indexed contexts; include exact global counters/latest relevant evidence or fail closed, stable intent receipts, deterministic locks, CAS and atomic result/history/audit persistence. No unsafe multi-database writes or full-state fallback for activated tenants.
4. Add differential full-versus-scoped strategy/financial regressions, direct RLS/role tests for independent populated tenants, concurrent/stale/duplicate/interrupted-operation recovery with independently inspected records. Preserve existing PPC calculations and prove compatibility; normalized PPC integration is currently absent, not something to assume away.
5. Measure affected-record costs, query/transfer/write behavior, retained histories and request latency at required sizes, clearly labeling calculation/embedded/cloud/application measurements. Re-run full regressions/build/type/lint/audit/built smoke after implementation, update reports/evidence and commit verified increments.

Durable recommendation jobs and complete cloud/application performance qualification remain unfinished follow-on work; do not create autonomous workers or declare all of R3 complete merely by finishing UI edits. Identify remaining scope explicitly in the next handoff.

### Known limits and authorization gates

No missing credential is currently documented as blocking local R3.1/R3.2 engineering. Incomplete integration/tests are engineering tasks, not external-service blockers. Production activation/deployment/core migrations remain separately blocked by authorization, current recoverable backup/restore and exact-version/managed-Auth compatibility qualification. Development access/ownership must be reverified if remote experiments are needed.

Restrictions: Amazon only; no destructive reset or production-data changes; no unapproved deployment/cutover/core migration; no listing publishing, live price/PPC-spend changes or autonomous marketplace mutation workers; no paid AI calls; preserve optional AI, financial formulas, Auth/RLS, protected listings, approvals, emergency stop and existing evidence/uncommitted work. Keep the two labs isolated. **Stop after completing this handoff; begin the next assignment in a fresh coding session.**

## Handoff verification

Documentation validation checked 81 local Markdown references, 41 named source symbols, eight ancestor milestone commits and 42 existing evidence-manifest hash entries. All passed; the earlier incorrect financial-review component reference was corrected before committing. Staged diff review is restricted to this document and root `AGENTS.md`. No application tests, servers, workers, cloud mutations or migrations were run for this handoff; test numbers above remain the dated recorded baseline, not new executions. Existing implementation/evidence and unrelated untracked work are preserved.
