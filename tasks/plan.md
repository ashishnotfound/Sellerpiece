# SellerPiece research and listings implementation plan

## Phase 3B extension — 21 October 2026

Core implementation is committed as `62de5eb` (durable intake/private media/contracts/security) and `5b74e82` (editor/recovery/optional AI/browser coverage). See SELLERPIECE_PHASE3B.md for final acceptance boundaries. Cloud migrations and private Storage are applied/verified; live seller/PTD acceptance and deployment remain unverified. Final regression evidence is recorded in TEST_RESULTS.md.

Extend the existing local editor, listing forms, schema validator, protected-listing checks and durable bulk repository. Preserve all earlier incomplete milestones below. No production deployment, inference spend or Amazon publishing is authorized by this implementation.

1. Manual contracts: shared attributes with explicit overrides, row creation/duplication/reorder, consistent detailed/spreadsheet values and preliminary validation. Verify inheritance/undo/families in focused tests.
2. Local assets: versioned IndexedDB blob store, bounded PNG/JPEG validation, lazy previews, ordering/replacement and portable bounded export/import. Verify refresh/storage failures/account isolation without listing-data server writes.
3. Mass Submit: explicit confirmation creates a tenant-owned durable intake. Bounded row chunks and content-addressed image uploads, immutable manifest/checkpoints, actual schema/protection validation and idempotent per-row draft saves. Private image access, partial errors, retry/recovery and abandoned-asset cleanup. Verify API/database tests before UI integration.
4. Existing single listing: reusable complete structured attribute fields with raw category-specific schema editing; real image handling and saved revision support. Preserve existing APIs and Amazon gates.
5. Optional assistance: extend existing budgeted engine with stateless result handling; no Research session/result persistence for unsubmitted draft facts. Explicit consent and field-by-field approval; no live charge during regression.
6. Acceptance: existing complete suite, real fixture end-to-end single and 10/50/100 batches with images, measured 500 workload, refresh/interruption/duplicate recovery, build/lint/security inspection. Additive migration only, actual cloud verification when available. Document partial/unverified external acceptance honestly.

Dependencies follow this order; each slice gets focused failing tests first and a verified commit. Detailed task tracking is appended to tasks/todo.md. Maximum batch 500 for the new creation flow; legacy imports retain their existing limits. Image upload bound 5 MiB each, max 9 per listing; upload one image at a time and metadata chunks of 20. No public image bucket and no arbitrary remote fetching. Shared changes preserve explicit per-row overrides. Local drafts stay retained after durable acceptance.

15 October 2026. Repository: E:/sellerboard. The brief calls the product SellerPiece; the current application shell remains Ledgerboard and public Auth uses SellerLayer. Extend the existing application without renaming infrastructure, replacing authentication, or rebuilding analytics. No live Amazon action is authorized by merely opening these tools.

## Existing architecture assessment

React 19/TypeScript/Vite renders hash-routed workspace pages in src/App.tsx with shared tables, forms, modals and responsive styling. Public pages and encrypted cookie authentication live separately in src/main.tsx and server/sessions.ts. Express serves authenticated APIs and built assets. server/supabase.ts verifies real, email-confirmed sessions and RLS memberships, derives tenant selection and checks owner/admin writes. Forty existing public tables, fourteen migrations, ordered PGlite tests and existing Auth/RLS tests cover analytics, orders, inventory, imports, cash, reports, repricing and PPC. Financial calculations use integer minor units and must remain unchanged.

server/amazon.ts already supplies marketplace/region mapping, OAuth token exchange, bounded retries and request timing. server/sync.ts retrieves encrypted, tenant-scoped credentials; currently one SP connection per tenant is supported. Amazon India is EU endpoint A21TJRUUN4KGV. server/amazon-automation.ts supports nonpersistent listing validation previews; real price/bid/budget execution is prohibited. Reuse these boundaries, not a second credential system. Existing jobs run in-process and are not durable workers. No application AI chat/provider, research database, listing drafts, PTD registry, media library or A+ editor exists. Supabase Gmail templates are separate from this work; password recovery still awaits user completion.

## Feature gap and source matrix

| Requirement                             | Current capability            | Implementation/dependency                                                                                                                                                                      |
| --------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Listing drafts, revisions, copy, review | None                          | Phase 1: persistent drafts, optimistic versions, history, duplicate/export and local review                                                                                                    |
| Dynamic product-type attributes         | None                          | Phase 1: authorized Product Type Definitions retrieval, checksum verification, seller/market-specific cache, JSON Schema 2019-09 validation with Amazon vocabulary                             |
| Single-item preview/submission/status   | Price preview only            | Phase 1: reusable Listings Items adapter, explicit permission gate, durable submission intent, distinguish accepted/processing from live; live proof blocked by developer/seller authorization |
| Bulk workbook and JSON feeds            | JSON financial imports only   | Phase 2: isolated listing importer, mapping, 1,000-row test, variations, jobs, feed reports, idempotent failed-only retry                                                                      |
| Product finder and keyword intelligence | Own catalog/Ads only          | Phase 3: licensed providers or authorized reports, provenance and freshness; no invented volume/sales/rank data                                                                                |
| Launchpad and shared libraries          | None                          | Phase 3: tenant research sessions, product/keyword lists, facts and cross-tool IDs                                                                                                             |
| Analyzer, optimizer, index diagnostics  | None                          | Phase 4: measured coverage and schema checks first; indexing/ranking require explicit provider methods                                                                                         |
| A+ content and audience                 | None                          | Phase 5: Amazon A+ roles, seller brand eligibility, documented modules; private experiment drafts before panel integration                                                                     |
| AI copy/chat and Autopilot              | None                          | Phase 6: configured model/provider, fact provenance, controlled typed actions and worker permissions; Autopilot off                                                                            |
| Protection                              | Existing repricer protections | Reuse server-side SKU/ASIN/group/category/all matching; add family scope without bypassing existing protections                                                                                |

## Verified official references and constraints

- Amazon lifecycle and interoperable Listings/JSON feeds: https://developer-docs.amazon/sp-api/docs/manage-product-listings-guide
- Workflow sequencing: https://developer-docs.amazon/sp-api/docs/building-listings-management-workflows-guide
- Product Listing role and nonpersistent VALIDATION_PREVIEW: https://developer-docs.amazon/sp-api/lang-en_en/docs/preview-errors-before-creating-a-listing
- PTD seller/market requirements: https://developer-docs.amazon/sp-api/lang-en_EN/reference/getdefinitionsproducttype
- Amazon JSON Schema 2019-09 vocabulary includes selectors, min/maxUniqueItems and min/maxUtf8ByteLength: https://developer-docs.amazon/sp-api/lang-us/docs/product-type-definition-meta-schema
- A+ createContentDocument: https://developer-docs.amazon/sp-api/reference/createcontentdocument ; brand eligibility and module schemas still require specific verification before Phase 5.
- Legacy listing XML/flat-file feeds were removed on 31 July 2025: https://developer-docs.amazon/sp-api/changelog/update-removal-date-of-feeds-api-support-for-xml-and-flat-file-listings-feeds-changed-to-july-31-2025-1
- Helium 10 now combines Magnet into Cerebro: https://kb.helium10.com/hc/en-us/articles/44289687010715-Where-Did-the-Magnet-Articles-Go
- Listing Builder combines facts, keyword banks and editable generation: https://kb.helium10.com/hc/en-us/articles/4407213995419-Listing-Builder-Keyword-Research-Revamped-AI-Listing-Generation
- Ajv uses a dedicated 2019 export: https://ajv.js.org/guide/schema-language

SP-API does not supply arbitrary competitor keyword search volume or estimated monthly unit sales. Interactive installed connectors are not automatically licensed server-side SaaS providers. No paid account, customer panel, publishing call or scraping is assumed. Plan further provider coverage/terms before Phase 3. Publishing, sync and sponsored financial actions retain their existing independent gates.

## Database and API plan

Add tenant-owned listing_drafts, listing_revisions, listing_definitions and listing_submissions. Reuse tenants, memberships, credentials, audit_logs and account/session RLS. Definitions retain seller identity, marketplace, product type, requirements, checksum, collection timestamp, version and actual schema. Draft saves atomically increment revision, preserve history and audit. Service-only RPCs verify the actor's current writer role and active account; authenticated clients may only read their own tenant. Submissions bind an immutable draft revision and request ID, persist intent before provider execution and record ambiguous outcomes without blind resend. Pagination/search and bounded histories avoid loading complete catalogs.

Use /api/listings with live authentication or explicitly local-only fixture persistence. Public live demo stays read-only. Tenant IDs/actor IDs never come from request bodies. UI forms show unknown Amazon attributes as unknown until PTD is retrieved; user notes/copy are draft facts, not fabricated Amazon validation. Never execute JavaScript formulas or follow user-supplied schema URLs. Signed schema downloads only come from the trusted provider response, with HTTPS AWS host restrictions, redirect denial, checksum/size/time limits and disabled remote JSON Schema references.

## Incremental execution

1. Establish typed draft/schema/result contracts and tests for conditional requirements, UTF-8 limits, selector uniqueness, provenance and safe links.
2. Implement database migration and transactional draft/revision repository. Test two-tenant denial, viewer denial, stale writes, duplicate SKU handling and persistence.
3. Add PTD and Listings adapter with real endpoint contracts, safe checksum download, preview-only mode, status reads and publishing disabled by default. Unit tests use explicitly synthetic contract fixtures, never presented as live data.
4. Add Listing Manager and Create Listing flows: persisted draft create/edit/duplicate/archive, metadata/copy/attributes/review, dynamic schema fields, validation messages, version history, export, provider connection requirements and truthful submission status.
5. Run focused checks, all baseline tests/build/lint and desktop/mobile browser tests. Apply only additive migration to the existing project and run security advisors. No old source, Auth users or business tables are reset.
6. Record what actually works, commit tested changes and keep external live acceptance pending until authorized seller credentials/roles exist. Continue later phases from tasks/todo.md; do not claim complete suite parity.

## Threat model and acceptance

Protect seller credentials, draft intellectual property and the live catalog. Test forged tenant selection, direct RLS writes, viewer writes, forged revisions/schema IDs, prototype keys, oversized payloads, malformed JSON, SSRF/checksum errors, protected SKU/ASIN/family attempts, duplicate requests and ambiguous provider timeouts. Recheck ownership/protection/validation immediately before provider calls. Live publishing requires explicit runtime enablement, verified authorization and a manual confirmation of the exact SKU/revision. Accepted provider responses never imply buyability.

Starting baseline: 148 automated checks, 25 browser tests, build and lint pass. Preserve existing financial and automation behavior. Any intentional sidebar snapshot change requires visual review; do not weaken thresholds or tests. New UI must have accessible labels, errors, keyboard support, no horizontal overflow and useful disconnected states. Live Amazon retrieval/publish acceptance remains blocked until independently verified Product Listing roles, seller consent and credentials are supplied.

## Phase 2 architecture and milestones — 15 October 2026

Extend `/api/bulk-listings`, the existing authentication and the Phase 1 listing contracts. Keep the current visual system. India remains the initial import default. No financial engine changes or live Amazon requests are needed for offline acceptance.

1. Secure XLSX/CSV/SellerPiece JSON imports: 8 MiB files, at most 5,000 rows/200 columns, bounded ZIP expansion, formulas/macros/external-workbook links rejected; source bytes/checksum retained privately.
2. Add tenant-scoped bulk jobs, original files, mapping/preset templates and submission reservations. Optimistic revisions and bounded undo snapshots protect edits. Job list queries project summaries; row pages contain at most 50 records.
3. Schema-derived confirmed mappings, seller-provided autofill, paged editable grid, paste, replacement, family assembly and validation. Reuse immutable PTD records and canonical protection checks; do not infer compliance facts.
4. Durable queued validation/submission/poll tasks with compare-and-swap leases and bounded recovery. Restarted uncertain external operations require reconciliation. SKU reservations prevent overlapping jobs. Persist intent before non-idempotent createFeed; no blind resend.
5. JSON_LISTINGS_FEED generation, authorized new-SKU submission only, report parsing and explicit failed-item review. Existing-SKU updates remain a separate unavailable authorization workflow. AI provider integration is disabled and represented honestly.
6. Verify import/validation at 100/500/1,000 rows; isolated browser workflow, permissions/RLS, regressions, build/lint, additive migration and rollback-only cloud verification. Commit tested milestones and report actual evidence.

Official feed workflow: https://developer-docs.amazon/sp-api/docs/submit-a-feed . Current RLS grant/policy guidance: https://supabase.com/docs/guides/database/postgres/row-level-security . Supabase changelog reviewed; the November TLS cipher change does not affect this Node runtime. No project reset, user deletion, credential changes or remote listing writes are authorized by this phase.

## Phase 3C — 22 October 2026

1. Verify 249-check baseline and actual authenticated Supabase acceptance in isolated retained test workspaces.
2. Build reusable bounded schema forms over existing validation, shared/single/row attribute contracts; retain advanced JSON and fail-closed final validation.
3. Exercise representative PNG/JPEG workloads, recovery and tenant isolation; preserve publishing/AI gates.
4. Run regression/browser/build/lint/security checks, document external gaps and commit a tested functional slice.
# Phase R1 implementation increment — 22 October 2026

The existing listing milestones below remain unchanged. This increment implements the user-approved R1 brief after audit commit 982396b.

1. Add versioned, explicit financial components and identity contracts; test unknown/zero, freshness and generic fee-tier math before integration.
2. Integrate structured HOLDs, identity/coverage checks, safe recovery and approval revalidation; preserve seven strategies and all live-write refusals.
3. Add seller review and decision explanations using existing UI patterns. Preserve old JSON records and append prior reviewed model versions; no destructive migration.
4. Run focused and complete regressions, browser flows, type/build/lint and isolated 10–5,000-SKU benchmarks. Document limitations and commit verified increments.

Financial decisions use BigInt minor units, reviewed generic schedules (no invented Amazon rates), explicit tax/revenue basis and versioned evidence. Existing incomplete models hold until reviewed. Source-of-truth financial accounting remains unchanged. New JSON fields are additive and preserve historical arrays; no production reset or worker activation.

## Phase R2 — measured database architecture, 22 October 2026

Authorized project set: existing `owrztiubkhgfnsyiczzi`, development projects `cciccdynztlmujiudkcu` and `cmveqcqjfhwlpcgwqhks`. Initial access denial was resolved by connecting the SellerLayer account. Both development projects are healthy/empty of application data, Mumbai, PostgreSQL 17.11, organization `qqtqilrwtopzovnsgock`. Do not substitute other projects. Private synthetic lab schemas are authorized for actual cloud comparisons; application authority stays in core until measurements and recovery/security evidence justify a split.

1. Record read-only project identity/resource/advisor and current SQL/load-path evidence; verify R1 baseline.
2. Benchmark the unchanged canonical-state/projection transaction against a set-based, change-only single-database implementation in isolated Postgres. Keep improvements only when repeated measurements exceed noise; preserve writer authorization, CAS, RLS and historical immutability.
3. Compare one-database ownership with an isolated three-database outbox/inbox experiment using identical synthetic input and explicit transport assumptions. Actual cross-project performance requires access to the intended projects; local experiments cannot establish cloud throughput or reliability.
4. Implement justified, reversible improvements with migration/rollback and recovery/security tests. Avoid adding unused distributed routing, copying Auth users or activating a background marketplace executor. Existing canonical JSON compatibility can remain while unnecessary projection writes are removed.
5. Run complete unit/database/browser/build/lint regressions, record measurements/cost assumptions and remaining access limitations in SELLERPIECE_R2_DISTRIBUTED_ARCHITECTURE.md and machine-readable reports; commit verified increments.

Trust boundaries: client -> existing authenticated server -> tenant-scoped core transaction; optional future server-only outbox delivery -> isolated development receiver. No client-selectable database, foreign-tenant envelopes, credential replication or distributed approval authority. Performance acceptance: at least 20% median reduction for repeated 5,000-record projection saves across three trials, with identical canonical state/history and no assertion weakening. Do not deploy or migrate live workloads without independently verified rollback and intended-project identity.

R2 development delivery verified on 23 October: 331 automated checks and 54 browser tests pass, with actual cloud persisted recovery checks and repeat measurements. Keep core ownership; no demonstrated distributed performance gain. Production is unchanged. Full-state growth and undeployed transport/failover remain explicit limitations in the R2 architecture report.

## R2.5 and R3 — 23 October 2026

Continue baseline fc4915b without production migration. R2.5 precedes R3: qualify the exact function against all existing migrations locally and schema-isolated actual development PostgreSQL, verify pre-migration backup restoration, concurrency, tenant/role/CAS and persisted histories, then publish rollout/rollback procedures. Staging uses synthetic identities and remapped application schemas; managed Auth and production are untouched. Scope differences from production must be recorded.

After qualification, implement normalized repricer authority behind an off-by-default, explicitly migrated tenant capability. Freeze legacy automation writes for activated tenants; preserve the original JSON as a migration archive, never as a second writer. Build bounded repository/API operations with record revisions, immutable histories, cursor pages and atomic idempotency receipts. Preserve seven strategies by reusing the verified calculation engine against bounded per-SKU inputs and differential tests. Prepare bounded durable recommendation claims/checkpoints without starting marketplace workers. Integrate only authorized opt-in application routes/UI; unchanged tenants retain the verified path. Benchmark equivalent R2/R3 operations at 100/500/1000/5000 with clear calculation/local/cloud/HTTP labels, then run full regressions, built smoke, security review and report limitations. No core migration/deployment, paid AI, Amazon price or publishing calls.

Acceptance: targeted record updates cannot rewrite canonical state or unrelated listings; stale or foreign writes fail atomically; repeated events cannot append duplicate decisions; leases fence concurrent/expired workers; emergency stop and cancellation prevent persistence of actionable stale decisions. Production activation needs a separately authorized backup/cutover. Reports: SELLERPIECE_R2_5_DEPLOYMENT_READINESS.md and SELLERPIECE_REPRICER_R3.md, TEST_RESULTS.md and machine evidence.

## R3.4 extension — 28 October 2026

Authorized brief: private GitHub publication to ashishnotfound/Sellerpiece and protected Vercel Preview from staging/r3.4, Dev B only, owner email selected privately in chat. Earlier milestones/unchecked tasks above are preserved as historical planning; this phase follows the current handoff/evidence.

1. Provisioning: reproduce service-role Auth lock failure, replace it with UUID transaction serialization plus existing FK validation, preserve grants. Verify focused SQL/native concurrency/rollback and real managed signup.
2. Private staging controls: allowlisted access/signup, safe serverless configuration and honest disabled worker state. Verify denied anonymous/foreign/direct requests, secure cookies, callback/session recovery. Reuse existing API entrypoint and UI.
3. Dev B setup: preflight public schema empty/prior labs intact; apply reviewed additive application migrations without retirement/reset. Use synthetic/new staging identities. Snapshot config before changes, preserve previous experiments.
4. Git publication: review current tree/history for secret/data leakage, update ignore rules, commit explicit paths, verify private empty remote and push staging/r3.4 without force. Verify exact remote SHA.
5. Vercel Preview: verify dedicated team/project and Git link, configure only isolated Preview environment, private deployment protection, worker/provider gates off. Deploy reviewed SHA and verify actual HTTPS frontend/backend/authentication.
6. Hosted workflows: actual signup/email confirmation, onboarding/login/refresh/revoke, listing/bulk drafts, finance/exports and manual repricer safeguards with persisted staging records; desktop/mobile walkthrough. Owner email confirmation may require owner inbox interaction; never substitute seeded profiles as signup proof.
7. Performance/reliability: profile network/initialization/rendering and retain original regression evidence; matched sizes100/500/1000/5000/7500 where practical, native faults, managed isolation, full unit/browser/static/build/audit and hosted checks. Run timing comparisons alone.
8. Restoration/handoff: encrypted recoverable staging application backup outside Git; restore isolated clone and verify invariants, migration failure/rollback. Record source/remote/deployed hashes, actual URL, all gate outcomes and known limits in required R34 report/manifest/guides. Final push/redeploy and SHA verification.

Dependencies follow the list except independent source/account/read-only checks. Each implementation slice uses focused failing tests and a verified commit; no task starts a resident worker in Vercel. No Core/Dev A data/config reads or changes, fourth database, production promotion/domain, ReyoStudio change, paid upgrade/AI or marketplace writes.
