# SellerPiece AI engineering handoff

**As of 20 November 2026 (Asia/Calcutta).** This is the current source handoff for a new assistant. Read `AGENTS.md`, `docs/DEVELOPMENT_HANDOFF.md`, `production.md`, actual Git status, and relevant code/tests before editing. Older sections in those documents describe earlier states; use their dates and the current addenda rather than treating every statement as current.

## 1. Purpose and objective

SellerPiece is an independent **Amazon-only** seller platform with listing/research/bulk tools, inventory, financial analytics, cashflow/reports, a repricer, and PPC. The present engineering objective is trustworthy financial reporting, followed by managed authorization/Storage qualification and controlled first-seller readiness. **Production is not ready.** The verified R3 repricer foundation is dormant; target contracts and synthetic tests are not live marketplace authorization.

## 2. Repository, Git, and rollback

- Active source: `E:\Sellerpiece-staging-r3.4` (repository root). `E:\Sellerpiece-staging-r3.4\Sellerpiece-staging-r3.4` is an older nested copy, not the active build. It and `.repair-backup/` are untracked and must be preserved, not merged or cleaned blindly.
- Branch: `codex/fin01`. Recovered upstream history was `staging/r3.4` at `c8058b3fe718651863dd44d94685701768d141f9` from the private `ashishnotfound/Sellerpiece` repository. The November root source was captured without overwriting files as baseline commit `57a6353706ba39ed9840c37a5debb71d6d737c31` on `codex/fin01-baseline`. FIN-01 is commit `196095e83efbb8f1ebd194d10af1998876d57367` on `codex/fin01`. This handoff has its own later documentation commit; inspect `git log -3` for its exact ID. No branch was pushed during FIN-01.
- Source rollback point: baseline `57a6353`, or revert `196095e` on the FIN branch after reviewing dependent changes. For a future deployment, roll back the application build first; retain additive cost-provenance columns and revision audit. A database reversal needs a separately tested restore plan. No current Core backup/restore proof exists.
- At handoff creation, tracked files were clean; only the two unrelated untracked paths above appeared in `git status --short`. Recheck status after any new work. Stage explicit paths and review the staged diff; never reset or discard another task's work.

## 3. Architecture and important files

React/TypeScript/Vite frontend lives in `src/`; Express/TypeScript backend in `server/`; shared integer-minor-unit/BigInt finance, cashflow and repricer calculations in `src/domain/`. Supabase PostgreSQL/Auth/RLS is the live data plane. Explicit fixture mode uses synthetic local data. SQL migrations are in `supabase/migrations/`; unit/integration/browser tests are in `tests/`. `server/index.ts` starts a bulk worker, so do not run `npm start` or `npm run server` for a read-only smoke check. The worker-free Preview entry is `api/index.mjs`/`server/serverless.ts`.

Key paths: `server/sync.ts` (Amazon order import/COGS events), `server/amazon.ts` (SP-API client), `server/app.ts` and `server/live.ts` (API and mode/auth routing), `server/sessions.ts` and `server/platform-auth.ts` (session/identity), `server/supabase.ts` (persistence mapping), `src/domain/finance.ts` (ledger and cost applicability), `src/domain/reports.ts` (export model), dashboard/product/report components in `src/`, `server/bulk-worker.ts` plus `server/listing-media.ts` (security gates), and `server/automation-v3-repository.ts` plus `server/automation-v3-actions.ts` (dormant normalized R3 authority). `supabase/migrations/20261120130000_fin01_cost_provenance.sql` and `supabase/migrations/20261119182700_listing_media_bucket.sql` are the two recent **unapplied** migrations. See `ARCHITECTURE.md` for background, but its older sections are historical.

Core Supabase project `owrztiubkhgfnsyiczzi` is authoritative for application data/Auth. `cciccdynztlmujiudkcu` and `cmveqcqjfhwlpcgwqhks` are isolated SellerLayer development labs, not production replicas or failover. Verify project identity and ownership before any remote operation. Do not move production credentials or financial records into labs.

## 4. Implemented in the latest engineering assignment

FIN-01 was reproduced with five failing regression tests before the repair. `server/sync.ts` now writes configured COGS only for a positive applicable cost or an intentionally reviewed zero; repeat sync removes its own old unreviewed-zero estimate. Product/API validation requires explicit zero-cost confirmation. The additive migration records zero-cost reviewer/time and immutable same-date cost revisions. SKU, currency, and effective date govern cost selection, so variants and multipacks can differ. The read model can derive COGS for historical uncosted orders after a valid later-entered historical cost without rewriting source events or inventing cost. Dashboards and CSV/XLSX/PDF exports mark incomplete cost and withhold complete COGS/profit/margin/ROI claims. Original formulas, minor-unit precision, event identifiers and ledger audit trail remain. See `tests/fin01.test.ts` and `tests/database.test.ts` for regression coverage, including refunds and repeated sync.

The earlier November local repairs in the captured baseline include an actor-checked bulk eligibility RPC, a private listing-media bucket migration, safer browser API errors, ROAS display, overnight UTC repricer schedules, scoped sales velocity, and removal of a fixed 180-second order-page pause. These are source/local results, not a new managed deployment.

## 5. Current feature status and limits

| Area | State as of this handoff |
|---|---|
| FIN-01 source and fixture reporting | **Working locally**: current tests pass; no managed Core migration or live seller reconciliation. |
| Auth/session/tenant RLS | **Partial**: historical R3.4 synthetic managed two-tenant/hosted checks passed; current Core grants, revoked job actions and first owner use remain unverified. |
| Listing drafts/bulk/media | **Partial**: local flows and protections exist; provider publication stays off. SEC-01 job action and SEC-02 managed Storage/rollback gates remain. |
| Amazon consent/read sync | **Unverified externally**: implementation and mock tests exist; no separately authorized private SP-API read-only canary or source tie-out. |
| Inventory, cashflow and exports | **Partial**: fixture/hosted synthetic paths exist; real stock, settlement and accounting reconciliation are unverified. |
| Repricer/PPC | **Dormant or simulation only**: seven strategies and synthetic R3 history exist; autonomous/provider price writes, live listing publication and ad spend are disabled. |
| Protected Preview / public readiness | **Partial**: historical private Preview synthetic qualification passed; current deployment SHA and genuine owner signup/email/onboarding acceptance were not rechecked here. Public/production launch is not authorized. |

## 6. Open bugs, security risks, and debt

- **P0 security gates:** SEC-01 must prove authorization at bulk job claim and before feed reservation after writer revocation/demotion/suspension; direct RPC and cross-tenant access must be denied in managed tests. SEC-02 must prove private Storage policies, actual JWT behavior, signed URL expiry, limits, cleanup and rollback in a managed lab.
- **P0 data/recovery gates:** Current migration inventory, independently recoverable Core backup covering Auth/Storage, timed restore, migration/canary rollback, real owner first use, and read-only Amazon source reconciliation remain absent. FIN-01 is not production-qualified until these are addressed.
- Historical pre-FIN zero-cost events remain in audit history; repeated sync removes its own unreviewed estimate, while read-model derivation handles applicable later costs. Do not silently relabel historical zeros as reviewed. Migration ordering matters because application code reads the new provenance column.
- The historical R3.4 5,000-product first-screen latency regression remains unresolved. Historical image timeout intermittency has no confirmed cause. The 20 November dependency audit reported nine moderate findings in development tooling and zero in the production-only dependency graph; re-audit before making a current dependency claim.
- Live fee/tax/settlement parity, durable Amazon sync interruption recovery, hosted load, worker supervision, and complete multi-instance operation remain unverified. Do not treat local SQL round trips as internal query counts or sampled RSS as peak memory.

## 7. Migrations and deployment

`20261120130000_fin01_cost_provenance.sql` is additive and locally PGlite-tested; it has **not** been applied to a managed project. `20261119182700_listing_media_bucket.sql` is also unapplied and locally tested with a Storage stand-in; real Supabase Storage behavior is unqualified. No migration, Vercel deployment, production configuration, or marketplace data was changed in FIN-01 or this handoff update. The historic R3.4 protected Preview and its deployed source are described in `SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md` and `reports/r34-verification.json`; those dated checks do not prove that the current FIN branch is deployed. Before any authorized target change, verify exact project/version, grants/dependencies/migration ledger, backup outside the project, isolated restore and rollback/canary criteria. Apply an approved FIN migration before code that reads its column. Do not activate `SELLERPIECE_R3_ENABLED` or production tenants as a shortcut.

## 8. Verification, exact results, and gaps

The 20 November FIN-01 run recorded: new regression suite **5/5 failing before repair**, then expanded suite **7/7 passing**; focused finance/report/history/period tests **32/32 passed**; focused PGlite database plus FIN tests **50/50 passed**; full `npm test -- --maxWorkers=1` **530/530 passed across 78 files**, versus the prior local **522/522 across 77 files**. `npx tsc --noEmit`, `npm run lint`, and `npm run build` passed (build retained large-chunk warnings). `npm run test:e2e` passed **67/67** isolated fixture browser tests in about 6.4 minutes; the invalid-record case emitted its expected recoverable error. No managed Supabase/Auth/Storage, live SP-API/Amazon, Docker, Core restore, or production integration tests ran for FIN-01. See the dated command/results entry in `TEST_RESULTS.md`. This documentation-only update does not rerun those suites.

Historical R3.4 evidence (28 October) recorded 509 unit tests, 67 browser tests, synthetic managed Auth/REST and protected hosted checks, and a partial Dev B database restore. That is time-scoped evidence, not a current Core backup or a fresh acceptance run. `reports/r34-verification.json` and the R3.4 readiness report contain scope and limitations.

## 9. External integrations and permissions

Amazon SP-API, Supabase Auth/PostgREST/Storage, private Vercel Preview and optional AI integrations exist in source/configuration. Sellerboard was consulted read-only during the production investigation as a competitor benchmark, never as accounting authority. No live Amazon write, ad spend, listing publication, Sellerboard mutation, paid AI call, remote migration or deployment was authorized or performed in the latest assignment. Do not request secrets in chat or place them in Git, logs, screenshots, browser bundles or this file. Real seller access, Core database scope, migration application, owner first use and any external canary require their own explicit authorization and evidence. Historical approvals for synthetic tests or provider access do not transfer to current production activity.

## 10. Decisions and rejected approaches

- Recovered actual upstream history and captured the divergent root source as an explicit baseline. Rejected initializing unrelated history or blindly merging the older nested copy.
- Preserved unknown COGS as unknown and required provenance for true zero. Rejected defaulting missing cost to zero, automatic historical backfill, or treating every stored zero as reviewed.
- Added a narrow read-model completeness gate and effective-date selection around the existing financial engine. Rejected rewriting established formulas or mutating immutable source events to make dashboards appear complete.
- Added an additive migration and local regression coverage. Rejected applying SQL remotely or claiming live readiness without project identity, backup/restore and managed authorization evidence.
- Kept external marketplace operations read-only and R3/provider gates disabled. Rejected autonomous repricing, price writes, publication and spending during remediation.

## 11. Safety restrictions

Follow `AGENTS.md`: preserve tenant-derived identity, server-side permissions, RLS, service-only privileged RPCs, exact seller/SKU/ASIN/marketplace/currency binding, protected products, approval-time revalidation and emergency stop. Keep service credentials server-only. Never enable autonomous repricing, Amazon price writes, listing publication, PPC spending, experimental production workers, or paid AI tests from this handoff. Unactivated tenants keep legacy automation state; R3 normalized authority is default-off and rollback must materialize current normalized state if ever activated. No destructive migration reset or production cutover without separate authorization. Avoid `server/index.ts` for smoke tests because it starts the bulk worker; use isolated `createApp` plus synthetic `FixtureStore`.

## 12. Prioritized next tasks and dependencies

1. **Migration/recovery preflight:** inspect actual target identity, migration ledger/grants/RLS/Storage inventory, external recoverable backup and isolated timed restore. Establish safe rollback/canary criteria before any managed mutation.
2. **SEC-01 managed authorization:** with two independently populated synthetic tenants and real owner/writer/viewer/revoked JWTs, test tenant isolation, direct RPC denial, writer revocation before job claim and feed reservation, idempotent replay, stop/cancel and audit. Depends on authorized lab/preflight; keep provider gate off.
3. **SEC-02 managed Storage:** inspect and test private bucket/policies with both tenant JWTs, revoked access, ready metadata, MIME/size, direct list/upload/read/sign, signed URL expiry, cleanup and rollback on a restored lab snapshot. Depends on authorized lab/preflight.
4. **Owner first use and private Amazon read-only canary:** complete real signup/email/onboarding acceptance, then obtain separate approval for bounded SP-API token refresh/pagination/refund/repeat-sync/source tie-out. Do not use synthetic success as seller acceptance.
5. **Financial reconciliation and operational qualification:** resolve fee/tax/settlement discrepancies, sync checkpointing and large-catalog/hosted load; qualify monitoring, worker recovery, production backup/canary and support before any launch decision. Keep FIN-01 completeness warnings until source-backed costs are reviewed.

## 13. Reference map

- Current investigation/remediation and ordered gates: `production.md` (20 November addendum supersedes dated pre-repair findings); exact tests: `TEST_RESULTS.md`; development chronology: `docs/DEVELOPMENT_HANDOFF.md`.
- Repo guidance and safety: `AGENTS.md`, `AUTHENTICATION_GUIDE.md`, `SUPABASE_INTEGRATION.md`, `DATABASE_MIGRATIONS.md`, `SELLERPIECE_R2_5_DEPLOYMENT_READINESS.md`.
- FIN-01 code/evidence: `server/sync.ts`, `server/validation.ts`, `server/supabase.ts`, `src/domain/finance.ts`, `src/domain/periods.ts`, `src/domain/reports.ts`, `src/pages/Dashboard.tsx`, `tests/fin01.test.ts`, `tests/database.test.ts`, `supabase/migrations/20261120130000_fin01_cost_provenance.sql`.
- Security gaps: `server/bulk-worker.ts`, `server/listing-media.ts`, `tests/bulk-worker-auth.test.ts`, `supabase/migrations/20261015124032_platform_operations_foundation.sql`, `supabase/migrations/20261119182700_listing_media_bucket.sql`.
- Historical R3/R3.4 status and machine evidence: `SELLERPIECE_REPRICER_R3.md`, `SELLERPIECE_R3_1_R3_2.md`, `SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md`, `reports/r3-verification.json`, `reports/r31-verification.json`, `reports/r34-verification.json`. These are dated reports, not current production certification.

**Handoff update rule:** after every substantial engineering assignment, update this file to the observed final state with exact Git and test evidence, including failed/unavailable checks. Never include credentials, tokens or sensitive customer data.
