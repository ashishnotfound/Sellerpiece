# Database schema

Migration: `supabase/migrations/20261013082405_ledgerboard_initial.sql`, created with Supabase CLI. Tested by executing the migration in PGlite's embedded PostgreSQL with a minimal `auth.users` / `auth.uid()` harness. A complete local Supabase stack has not been launched; Docker and psql are unavailable on this host.

| Table | Purpose / identity |
|---|---|
| tenants | Seller UUID, name, creation time |
| memberships | (tenant, auth user) primary key, owner/admin/viewer |
| products | (tenant, product id), marketplace/currency, typed application JSON data |
| orders | (tenant, marketplace, line id), date, original order line data |
| financial_events | (tenant, marketplace, source, event id), component, kind, integer minor units, date, estimate/actual |
| expenses | (tenant, id), recurrence, daily allocation and optional product assignment in data |
| cost_history | Effective cost by tenant/product/date; currency and integer cost |
| campaigns | Tenant campaign with daily ad metrics; attributed sales are never ledger revenue |
| purchase_orders | Tenant draft/order/receipt records |
| preferences / dismissed_alerts | Tenant preferences and local alert state |
| inventory_snapshots | Observed stock history |
| sync_jobs | Source, status, range/checkpoint, start/completion/error; one running/queued job per tenant/provider |
| raw_imports | (tenant, provider, source id), source payload and unresolved components |
| reconciliations | Currency, period, expected/observed totals, review/matched status; no reconciliation UI yet |
| audit_logs | Actor, action, entity and timestamp |
| private.credentials | AES-256-GCM encrypted Amazon refresh token, provider, seller/region/marketplace |
| private.oauth_states | SHA-256 state hash, tenant/user/provider, expiry and region |

All public tables have RLS enabled. Authenticated users can read only their membership-scoped rows. Owner/admin writes are limited to editable application tables. Financial/import/audit/sync data is server-written. Anonymous access is not granted. Memberships cannot be self-granted. UPDATE uses both USING and WITH CHECK. No authorization uses user-editable metadata.

Private credential/state tables have no authenticated privileges and are excluded from exposed schemas. Public credential RPCs run as SECURITY INVOKER and are executable only by service_role. Tokens are never returned to browser clients. The service-role key stays server-side.

`transition_purchase_order` runs under caller RLS with row locks and updates product stock/inbound and PO status in one transaction. Receipt replay is a no-op. OAuth state consumption is an atomic delete/return operation; expired and consumed state is rejected. Existing actual financial events with changed values fail ingestion for review rather than being silently overwritten.

Schema identity and period indexes support multiple sellers. Isolation tests create 20 tenants. This is not a 20-concurrent-seller load test. Large data sets still need server-side aggregate endpoints instead of loading complete interactive workspaces (currently capped at 200,000 rows per table).

Local deployment: use the checked-in Supabase config, start the stack with its CLI after installing Docker, apply migrations, then provision users and memberships as described in README. Separate databases, credentials, encryption keys and domains must be used for development, staging and production.
