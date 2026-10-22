# Database migrations

## Phase 3B — applied 21 October 2026

- `20261021120242_mass_listing_intake.sql`: tenant-RLS media/acceptance tables, restricted writer RPCs and empty-intake support limited to Mass Submit jobs.
- `20261021145754_listing_media_lifecycle.sql`: readiness/deletion lifecycle, bounded cleanup claims, media-locking draft writer and abandoned-intake guard.

Both are applied to existing `owrztiubkhgfnsyiczzi`; 24 migrations total. No reset or user/listing deletion. All 38 embedded database tests pass, including cross-tenant media/RPC denial, atomic replay after later edits and cleanup reference protection. Cloud checks confirm RLS and absent browser write/RPC grants. Bucket creation uses the supported Storage API. Applied files are immutable; use a forward migration for corrections. See [Phase 3B](SELLERPIECE_PHASE3B.md).

## Phase 3A — 15 October 2026

Applied additive migration `20261015133935_ai_research_engine.sql` to the existing `owrztiubkhgfnsyiczzi` project; 22 migrations total. It adds AI accounting/allowances and tenant Research libraries, service-only RPCs and protected snapshot usage integration. It does not reset existing data/users. All 37 database checks pass within the 236-check suite. Cloud grants deny authenticated private AI reads/privileged writes and anonymous reservation calls. Advisors show no new security warnings. Never rewrite this applied migration; corrections require a forward migration. Details: [Phase 3A](SELLERPIECE_PHASE3A.md).

All SQL is version-controlled under `supabase/migrations/`, generated with Supabase CLI and executed together in database tests. Applied target: `owrztiubkhgfnsyiczzi`. Review `db push --dry-run` before changes. Never seed demo records into live users.

| Version        | Purpose                                                                             |
| -------------- | ----------------------------------------------------------------------------------- |
| 20261013082405 | Tenant, financial, inventory, credential/integration contracts                      |
| 20261013093530 | Cash entries/settlements and transactional receipts                                 |
| 20261013094409 | Saved reports                                                                       |
| 20261013102307 | Optimistic automation state and repricer/PPC projections                            |
| 20261014073241 | Explicit assignment/enrollment projection                                           |
| 20261014095426 | Accounts, approval/session RLS, empty bootstrap/onboarding and relational additions |
| 20261014130436 | Guarded SellerPlus retirement, executed before Ledgerboard installation             |
| 20261014135833 | Atomic manual imports and period indexes                                            |
| 20261014140942 | Account retirement integrity and strict session UUID guard                          |
| 20261014141331 | Foreign-key indexes and separate report write policies                              |
| 20261014142414 | Serialized imports, immutable marketplace/currency and historical cost baseline     |
| 20261014143650 | Order items and reconciled manual sales/COGS estimates                              |
| 20261014144235 | RLS-safe financial windows resolving replacements across dates                      |

The 25 old SellerPlus migration entries are archived privately and were marked reverted using supported CLI repair. Retirement requires the exact old schema/inventory/checksums and immutable-project context; it skips a fresh Ledgerboard schema. Do not replay maintenance to remove new data. `npm run db:test` validates the entire fresh sequence, including this no-op path and tenant/transaction rules.

Rollback uses the external old schema/data/files with supported Auth/Storage recovery and fresh credentials. Managed record exports assist operator recovery; blindly recreating managed schemas, old sessions or revoked API keys is unsupported. See SUPABASE_BACKUP_REPORT.md.

Current email migration: **20261014151320_public_verified_signup.sql** is applied to the same project. New account access defaults to approved without administrator review; existing pending profiles are activated, suspension preserved. RLS now requires a verified Auth email as well as an actual managed session. No user deletion or financial schema changes occur. Total: **14 migrations**.

## Listing migrations — 15 October 2026

| Version        | Purpose                                                                         |
| -------------- | ------------------------------------------------------------------------------- |
| 20261015072721 | Four tenant listing tables, revisions, RLS and service-only transactional RPCs  |
| 20261015075102 | Unique nonrejected submission per draft revision and definition-reference index |

Both migrations are applied to owrztiubkhgfnsyiczzi. Current total: **16 migrations**. The full ordered sequence passes embedded PostgreSQL tests. A live database transaction tested the actual service-role RPC and tenant/client-write denial, then rolled back all temporary data. No Auth user or existing application record was deleted.

## Phase 2 — 15 October 2026

Applied additive migrations 20261015083503_bulk_listing_jobs and 20261015085812_bulk_job_actor_history to owrztiubkhgfnsyiczzi (18 total migrations). Four new RLS tables, service-only save/template/reservation RPCs, optimistic revisions, private original-file retention and indexed account actor history. Rollback-only cloud verification persisted a 1,000-row job and tested access denial; all test records rolled back. No reset, user deletion or Amazon writes. Emergency feature rollback: remove the Bulk Jobs navigation/worker start and keep tables intact to preserve seller records; forward-fix migrations rather than dropping data.


## Phase 2.5 — 15 October 2026

Applied 20261015124032_platform_operations_foundation, 20261015124706_catalog_sync_watermarks and 20261015125158_platform_admin_control_center to owrztiubkhgfnsyiczzi; 21 total migrations. All ordered migrations pass embedded PostgreSQL tests. Cloud metadata queries for every admin dataset and retention preview passed. Authenticated platform reporting and anonymous provider-secret execution are denied. The verified requested owner was bound by UUID through an explicitly authorized bootstrap and an audit record. No reset or deletion occurred. Rollback means disabling the new routes/dispatch while preserving records, then forward-fixing; do not drop seller/admin audit data.
