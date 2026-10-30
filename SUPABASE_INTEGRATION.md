# Supabase integration

## Phase 3C — 22 October 2026

The existing project's actual Auth/API/PostgREST/private Storage stack now passes controlled authenticated 50-draft editor interruption/resume/replay and independent persisted-reference checks, direct RLS/no-mutation checks, session refresh, duplicate rejection and partial correction. The harness uses isolated retained test identities/workspaces and explicitly synthetic definitions; it does not send mail or certify Amazon category acceptance. No migration, bucket policy, provider secret, user deletion or project change. See SELLERPIECE_PHASE3C.md and reports/listing-phase3c-cloud.json. Historical Phase 3B acceptance limitations below no longer describe this controlled cloud check.

## Phase 3B — 22 October 2026

Two additive migrations bring existing `reyo-image-host` (`owrztiubkhgfnsyiczzi`) to 24 migrations. New media and row-acceptance tables enforce tenant RLS and service-only mutation. The private listing bucket has a 5 MiB/object restriction; browser direct uploads were not enabled. A controlled 414-byte Storage probe round-tripped, denied anonymous access and removed its own object. This is service-side Storage verification, not signed-in seller submission acceptance. No new security advisor warnings; existing leaked-password protection remains disabled. Setup/operating details and remaining acceptance: [Phase 3B](SELLERPIECE_PHASE3B.md).

## Phase 3A — 15 October 2026

Existing project `reyo-image-host` (`owrztiubkhgfnsyiczzi`) now has additive AI/research migration `20261015133935_ai_research_engine.sql`, 22 total migrations. Encrypted provider store, verified membership, workspace RLS and UUID/AAL2 owner gate are preserved. No reset or user deletion. Atomic service-only AI reservations and tenant Research RPCs have database/API coverage; direct cloud permission checks deny browser roles. No new advisor security warnings; existing leaked-password warning remains. Current pricing/test limits and privacy details: [Phase 3A](SELLERPIECE_PHASE3A.md).

Manual order imports now create labeled sales and configured-COGS estimates plus relational order items. Actual sales/cost records replace matching estimates without counting revenue twice; cancelled orders remove estimates. Financial window reconciliation checks matching actual components across all dates inside PostgreSQL before returning the selected period, preserving the established calculation behavior without loading full history into the browser.

The existing authorized `reyo-image-host` project, **owrztiubkhgfnsyiczzi**, region ap-south-1, organization `mtfbolnxgpzcckgsfucs` / sellerboardv2, is now the independent Ledgerboard backend. See the reset audit/log and verified backup report. No other project or old SellerPlus source changed.

The ignored local `.env` now selects live mode, fresh publishable/server keys and a private encryption key. Old API keys are revoked and the retired database password is rotated. `/api/config` never returns the service key. Backup files are ignored, ACL-protected and blocked from Vite serving/watching.

Existing canonical repositories connect products/cost history, orders/financial events, expenses, inventory purchase plans, cash entries/settlements, saved reports, preferences/alerts and optimistic repricer/PPC state with relational projections. Dashboard, profit, products/orders, inventory, cashflow and reporting use real records. New accounts start empty. No sample records are inserted into live accounts.

Settings → Import records validates JSON batches of at most 1,000 records / 250KB, derives the tenant, validates references/currency and commits all or none. Imports have manual provenance; they do not create Amazon authorization. Initial product costs establish the historical baseline; use the effective-date product cost editor for later changes. Matching IDs are idempotent updates. Export history records requests without claiming the browser finished saving a file.

Orders/events are filtered server-side by selected period plus bounded comparison/inventory context. Interactive tables reject more than 10,000 rows instead of silently truncating. `/api/live/records/:kind` supports server pagination/counts/date/marketplace filtering (up to 100 rows/page). `/api/live/analytics/summary` aggregates with the existing integer financial engine on the server. Catalog/settings and campaign JSON remain bounded interactive contracts; warehouse-scale reporting is future work.

`scripts/test-cloud-saas.ts` verifies actual Auth/RLS, direct cross-tenant reads, membership escalation denial, suspension, session refresh/logout/recovery, imports, persistence and built browser flows using reserved identities without email delivery. It removes generated accounts. Evidence is in `reports/cloud-saas-verification.json`. All tables are tested through the ordered migrations as well.

Storage has no buckets after reset; no file hosting is currently needed. No Edge Functions or cron jobs are deployed. Provider jobs retain tenant-scoped status/checkpoints but still run in the API process. Durable workers and genuine Amazon consent/reconciliation need separate verification. `AMAZON_AUTHORIZATION_VERIFIED=false` gates consent; existing execution gates independently prohibit live price/bid/budget changes. Gmail SMTP and all five SellerLayer templates are deployed. Signup email delivery and verification were confirmed by the controlled recipient on 15 October. Recovery was requested successfully; password-update submission and its security notification remain pending. Verified login, workspace access, refresh, logout revocation were independently checked. See EMAIL_DELIVERY_GUIDE.md and reports/auth-email-live-flow.json.

## Listing persistence — 15 October 2026

Listing Manager and Create Listing use /api/listings and four new RLS tables in the same project. Live requests derive the workspace and actor from verified memberships; direct client writes and public RPC calls are denied. Service-only RPCs save revisions/audit and durable submission intent transactionally. A real transactional service-role save/RLS test passed with all test rows rolled back. No Amazon calls were made: developer authorization remains unverified and listing writes default disabled. The schema/preview/status provider adapters are contract-tested, not accepted as live-verified. No new Storage bucket, Auth reset or external provider subscription was created.


## Phase 2.5 integration

The same authorized reyo-image-host project now has 21 applied additive migrations. New local drafts remain in browser IndexedDB until explicit backup/final validation. Serverless dispatch and all platform privileged RPCs are service-only; browser roles cannot read private admin tables or call admin report/secret RPCs. The independently verified requested owner is UUID-bound, with active-session and mandatory AAL2 HTTP checks. Actual admin dataset SQL calls passed. Seven new private tables have service-only RLS policies. No authentication confirmation setting was weakened, no Supabase reset/deletion occurred and no schedule was created. See PLATFORM_ADMIN.md for the owner setup and privacy boundaries.

## R4.0A private Amazon credential supplement

Authorized Dev B only: migration `20261030124146_r40a_amazon_connection_wizard.sql` preserves canonical `private.credentials` and adds RLS-protected, service-only `private.amazon_connection_state`. Credential envelopes use existing server AES-256-GCM, including exact owner/tenant/revision binding. `r40_amazon_connection` is an invoker RPC with explicit browser revocations; it reuses the existing service-only confirmed-writer predicate plus an owner-role requirement. Do not grant the service role broad Auth-table access. Connection changes and the existing importer share a tenant transaction lock and CAS revision fence; leased stale commits fail. Existing importer SQL is retained in private schema and wrapped, preserving financial/inventory behavior. New run metrics derive only from committed page payloads and actual retry/throttle receipts. No Core or Dev A schema changes are part of this work. See [implementation/rollback limits](SELLERPIECE_R4_0A_AMAZON_WIZARD.md).
