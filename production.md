# SellerPiece production investigation and engineering plan

## 20 November 2026 R4 + FIN integration addendum

The dedicated `codex/founder-mvp-integration` branch now merges R4 owner/Amazon resumable reads with FIN-01 and November repairs at merge commit `8786ae50889b11e5603c2c1ff8c5b49283d047f9` (R4 parent `be5ce1d`, FIN parent `011a4ff`). R4 inventory missing-flag behavior and FIN reviewed-zero provenance were reconciled in the unapplied FIN migration. A regression exposed the R4 SQL page importer emitting an unreviewed zero COGS; a FIN migration trigger prevents that write without changing historical source events. Settings logout now clears the selected workspace and returns to login after a failing browser regression. Local focused PGlite/FIN **57/57**, full unit **581/581 across 86 files**, existing browser **79/79**, new logout browser **1/1**, typecheck, lint and production build passed. These are local/synthetic checks; the deployed Preview still runs R4 SHA `921ed463`, and managed Dev B has neither the FIN nor media migration. No independently restored Dev B Auth/Storage backup, real owner browser acceptance or live Amazon India read exists. Follow `docs/FOUNDER_MVP_ROLLOUT.md` for the approval-gated Dev B backup, restore, migration, canary and rollback procedure. **Production readiness remains blocked.** No managed database, Vercel, Core, marketplace, or production data/configuration was modified.

## 20 November 2026 FIN-01 remediation addendum

**Status: local implementation verified, production not ready.** The investigation text below is retained as a dated snapshot. Its statements that this root lacks Git metadata and that the missing-COGS source defect remains unfixed described the workspace before this remediation.

**Source baseline.** The active application is the root `E:\Sellerpiece-staging-r3.4`; the nested `Sellerpiece-staging-r3.4/` is an older separate copy and was left untouched. The loose Git directory at `C:\Users\Reyoo\Documents\ChatGPT\sellerpiece\.git` had no commits. The private `ashishnotfound/Sellerpiece` `staging/r3.4` history was recovered locally at `c8058b3fe718651863dd44d94685701768d141f9`. All 873 tracked remote paths existed in the root; 17 differed and matched the documented local November repairs. No source was overwritten during recovery. A staged path and sensitive-pattern review excluded credentials, environment files, generated artifacts, the nested copy and `.repair-backup/`. The recovered root state is committed at `57a6353706ba39ed9840c37a5debb71d6d737c31` on local branch `codex/fin01-baseline`; remediation is on `codex/fin01`. Rollback source point: switch to that baseline commit or revert the FIN-01 commit on this branch. The nested copy and `.repair-backup/` remain untracked and untouched. No remote push occurred.

**FIN-01 implementation.** Order sync now emits configured COGS only when a cost row is positive or has explicit zero review; a repeat sync removes its own prior unreviewed zero estimate. A later effective-dated cost can populate a previously uncosted order estimate in the read model. Live analytics counts missing-cost order lines by exact product, currency and order date, and withholds gross/net profit, COGS, margin and ROI claims in dashboards and exports until those lines are costed. Historical zero rows remain unreviewed. Product cost edits require explicit zero confirmation; the additive, **unapplied** migration stores the reviewer and review time and records same-date cost revisions. SKU-specific cost rows keep single units and packs separate. Existing integer-minor-unit/BigInt formulas, event IDs, source fields and ledger events remain in place. No historical cost is fabricated.

**Verification:** Initial new FIN-01 suite: 5/5 failed before repair. Focused financial/report/history/period suite: 32/32 passed after repair; expanded FIN-01 suite: 7/7 passed. Final full unit suite: **530/530 across 78 files**, compared with the prior 522/522 across 77 files. TypeScript, lint, production build and fixture browser suite **67/67** passed on the final source. The additive SQL has not been tested in managed Supabase; local tests do not qualify it for Core or prove live SP-API reconciliation. Deploy the migration before deploying code that reads `zero_reviewed_at`, only after separately authorized backup/restore and migration preflight. Rollback should first revert the application build while retaining the additive columns and revision history; do not drop cost provenance or silently turn reviewed zeros into unknowns. A database reversal requires a separately tested restoration plan.

**Remaining P0 gates in dependency order:**

1. **Migration and recovery preflight:** verify exact target project/version, migration ledger, grants, RLS, dependencies, recoverable backup outside the project, Auth/Storage coverage and a timed restore in an isolated environment. Record row checks, rollback timing and canary criteria. No migration has been applied.
2. **SEC-01 managed authorization:** use two independently populated synthetic tenants and actual authenticated owner, writer, viewer and revoked-member JWTs. Assert direct `eligible_bulk_dispatch` and job claim are denied to non-service roles; queue a job under a writer, then revoke/suspend/demote before claim and before feed reservation. Check tenant-scoped selection, lease ownership, idempotent replay, stop/cancel and audit. Keep provider gates off; never submit a feed.
3. **SEC-02 managed Storage:** in an authorized development lab after backup and migration preflight, inspect bucket/policy inventory; test tenant A/B JWT upload, download, list, signed URL creation/expiry, MIME and size limits, revoked membership, ready-metadata requirement and server cleanup. Verify unauthorized direct Storage REST/RPC access and object non-disclosure. Exercise migration rollback on a restored lab snapshot, including policy/bucket dependencies and retained object handling. Do not promote listing publication.
4. **Owner and read-only Amazon qualification:** complete owner first use, then separately authorized private SP-API read-only canary for token refresh, pagination, repeat sync, refunds and source reconciliation. Current local tests do not prove these external paths.

No Amazon, Sellerboard, Supabase, Vercel, advertising or other production data/configuration was modified in this remediation. All marketplace activity stayed read-only; autonomous repricing, listing publication, price writes, PPC spending and experimental production workers remain disabled.

**Audit date:** 20 November 2026 (Asia/Calcutta). **Decision:** not ready for real seller production. This is a source, retained-evidence, and authorized read-only Sellerboard audit; no Amazon, Supabase, Sellerboard, or deployment data was changed.

## 1. Executive Summary

SellerPiece has a real React/Express application, Supabase tenant model, local fixture mode, financial ledger calculations, listing and bulk workflows, reports, cashflow, repricer/PPC simulation, and a protected private Preview. The strongest evidence is the R3.4 synthetic managed-Auth/REST and hosted qualification recorded in [the readiness report](SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md) and [machine evidence](reports/r34-verification.json). That evidence does **not** establish live Amazon synchronization, a completed owner signup, production backup, or authorization to turn on marketplace writes. Recent local repairs are documented in [test results](TEST_RESULTS.md); this workspace lacks Git metadata, so their commit identity and deployment status cannot be independently confirmed here.

The highest-risk source defect found in this audit is that order sync materializes absent COGS as zero and emits a zero estimated COGS event ([server/sync.ts](server/sync.ts), around lines 256 and 319–340). This can make incomplete product economics look like valid profit. Treat profit as incomplete until a reviewed SKU-specific cost model exists. The other launch gates are genuine owner first use, authorized private SP-API read-only qualification, managed Storage/RLS qualification of the new media migration, background-job recovery, and a current production backup/restore and canary plan.

A fresh dependency audit reports **nine moderate findings in development tooling** (minimatch/ESLint/TypeScript ESLint chain) and **zero in the production-only dependency graph**. This supersedes the older zero-vulnerability snapshot for the current local install; it is a scoped maintenance item, not evidence of an exploitable production route.

Sellerboard's most useful observed patterns are period comparisons with explicit bounds, product-level cost controls and missing-cost signals, inventory actions tied to sales velocity and lead time, and configurable accounting assumptions. Its numbers are a secondary benchmark, never an accounting authority. The connected account itself had missing/zero COGS in sampled rows, so its reported net profit is **not** evidence of true manufacturing profit.

## 2. Repository and Environment Baseline

| Item | Observed baseline |
|---|---|
| Workspace | `E:\Sellerpiece-staging-r3.4` contains the active root source and a nested `Sellerpiece-staging-r3.4/` copy. The nested copy was not edited or audited as the active build. |
| Git | Neither root nor nested copy has `.git`; `git status` and HEAD fail. No clean-tree, branch, commit, or staged-diff claim is possible. |
| Application | React/TypeScript/Vite `src/`; Express/TypeScript `server/`; shared `src/domain/`; versioned SQL in `supabase/migrations/`; Vitest/Playwright in `tests/`. |
| Modes | [server/app.ts](server/app.ts) uses `FixtureStore` by default and mounts `/api/fixture` only outside live mode. Live APIs use authenticated identity and Supabase. Fixture demonstrations are not live qualification. |
| Core database | The handoff identifies `owrztiubkhgfnsyiczzi` as authoritative. Two other Supabase projects are development labs, not replicas or failover. Project/version were not reverified remotely in this audit. |
| Hosting | R3.4 report records a protected private Vercel Preview and synthetic hosted tests. Current deployment SHA and configuration were not queried here. |
| Source authority | [Development handoff](docs/DEVELOPMENT_HANDOFF.md), [R3 status](SELLERPIECE_REPRICER_R3.md), [R3 verification](reports/r3-verification.json), [R3.4 readiness](SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md), and [test results](TEST_RESULTS.md). Historical reports are time-scoped evidence, not proof of today's runtime. |

## 3. Evidence, Access, and Audit Limitations

Evidence tiers used below: **S** = directly inspected source/schema; **T** = test executed in this audit; **R** = retained test/qualification report; **B** = authorized Sellerboard connector observation; **U** = unverified external/runtime behavior. File references are repository-relative and line numbers are approximate because Git metadata is absent. No private account identifiers, seller data, or financial amounts are reproduced.

Sellerboard connector discovery found read operations for account settings, dashboard periods/tables, products and cost details, inventory and history, alerts, expenses, PPC dashboards, reports, purchase orders and shipping profiles. Some tools can mutate or queue reports; this audit used only read operations. The connected login exposes one Amazon.in account in INR; Walmart/eBay are not connected and are out of scope. The connector does not expose Sellerboard's internal formulas or underlying Amazon source records. Accessible datasets show product and operational fields, but not a comprehensive audit of every UI state. The ambient open Sellerboard browser tab was not needed for data access.

No live Supabase, Amazon SP-API, Ads API, Docker, production restore, or SellerPiece hosted browser test was run here. Current Core migration inventory and production RLS state are therefore unverified. The nested repository copy may differ from root. The local source can show a defect or gate, but cannot prove a production deployment has the same code.

## 4. Sellerboard Research Findings

| Observed area | Read-only evidence and interpretation | Transferable principle |
|---|---|---|
| Dashboard periods | `dashboard_presets` returned today/yesterday, month-to-date/previous comparable span, prior month, quarter, finished-day tiles, and separate forecast presets. `dashboard_period` returned sales, orders, units, refunds, net profit, fees, tax, advertising, payout estimate, comparison deltas and a `product_cost` exclamation for the November-to-date window. Bounds resolve to inclusive **UTC days**; an India local midnight must not be passed as if it were a UTC day. | Show exact period/timezone, comparison basis, provisional state, and missing-input warnings together. Separate forecast from actual. |
| Profit definitions | `account_settings` exposed switches for VAT, recoverable tax, net-sales margin, oversold FIFO COGS, deferred refunds, returns, pick/pack, storage allocation and payout start date. These settings can change results. The exact aggregate formula and Amazon reconciliation were not available from the connector; mark them unverified. | Make assumptions visible and versioned, with source and effective date. |
| Product economics | `products` returns per-SKU Cost, cost period, accounting mode, VAT, fees, shipping profiles and margin. Sampled products had Cost `0` and the dashboard warned about product cost. This is an account configuration gap; it does not prove zero real manufacturing cost. `product_cost_details` was available but not needed for a catalog-wide conclusion. | Flag missing COGS explicitly; support effective-dated per-unit, variant and bundle inputs. |
| Inventory | `inventory` exposed on-hand, reserve categories, velocity, days left, reorder timing/quantity, lead-time inputs and account-level action-required summary. Some potential profit/stock-at-cost fields were zero alongside missing cost. The connector warns that reserved-stock definitions vary by view. | Trace inventory advice to stock, demand, lead times and cost completeness; label definitions. |
| PPC | `ppc_dashboard_period` exposed spend, clicks, impressions, ACOS, ROAS, TACOS and profit fields for a campaign-grouped period; this account's sampled period showed no ad activity. Tool availability does not prove automation performance or Sellerboard repricing. | Integrate ad spend into product economics only with attribution and freshness evidence. |
| Alerts | `alerts_statistics` returned zero recent alerts for the default 30-day window. Alert-setting and alert-list tools exist, but no triggered-alert workflow was observed. | Prioritize actionable, source-linked alerts; do not infer feature quality from a zero-alert account. |

No Sellerboard formula was reverse-engineered from displayed totals. No competitor layout, copy, branding or assets are proposed for reuse.

## 5. SellerPiece Architecture and Feature Inventory

| Layer/workflow | Source trace | Current assessment |
|---|---|---|
| Navigation and dashboards | [src/App.tsx](src/App.tsx) defines hash routes for dashboard, products, orders, advertising, repricer, PPC, inventory, returns, cashflow, reports, alerts, listings, bulk, settings and research. Dashboard has Tiles/Chart/P&L/Map/Trends views. | Broad implemented UI; individual controls need real-account acceptance. Historic `ledgerboard` branding remains visible; rebrand only as a deliberate product task. |
| API and mode selection | [server/app.ts](server/app.ts) assembles API routes, request observability, fixture endpoints and live routing. [server/live.ts](server/live.ts) requires writer permission for non-GET requests. | Real separation exists; full route-by-route auth/error review is still required before public launch. |
| Auth/tenant | [server/sessions.ts](server/sessions.ts), [server/platform-auth.ts](server/platform-auth.ts), and SQL membership/RLS policies in `supabase/migrations/` underpin sessions and tenant reads/writes. R3.4 reports populated two-tenant managed Auth/REST checks. | Verified in synthetic scope; current Core configuration and all privileged RPC grants remain a production preflight. |
| SP-API onboarding/sync | [server/live.ts](server/live.ts) owns the Amazon consent/callback routes; [server/amazon.ts](server/amazon.ts) and [server/sync.ts](server/sync.ts) own LWA exchange and read sync. Credentials use encrypted private storage. Orders are imported without buyer/recipient PII; rows use tenant-scoped upserts. | Code exists; real authorized founder connection, token refresh and end-to-end reconciliation unverified. |
| Financial engine | [src/domain/finance.ts](src/domain/finance.ts) deduplicates events by marketplace/source/id, replaces estimated components with actuals, uses integer minor units and BigInt totals, and separates estimated flags. `cost_history` and `financial_events` are defined in initial SQL. | Strong calculation foundation, but missing COGS is coerced to zero in order import. Operational profit must be gated on completeness. |
| Inventory/cashflow/reports | [src/domain/finance.ts](src/domain/finance.ts) forecasts reorder from stock/velocity/lead/safety; [src/domain/cashflow.ts](src/domain/cashflow.ts) and [src/domain/reports.ts](src/domain/reports.ts) support cash entries, settlements and exports. R3.4 hosted synthetic journeys covered product edits, cash replay and reports. | Partial until live stock/settlement synchronization and reconciliation are verified. |
| Listings/bulk/media | [server/listings.ts](server/listings.ts), [server/bulk-worker.ts](server/bulk-worker.ts), [server/listing-protection.ts](server/listing-protection.ts), [server/listing-media.ts](server/listing-media.ts). Local draft/client workflows and protected bulk validation exist. Live external writes are gated. | Partial; managed Storage migration and operational feed handling remain unqualified. |
| Repricer/PPC | [src/domain/repricer.ts](src/domain/repricer.ts), [src/domain/repricer-financial.ts](src/domain/repricer-financial.ts), `server/automation-v3-*`, `server/recommendation-*`. Seven strategies, review/protection/stop and dormant normalized/durable processing are documented in R3 reports. | Simulation and synthetic qualification only. R3/provider flags remain off; no live price or PPC spending permission. |
| Jobs/ops | `sync_jobs`, `private.worker_health`, durable recommendation jobs, and the explicit resident worker runner exist. [server/index.ts](server/index.ts) starts the bulk worker; [api/index.mjs](api/index.mjs) is worker-free Preview entry. | Operational supervision, multi-instance coordination and restart/soak still need qualification. |

Representative end-to-end traces: product cost edit: UI Products → live API → authenticated writer → product/cost-history SQL → response/UI (synthetic hosted test in R3.4); order sync: UI connection/sync → account/session auth → `syncSp` → SP-API → raw/orders/events upserts → dashboard aggregation (external leg unverified); bulk submission: UI draft/job → actor-scoped admission → `eligible_bulk_dispatch` → protection/preview → feed provider gate → result (live provider leg disabled). A present button or endpoint alone is never counted as a complete live workflow.

## 6. Sellerboard vs. SellerPiece Capability Matrix

Statuses describe **SellerPiece**, using WORKING, PARTIAL, BROKEN, MOCK, MISSING, UNVERIFIED and NOT APPLICABLE. WORKING means verified within the stated synthetic scope, not authorized production.

| Capability | Sellerboard evidence | SellerPiece evidence | Current status | Missing or broken | Recommended action | Priority |
|---|---|---|---|---|---|---|
| Period comparison | B: explicit today/month/prior ranges and deltas | S: dashboard/filter/period helpers; R: browser journeys | PARTIAL | Real-source freshness/reconciliation absent | Show precise dates, timezone, source state | P1 |
| Product profit | B: per-product costs, margin, missing-cost warning | S: ledger and cost history; S: missing cost `?? 0` | BROKEN | Unknown COGS presented as zero estimate | Preserve unknown, block complete-profit claim | P0 |
| Tax/fee assumptions | B: account settings affect results | S: event kinds and tax components | PARTIAL | Seller-specific GST/fee reconciliation unverified | Version assumptions; reconcile Amazon reports | P0 |
| Orders/refunds | B: dashboard counts and refund breakdowns | S: order import/financial events; R: synthetic tests | UNVERIFIED | Live pagination/settlement parity untested | Read-only founder qualification | P0 |
| Inventory action | B: velocity, days left, lead time, reorder | S: `forecast`; R: product edits | PARTIAL | Live stock and lead-time accuracy unverified | Source-linked reorder with confidence | P1 |
| Estimated payout/cashflow | B: payout estimate and payout setting | S: payout calculation/cash entries | PARTIAL | Bank/settlement reconciliation unverified | Keep estimate separate from received cash | P1 |
| PPC metrics | B: PPC dashboard fields, no activity in sample | S: advertising/PPC domains; R: tests | PARTIAL | Live ad attribution unverified | Import/reconcile, then improve workflows | P2 |
| Alerts | B: alert tools; no recent alerts | S: Alerts view; R: tests | UNVERIFIED | Real alert generation/delivery not established | Source-linked alerts after core sync | P2 |
| Listing drafts/bulk | B: not independently observed | S: drafts/bulk/protection; R: synthetic tests | PARTIAL | External write gate off; managed recovery incomplete | Preserve review, qualify storage/feeds | P1 |
| Repricer | B: no verified comparable feature | S/R: seven-strategy simulation, dormant R3 | PARTIAL | No live Amazon price-write authorization | Keep default-off; finish gates separately | P2 |
| Private Amazon connection | B: connected account observed | S: OAuth/LWA/sync; R: synthetic Auth | UNVERIFIED | Founder real authorization/read sync untested | Controlled read-only qualification | P0 |
| Public SaaS | B: no relevant access | R: protected Preview and synthetic tenants | PARTIAL | Owner first-use/public approval/support pending | Complete public application and launch gates | P0 |
| Other marketplaces | B: none connected | SellerPiece Amazon-only policy | NOT APPLICABLE | Outside scope | Do not add non-Amazon integrations | P3 |

## 7. Critical Defects and Production Blockers

**FIN-01 — verified source defect (P0):** [server/sync.ts](server/sync.ts) sets new `Product.cost` to `0` and defaults absent `cost_history` to `0`, then writes estimated configured-COGS events. This collapses *unknown* and *genuine free* costs. It can overstate profit, especially for printed sets and bundles. Existing zero-value database constraints and financial unit tests do not close this semantic gap. The repair must preserve historic sources/effective dates and not silently change established formulas.

**SEC-01 — prior concern partly repaired, production unverified (P0 gate):** [server/bulk-worker.ts](server/bulk-worker.ts) now calls service-only `eligible_bulk_dispatch`; [the SQL function](supabase/migrations/20261015124032_platform_operations_foundation.sql) checks `private.listing_writer(actor, tenant)` for queued/expired validate/poll jobs. [tests/bulk-worker-auth.test.ts](tests/bulk-worker-auth.test.ts) checks RPC selection. Recheck authorization at actual claim/external action, on revoked membership, and in managed populated tenants. It is inaccurate to call the old privilege issue fully unresolved or fully production-proven.

**DEF-01 — old fixed pause removed:** [server/sync.ts](server/sync.ts) now uses `Date.now() - 180000` as `lastUpdatedBefore` and contains no `pause(180000)` in the order page loop. [server/amazon.ts](server/amazon.ts) uses observed rate headers, `Retry-After`, bounded retry/backoff and jitter. [test results](TEST_RESULTS.md) report focused 19/19 after the page-pause removal. Verify real pagination, window overlap, interruption and throttling under approved read-only access.

**SEC-02 — local repair, managed gap:** [the new storage migration](supabase/migrations/20261119182700_listing_media_bucket.sql) creates a private size/type-restricted bucket and read policy; [server/listing-media.ts](server/listing-media.ts) uses that bucket. [test results](TEST_RESULTS.md) record a pre-repair failure and 42/42 isolated database tests after repair. Migration is reported unapplied; managed Storage, two actual tenant JWTs, signed URL expiration and object cleanup remain unverified. Never promote file upload or listing publication on isolated SQL tests alone.

**LAUNCH-01 — external/operational blocker:** [R3.4 readiness](SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md) records owner first-use acceptance pending; private SP-API real authorization and current production backup/restore are pending. Public app approval is separate from private seller authorization. Do not enable R3, providers, PPC spend, price writes or publishing as a workaround.

## 8. Financial Engine and Data-Correctness Requirements

Preserve the existing integer-minor-unit/BigInt, currency and component-key model in [src/domain/finance.ts](src/domain/finance.ts). Add **completeness state**, not a replacement profit formula: `unknown`, `estimated`, `reviewed`, `finalized` for each cost/source component. A genuine zero cost needs an explicit reviewed assertion, provenance and effective date; null/absent must stay unknown. Profit tiles and exports must surface incomplete COGS and withhold any “true profit” claim.

The future source model should record tenant, marketplace, seller, SKU/ASIN, variant or bundle revision, quantity, currency, cost component (material/print/packaging/labor/overhead/shipping), unit basis, effective-from/to, source, reviewer, revision and supersession history. A 24-poster set needs a BOM/quantity mapping; it cannot inherit a single-poster unit cost. Historical orders must use the applicable historical revision. Keep an audit trail when changing past estimates.

Reconciliation: ingest immutable source IDs for orders, refunds, fee/settlement transactions and ads; dedupe `(tenant, marketplace, source, ID)`; map event component keys; retain raw import checksum/status; compare order-level estimates to Amazon financial events and settlement lines by currency and period; report unmatched, delayed and corrected entries. Separate ordered gross sales, discounts/shipping revenue, refund and return condition, Amazon fees, Easy Ship, GST/TCS/TDS treatment, ad spend, COGS, other expenses and reimbursements. Explain seller-specific tax treatment through reviewed settings; do not invent fee/GST formulas. Display operational contribution profit, accounting profit, payout estimate and actual cash receipt separately. Pending/refund adjustments should revise the relevant component without double count. Forecasts must have a separate model and label.

## 9. Amazon SP-API Integration and Synchronization

[server/amazon.ts](server/amazon.ts) implements LWA code/refresh exchange, allowlisted regional hosts, timeout, retry-safe backoff, rate-limit header pacing and `Retry-After`. [server/sync.ts](server/sync.ts) uses tenant-scoped raw/order/event upserts; an order update window ends at least three minutes before current time. The current source does not prove that the founder has an approved private application, correct role grants, a valid seller authorization, or successful live read-only API calls. These are separate checks. Public seller onboarding requires its own Amazon application/authorization approval; private access cannot be generalized.

For the founder gate, verify application identity and requested roles in Amazon's official developer console, use existing server-side secure configuration, complete **private self-authorization** through the appropriate Amazon workflow, confirm refresh handling without logging tokens, then fetch a bounded read-only order and financial window. Amazon distinguishes private self-authorization from public seller OAuth authorization in its [developer onboarding guide](https://developer-docs.amazon.com/sp-api/docs/onboarding-overview); the code's consent/callback route does not establish that the founder's private workflow is complete. Check pagination token handling, overlapping windows, idempotency, source counts, cancellation and resume after partial failure, delayed transaction updates, 429/5xx, and timestamp/timezone semantics. Compare selected totals against Amazon source reports and settlements. No listing, price or Ads write calls are part of this gate. Recheck current Amazon official API documentation before implementing an API change.

## 10. Database, Authentication, and Multi-Tenant Security

The initial schema defines tenant-keyed orders, financial events, products, history, sync jobs, raw imports, reconciliations and audit logs with RLS and indexes ([initial migration](supabase/migrations/20261013082405_ledgerboard_initial.sql)). Credentials live in `private.credentials`; OAuth state is server/database-held. Membership is the authority for workspace switching and writes. Synthetic two-tenant managed Auth/REST tests in R3.4 are meaningful, but cannot substitute for current Core grant inventory, real JWT and Storage tests. The new media policy uses an operation-specific read check, consistent with [Supabase's Storage helper documentation](https://supabase.com/docs/guides/storage/schema/helper-functions); its actual managed deployment and behavior remain unverified. Audit every security-definer/invoker RPC's grants and `search_path`, including bulk/media/job functions. Derive tenant and actor from the verified session; reject submitted foreign workspace IDs. Test a viewer, revoked writer, independent populated tenants and direct REST/RPC calls. Keep secrets outside Git, logs and browser bundles.

Migrations must be additive and versioned. Before any Core change: reverify project identity/version, current migration ledger, grants/dependencies, independently recoverable backup and restore, bounded migration time, rollback/canary and monitoring. The current isolated R3 backup is not a production backup. R3 normalized authority and provider gates remain off until their separate qualification and authorization.

## 11. Background Workers, Reliability, and Recovery

The bulk interval worker is started by [server/index.ts](server/index.ts), so `npm start`/`npm run server` is unsafe as a read-only smoke command. The Preview entry is worker-free. Bulk uses eligibility admission, lease/CAS, bounded attempts, protection and external feed-intent reconciliation; recommendation jobs have durable leases/fencing/checkpoints in the dormant R3.3 path. R3.3.5 native tests cover process restart, retry, fairness and a two-minute idle sample, but hosted supervision, power-loss, long soak and multi-instance operation remain open. Keep provider gates off.

Production job acceptance requires: queued-to-claimed actor recheck, tenant isolation, lease expiry ownership, idempotent replay, partial external response classification, dead letter and operator retry, stop/cancel before commit, health alerts, bounded retention and a restart exercise. A crashed external submission must enter explicit reconciliation, never blind resubmit.

## 12. Performance and Infrastructure

Retained R3.4 local/browser and hosted metrics in [readiness](SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md) include a repeated 5,000-product first-screen regression and a 2.37 MB initial workspace payload; local assets and hosted 100-product tests have different workloads. These are sampled timings, not production throughput or peak memory. Test SQL plans for tenant/date/product filters, initial payload size, long-history pagination, dashboard aggregation and concurrent seller workloads before adding caches or services. Client SQL round trips are not internal query counts. Do not claim that dormant R3 edit speedups imply repricing throughput or cloud cost savings. Measure incremental cost before introducing a queue, distributed routing or new database.

## 13. Frontend, UX, and Design-System Improvements

Preserve the functioning navigation, tables, protected bulk editing, recovery flows and red-accent direction. Make the first screen answer: period/timezone, source freshness, profit completeness, sales/orders/refunds, estimated payout versus cash, and the next inventory exception. Put missing-cost and unreconciled-source counts beside profit, with drill-down to affected SKU and transaction. Use consistent loading/empty/error/disconnected states; verify keyboard navigation, visible focus, mobile tables, filters and export behavior. Clarify that fixture and simulated repricing values are synthetic. The broad nav in [src/App.tsx](src/App.tsx) can be grouped by seller task after actual owner testing; avoid visual replacement without evidence. Sellerboard informs the workflow, not the appearance.

## 14. Features to Add

Add a reviewed cost/BOM history with completeness indicators; source reconciliation and discrepancy queue; sync freshness and job health surfaces; authorized private SP-API read-only onboarding checklist; inventory advice tied to verified stock, demand and lead time; and operator recovery documentation. Add richer PPC attribution only after live read import is reliable. Each addition depends on existing tenant identity, finance engine and provider gates.

## 15. Features to Repair

Repair missing-cost coercion (FIN-01); qualify media bucket policies and cleanup (SEC-02); qualify actual bulk admission/claim under revoked membership (SEC-01); validate order sync resume/throttle/idempotency (DEF-01 follow-up); resolve large-catalog first-screen regression after profiling; and finish genuine owner signup/confirmation acceptance. Preserve historical test failure evidence and do not call the intermittent image timeout fixed without a cause.

## 16. Features to Remove, Consolidate, or Defer

Defer Amazon price writes, listing publication, autonomous repricing, PPC spending, paid AI, non-Amazon channels, cross-database routing and public billing implementation until the appropriate authorization and core-data gates. Consolidate duplicate UI explanations and report calculation labels only after confirming behavioral parity. Keep fixture mode clearly labeled. Do not delete legacy automation persistence: inactive tenants still use it, and activated R3 rollback must materialize current normalized state.

## 17. Prioritized Issue Register

Effort is a planning **estimate in engineering days**, excluding external approvals. Each row includes observed/expected state, impact, evidence, approach, dependencies, regression risk and verification. “Unknown” root cause means it has not been established.

| ID; priority/severity; estimate | Current → expected / impact | Evidence; root cause | Approach; dependencies; risk | Acceptance and required verification |
|---|---|---|---|---|
| FIN-01; P0/critical; 4–7d | Missing COGS becomes zero → unknown/reviewed; profit may overstate | S: `server/sync.ts:256,319–340`; verified null coercion | Add cost completeness/provenance and backfill/recompute policy; depends on schema review; risks historical report changes | Unit and API fixtures for missing/true-zero, variant/24-set, effective date, refunds; reconcile source report; no complete-profit claim with unknown COGS |
| SEC-01; P0/high gate; 2–4d | Bulk eligibility checks writer → every claim/action rechecks; cross-tenant risk | S: `server/bulk-worker.ts:265–302`; SQL eligibility function; T/R test; current Core unverified | Test actor revocation and foreign job with managed roles; preserve service-only grant; risk stalled queued jobs | Two populated tenants, direct RPC denial, revoked actor before claim and feed reservation; no unauthorized execution |
| SEC-02; P0/high gate; 2–4d | Private media migration local → managed tenant-safe Storage | S: `20261119182700_listing_media_bucket.sql`; R: 42/42 local; managed unknown | Apply only in authorized lab, inspect policies and cleanup; depends on migration preflight; risk inaccessible existing media | Separate tenant JWT upload/read/list/sign denial, size/MIME/expiry/cleanup tests, rollback verification |
| AUTH-01; P0/high; 2–5d plus owner | Synthetic signup passes → owner signup, email confirmation and first-use pass | R: R3.4 readiness Gate 4 pending; root cause external flow unverified | Execute owner guide in protected Preview; diagnose delivery/session only from evidence; risk account lockout | Owner independently completes signup, inbox confirmation, onboarding, reload/logout; record receipt |
| SP-01; P0/critical gate; 5–10d plus Amazon | OAuth/sync code exists → approved private read-only seller sync | S: `server/live.ts`, `amazon.ts`, `sync.ts`; no live proof | Verify app roles/private authorization, bounded read-only canary; depends on AUTH-01 and credentials; risk throttling/incorrect data | Token refresh, pagination, resume, duplicate retry, 429/5xx and Amazon-source count reconciliation pass |
| OPS-01; P0/high gate; 3–6d | Synthetic restore exists → current production restore/canary | R: R3.4 backup excludes full Auth/Storage; no current production backup | Inventory dependencies, capture secure backup, restore separately, rehearsal; depends on owner authorization; risk data exposure/downtime | Exact table/row checks, Auth/Storage coverage, rollback timing and canary signoff documented |
| FIN-02; P1/high; 7–12d | Ledger estimates exist → reconciled financial dashboard | S: `src/domain/finance.ts`, events schema; no live settlement parity | Build immutable discrepancy workflow using existing ledger; depends FIN-01/SP-01; risk double counting | Order/refund/fee/settlement fixtures, currency/timezone checks, source report tie-out and unresolved queue |
| SYNC-01; P1/high; 4–8d | Three-minute bound and retry exist → resumable, paced live import | S: `server/sync.ts`, `amazon.ts`; R: 19/19 focused; live unverified | Persist window/page checkpoint and replay rules if current path lacks them; depends SP-01; risk duplicate/missed orders | Interrupted-page recovery, overlapping windows, updated orders, 429, latency and count tests |
| INV-01; P1/medium; 4–7d | Stock forecast exists → source-linked reorder advice | S: `src/domain/finance.ts`; B: inventory inputs | Verify inventory sync and expose inputs/freshness; depends SP-01; risk bad reorder decisions | SKU stock/velocity/lead-time scenarios, stale-source warning, no false profit-at-risk with missing cost |
| PERF-01; P1/medium; 2–4d | 5,000-product first-screen regression retained → measured target | R: R3.4 timings/payload; root cause unknown | Profile network/SQL/render separately, then smallest fix; depends stable benchmark; risk UX regression | Repeat same harness/order with retained histories; publish raw timings and payloads |
| UX-01; P2/medium; 3–6d | Broad dashboard/nav → clear exceptions and drill-downs | S: `src/App.tsx`; B: period/cost/inventory patterns | Add source/freshness/completeness states after FIN-02; risk clutter | Owner task walkthrough, mobile/keyboard/a11y, empty/error/reconnect E2E |
| PPC-01; P2/medium; 5–10d | PPC views/simulation → trustworthy read-only attribution | S: PPC domains; B: PPC fields, no sampled activity | Reconcile Ads spend/product attribution after FIN-02; risk spending implications | Read-only Ads fixtures, attribution window, null spend and currency tests; spend gates remain off |
| DEP-01; P2/medium; 1–2d | Local audit has nine moderate dev-tool findings → reviewed updates | T: `npm audit --json` and `npm audit --omit=dev --json`; transitive minimatch/ESLint chain | Update compatible lint packages in a separate code task; risk lint rule drift | Re-run full/production audits, lint, typecheck and tests; document changed rule output |

## 18. Phased Implementation Roadmap

| Phase | Entry | Exit and independent deliverable |
|---|---|
| A — security/core | Current source and retained evidence understood | FIN-01 fixed with regression; SEC-01/SEC-02 managed authorization checks; migration/rollback rehearsal; no provider writes |
| B — founder private Amazon | A passes; owner private app/roles verified | AUTH-01 owner first-use accepted; SP-01 bounded read-only sync and source counts pass; token handling documented |
| C — financial correctness | Read-only source data and cost model available | FIN-02 cost histories, refunds, fees, tax assumptions, settlements and payouts reconcile with Amazon; incomplete data visibly withheld |
| D — operations | Reconciled source data | SYNC-01 recovery and INV-01 stock advice pass; reports/listings/bulk/media complete real-account read or guarded review journeys |
| E — controlled public SaaS | Private workflow stable; current backup/restore and support ready | Public Amazon authorization/roles, tenant/RLS matrix, onboarding/delivery, monitoring, retention, incident/rollback and controlled seller canary pass; separate launch approval |
| F — differentiation | Customer value and support capacity measured | UX/PPC/advanced automation prioritize measured seller needs; provider-write gates remain separately authorized |

Phases are gates, not calendar promises. No source or synthetic test can confer Amazon public app approval. Production price changes, publication and PPC spend are separate future decisions.

## 19. Testing Strategy and Acceptance Criteria

Executed in this audit: focused 36/36, full local unit suite 522/522, and the dependency audits recorded below. Retained historical 19 November evidence reports lint/typecheck/build passing and 67 E2E passes, but those checks were **not** rerun here. The R3.4 report records 509/509 and 67 browser tests in its earlier exact scope. Do not combine counts or present old runs as current.

Required gates: unit tests for all financial/cost/rounding/currency cases; API contract and permission tests for every mutation; actual two-tenant RLS/Storage/RPC tests; Amazon 429/5xx/expiry/pagination/cursor fault simulations; source-report financial reconciliation fixtures; job crash/retry/fence/stop tests; migration up/down/restore; critical E2E signup→connect→sync→review→export and logout; keyboard/mobile/accessibility checks; measured 100/1,000/5,000/7,500-product load with raw before/after values; worker-free built smoke; deployment protection and rollback smoke. Preserve existing image assertion/timeouts; investigate any intermittent failure rather than broadening tolerance. No external write qualification without explicit scope.

## 20. Production Launch Checklist

- [ ] Genuine owner private Preview signup, email delivery/confirmation and onboarding accepted.
- [ ] Correct authoritative Supabase project/version/grants and production migration ledger verified.
- [ ] Current production backup separately restored, including Auth and Storage dependencies; canary/rollback signed off.
- [ ] FIN-01 missing-cost semantics repaired; profit and exports display source/completeness.
- [ ] Authorized private SP-API read-only sync, token refresh, retries and reconciliation pass.
- [ ] Independent populated tenants, viewer/revoked actor and direct RLS/RPC/Storage denial pass.
- [ ] Bulk/job supervision, dead letter, stop, monitoring and recovery drills pass.
- [ ] Public Amazon application requirements met before independent seller onboarding.
- [ ] Hosted load, support, retention, privacy, incident response and deployment smoke accepted.
- [ ] Marketplace price/listing writes and PPC spending remain disabled until separately approved and qualified.

## 21. Known Unknowns and External Dependencies

Current deployed code SHA, Core migration/grant state, live Amazon app approval/roles, founder authorization, owner email delivery, real settlement reconciliation, managed listing-media policies, hosted large-catalog and multi-instance loads, production backup/restore and full Auth/Storage recovery are unknown here. Sellerboard's exact fee/profit formula and any repricer workflow were not exposed by the read-only observations. Connected Sellerboard data had missing cost and no sampled PPC activity, limiting comparison. Official Amazon/Supabase API details need fresh source review at implementation time; this document does not certify legal/tax treatment.

## 22. Recommended Next Engineering Actions

1. Reproduce FIN-01 with a missing-cost order fixture, implement explicit unknown/reviewed COGS and an honest dashboard/export warning, then run financial regressions.
2. Qualify SEC-01 and SEC-02 with managed synthetic two-tenant JWT/RPC/Storage tests in an authorized lab, preserving default-off and production isolation.
3. Complete actual owner signup/email-confirmation acceptance on the protected Preview and record the outcome.
4. Verify Amazon private application roles and run a bounded, authorized read-only SP-API sync with pagination/retry/reconciliation evidence.
5. Build the order/settlement financial discrepancy workflow and secure current production backup/restore/canary plan before any Core migration or public seller access.

### Audit verification record

`production.md` is the only intended file change. Git status/staged diff cannot be reviewed because `.git` is absent in both supplied copies. Focused local command `npx vitest run tests/amazon.test.ts tests/finance.test.ts tests/bulk-worker-auth.test.ts tests/listing-media.test.ts --maxWorkers=1` passed **36/36 tests across four files** (15.30 s). Full local `npm test -- --maxWorkers=1` passed **522/522 tests across 77 files** (173.71 s). `npm audit --json`: nine moderate, zero high/critical (exit 1); `npm audit --omit=dev --json`: zero vulnerabilities (exit 0). No secrets, seller identifiers, raw product names or account totals are included here.
