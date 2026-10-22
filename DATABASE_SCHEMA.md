# Database schema

## Phase 3B addition

Added public tenant-RLS `listing_media` (hash, size, dimensions, type, readiness/deletion) and `listing_mass_rows` (durable job/row-to-draft acceptance). Images live in private `sellerpiece-listing-media`, with server-derived tenant/hash paths. `listing_bulk_jobs.data.mass` carries the immutable intake manifest, progress, acceptance IDs and image-byte reservations. Application service-only RPCs register media, accept a row transactionally and claim cleanup. Draft writes lock referenced media against deletion. Existing revisions retain image references. See [Phase 3B](SELLERPIECE_PHASE3B.md); 24 migrations total.

## Phase 3A addition

Migration `20261015133935_ai_research_engine.sql` adds private service-only `ai_policy`, `ai_workspace_limits`, `ai_provider_state`, `ai_requests`; public tenant-RLS `research_products`, `research_sessions`, `research_keywords`, `research_groups`, `research_history`. Browser writes and privileged RPC execution are denied. Server RPCs verify the current actor/workspace, reserve budgets atomically, finalize usage and materialize successful owned results. Research products use revision checks. No new credential table. See [Phase 3A](SELLERPIECE_PHASE3A.md) for cache/privacy and API boundaries.

All migrations listed in DATABASE_MIGRATIONS.md are installed on the authorized existing cloud project `owrztiubkhgfnsyiczzi`. They are also executed together in embedded PostgreSQL with Auth/session stubs; real Auth/PostgREST tests verify cloud behavior. A full local Supabase container stack is not required for the cloud configuration.

New account tables: `account_profiles` (Auth UUID, name, approval, default workspace, onboarding state); tenants now include owner/updated timestamp. Additional tenant tables: `order_items`, `product_variations`, `inventory_movements`, `notifications`, `report_exports`. Existing `tenants` and `memberships` are the canonical organization/workspace/role boundary; no incompatible duplicate organization schema is introduced. Integration metadata remains in the original private credentials/state and tenant sync contracts. Marketplace IDs/SKUs/ASINs and monetary fields reuse the existing product/order/event contracts.

Every public table enables RLS. Verified email, nonsuspended account access and actual managed-session existence gate memberships; all tenant policies depend on those memberships. Account profiles are readable only by their own active user. Owner/admin server actions recheck authorization before privileged RPCs. Onboarding/import/provisioning functions are service-only SECURITY INVOKER; the internal signup trigger and active-session lookup are private, narrowly privileged functions with empty search paths. Credential tables remain unexposed, deny authenticated access and intentionally have no user policies.

| Table                          | Purpose / identity                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| tenants                        | Seller UUID, name, creation time                                                                     |
| memberships                    | (tenant, auth user) primary key, owner/admin/viewer                                                  |
| products                       | (tenant, product id), marketplace/currency, typed application JSON data                              |
| orders                         | (tenant, marketplace, line id), date, original order line data                                       |
| financial_events               | (tenant, marketplace, source, event id), component, kind, integer minor units, date, estimate/actual |
| expenses                       | (tenant, id), recurrence, daily allocation and optional product assignment in data                   |
| cost_history                   | Effective cost by tenant/product/date; currency and integer cost                                     |
| campaigns                      | Tenant campaign with daily ad metrics; attributed sales are never ledger revenue                     |
| purchase_orders                | Tenant draft/order/receipt records                                                                   |
| preferences / dismissed_alerts | Tenant preferences and local alert state                                                             |
| inventory_snapshots            | Observed stock history                                                                               |
| sync_jobs                      | Source, status, range/checkpoint, start/completion/error; one running/queued job per tenant/provider |
| raw_imports                    | (tenant, provider, source id), source payload and unresolved components                              |
| reconciliations                | Currency, period, expected/observed totals, review/matched status; no reconciliation UI yet          |
| audit_logs                     | Actor, action, entity and timestamp                                                                  |
| private.credentials            | AES-256-GCM encrypted Amazon refresh token, provider, seller/region/marketplace                      |
| private.oauth_states           | SHA-256 state hash, tenant/user/provider, expiry and region                                          |

All public tables have RLS enabled. Authenticated users can read only their membership-scoped rows. Owner/admin writes are limited to editable application tables. Financial/import/audit/sync data is server-written. Anonymous access is not granted. Memberships cannot be self-granted. UPDATE uses both USING and WITH CHECK. No authorization uses user-editable metadata.

Private credential/state tables have no authenticated privileges and are excluded from exposed schemas. Public credential RPCs run as SECURITY INVOKER and are executable only by service_role. Tokens are never returned to browser clients. The service-role key stays server-side.

`transition_purchase_order` runs under caller RLS with row locks and updates product stock/inbound and PO status in one transaction. Receipt replay is a no-op. OAuth state consumption is an atomic delete/return operation; expired and consumed state is rejected. Existing actual financial events with changed values fail ingestion for review rather than being silently overwritten.

Schema identity and period indexes support multiple sellers. Isolation tests create 20 tenants. This is not a 20-concurrent-seller load test. Large data sets still need server-side aggregate endpoints instead of loading complete interactive workspaces (currently capped at 200,000 rows per table).

Local deployment: use the checked-in Supabase config, start the stack with its CLI after installing Docker, apply migrations, then provision users and memberships as described in README. Separate databases, credentials, encryption keys and domains must be used for development, staging and production.

## Cash and reporting migrations

`cash_entries` stores tenant-scoped manual cash records and settlement-linked receipts, with integer amount constraints, a period index and a unique receipt per settlement. Owner/admin mutations pass through server role checks; authenticated clients only have tenant-scoped SELECT. Manual removal retains a deleted tombstone, excluded from cash calculations, to preserve create request IDs. Linked receipts cannot be edited or deleted by database trigger.

`settlements` has unique tenant/marketplace/reference keys, entered expected payouts and receipt status. `receive_settlement` is service-role-only, verifies the actor's current writer membership, locks the settlement, inserts observed cash, marks received and writes audit in one transaction. Identical replay is a no-op; changed replay raises a conflict. Received records are immutable. This table does not imply automatic settlement report ingestion.

`saved_reports` stores report type, selected metrics and filters. Tenant readers see their own definitions; only owners/admins may change them. Definitions do not create a schedule or store exported files. Both tables and the cash table have RLS and isolation tests; all five migrations execute in the test harness.

## Automation migration

The fourth migration adds `automation_state` with a tenant key and monotonically increasing revision. Normalized projections include `repricing_rules`, `repricing_assignments`, `competitor_observations`, `repricing_events`, `price_history`, `advertising_accounts` (prepared; account sync pending), `managed_campaigns`, `ad_groups`, `ad_keywords`, `ad_targets`, `search_term_performance`, `ppc_automation_rules`, `automation_execution_logs` and `seller_approvals`.

All are RLS-protected, tenant-readable and server-written; browser clients cannot forge approvals or bypass protection through direct writes. `save_automation_state` checks owner/admin membership, locks the tenant state row, rejects a stale expected revision, projects entities and appends observations/executions/approvals with natural ID uniqueness, and writes audit transactionally. Tests verify foreign reads/writes, forged approval/RPC denial and stale revision rollback. Financial events remain separate. A complete production relational execution queue and aggregate endpoints remain future work.

The fifth migration installs an invoker trigger on canonical automation-state updates to prune removed editable repricing profiles for that tenant inside the same transaction. Price history and execution/audit records are retained. Profile formula fields, product overrides and captured initial references remain in the typed JSON state/projections. The database harness verifies that deleting a profile neither deletes its history nor another seller's profile; stale revisions still fail. No Supabase instance was reset or externally migrated.

## Repricer enrollment persistence

Assignments include optional `enrolled` alongside `enabled`, `ruleIds`, protection and price overrides. The existing canonical `automation_state.data` and tenant-scoped `repricing_assignments.data` projection persist the flag through the unchanged revision/CAS transaction. No new migration is required. Explicit false excludes the listing at rule selection and approval time; missing legacy flags preserve the prior manually assigned behavior. New profile assignments persist false and disabled; explicit enrollment starts paused. Actor validation, audit and tenant isolation remain unchanged. Embedded PostgreSQL checks exercise canonical/projection round trips and foreign-tenant read denial; full Supabase Auth/PostgREST is still unverified.

Public verified signup migration 20261014151320 sets new account access to approved without administrator review and independently requires email_confirmed_at in the managed-session RLS guard. Suspension remains enforced. There are now 14 applied migrations; no financial data contract changed.

## Listing workspace — 15 October 2026

Added listing_drafts, listing_revisions, listing_definitions and listing_submissions, all scoped through the existing tenant/membership boundary. Drafts carry bounded JSON facts and an optimistic bigint revision; active SKU uniqueness is per tenant and marketplace. Definitions record the actual seller/market/type/requirements/version/checksum/time/schema. Revisions preserve saved data and actor identity. Submissions reference immutable revisions, persist intent, prevent replay under another request ID and retain seller/SKU context for later observations. Authenticated clients have SELECT only with RLS; only verified writers through server RPCs can mutate. No financial data contract changed. Current total: 44 public application tables and 16 applied migrations.

## Phase 2 bulk listing tables

The existing project now has 48 public application tables. listing_bulk_jobs stores revisioned bounded rows, provenance, edit checkpoints, worker leases, feed/report state and projected summaries. listing_bulk_files retains original bytes and SHA-256; listing_bulk_templates stores workspace mappings/presets; listing_bulk_claims reserves tenant/market/SKU identities. All four use membership RLS reads and service-only authorized writes. See SELLERPIECE_BULK_LISTINGS.md.


## Phase 2.5 additions — 15 October 2026

Three additive migrations bring the ordered migration count to 21. Public catalog_sync_watermarks has tenant-isolated seller/market cursors. Private worker_health records dispatcher observations. Seven private service-only RLS tables support platform_owners, platform_activity, platform_events, platform_api_windows, platform_admin_audit, platform_providers and platform_exports. Owner authorization uses a verified immutable user UUID, independently from seller memberships. Provider ciphertext is never projected to browser roles. Raw seller business payloads are excluded from admin metadata APIs. Full details and privacy/retention boundaries: PLATFORM_ADMIN.md and SERVERLESS_READINESS.md.
