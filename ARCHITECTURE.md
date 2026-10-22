# Architecture

## Phase 3C addition — 22 October 2026

Owned Product Type Definitions now drive reusable category fields in the single/shared/bulk detail editors. Presentation-only schema resolution reuses the existing validator dialect; server acceptance still independently checks the full definition. Family creation preserves complete explicit relationships. Portable image recovery decodes into a byte buffer without mapped character arrays. Controlled built-browser acceptance now exercises actual Auth, PostgREST transactions and private Storage in isolated retained workspaces, including a 50-draft interrupted/resumed editor handoff. No migration or Amazon/AI write gate changed. See [Phase 3C](SELLERPIECE_PHASE3C.md) for evidence and remaining live-category requirements.

## Phase 3B addition — 22 October 2026

The existing local bulk editor now opens shared-information product batches with scoped IndexedDB image blobs and portable recovery. Confirmed Mass Submit sends bounded immutable chunks to the existing bulk repository; private media readiness and transactional row acceptance support interruption/replay without overwriting accepted drafts. Optional draft assistance reuses AI accounting but discards private draft facts/results instead of creating Research sessions. Node/Sharp validates uploads. See [Phase 3B](SELLERPIECE_PHASE3B.md) for protocol, limits, cleanup and unverified live category acceptance. Financial calculations and Amazon publishing gates are unchanged.

## Phase 3A addition — 15 October 2026

Research and AI are separate modules: bounded provider adapter, durable budgeted router, restricted owner controls, tenant Research repository and lazy Research UI. Existing encrypted provider records are reused. Atomic SQL reservations precede every inference send; unknown outcomes retain reservations. Approved keyword pickers connect single/local/cloud listing drafts. No financial calculation or Amazon write gate changed. See [Phase 3A architecture and operating guide](SELLERPIECE_PHASE3A.md).

Phase 2 bulk listings extend the existing API/authentication and Phase 1 contracts. `server/bulk-import.ts` bounds workbook/CSV parsing; `bulk-domain.ts` handles actual-schema mapping/family validation; `bulk-repository.ts` supplies versioned tenant persistence; `bulk-worker.ts` leases durable work; `bulk-feed.ts` handles guarded Amazon documents/feeds/reports. `src/pages/BulkListings.tsx` renders 50 server-filtered rows at a time. See SELLERPIECE_BULK_LISTINGS.md for the complete boundary and recovery design.

## SaaS backend update — 14 October 2026

The existing cloud project `owrztiubkhgfnsyiczzi` now runs independent Ledgerboard after verified retirement of SellerPlus resources. Public pages and protected `/app`, onboarding/account routes use server-side Supabase Auth and empty account provisioning. `account_profiles` defaults to public access with suspension controls; verified email, memberships and an active managed-session check isolate every tenant. Auth users never inherit another seller's workspace. Old service/public keys are revoked and the PostgreSQL password is rotated.

Real Auth/PostgREST/session and browser integration checks now supplement embedded migration tests. Financial reads are period-bounded with comparison/inventory context; paginated records and server aggregation endpoints avoid exporting entire order/event histories. Manual imports are strict, atomic, tenant-derived and idempotent. Shared domain calculations, automation CAS/projections and provider write prohibitions remain intact. Storage and obsolete deployment callbacks are retired; SellerLayer Gmail delivery remains unverified pending private SMTP setup and authorized inbox tests. Current configuration/release requirements are in SUPABASE_INTEGRATION.md and DEPLOYMENT_GUIDE.md.

Ledgerboard is an independent application in E:\sellerboard. No SellerPlus dependency.

React renders shared calculated data through a tenant-scoped API. Vite proxies /api to Express in development. Express serves the build in production. Financial amounts are integer minor units with explicit currency. Marketplace and dates are applied before aggregation; cross-currency aggregation is prohibited.

Fixture mode binds only to loopback by default and saves a clearly labeled fixture workspace on disk. Live mode disables fixture endpoints and uses encrypted HttpOnly cookies; the server verifies and refreshes the Supabase session. Bearer tokens are also supported for explicit API clients. Tenant access is checked by the user's RLS-scoped Supabase client. The service-role client is reserved for integration jobs, private token storage and server-only transactional configuration/audit RPCs after role verification.

Supabase stores tenants, memberships, products, orders, immutable financial events, costs, expenses, campaign daily metrics, inventory snapshots, purchase orders, sync jobs, reconciliation and audit records. Credentials use authenticated AES-256-GCM encryption in a private schema. OAuth state is random, expires and is consumed once, bound to user/tenant/provider.

Jobs must store checkpoints only after successful ingestion, use natural unique keys to upsert, and expose last successful synchronization. Orders are estimates until normalized actual financial events replace estimate components. Ads are a separate authorization surface.

Current sync implementation runs date-range jobs in the API process with persisted status and completion metadata. Durable worker leasing, crash recovery and automatic checkpoint scheduling remain unimplemented. Full parity is tracked separately in FEATURE_PARITY_MATRIX.md.

Financial calculations resolve actual-vs-estimated events across the available ledger before period filtering. Monetary calculations use validated integer minor units and BigInt for derived expressions. Product period costs and daily expense allocations feed the same calculations used by cards, tables and exports. Advertised sales are not duplicated in revenue. Unknown import components and missing costs are explicitly displayed as unreconciled.

Deployment: separate environments and databases, TLS reverse proxy, server-only secrets. Backups and restoration need operational verification on the selected Supabase project. No production readiness claim until live validation and operational checks are complete.

Cash is a separate domain from profit events and accounting expenses. `cashflow.ts` derives integer opening/in/out/net/closing amounts from recorded cash; pending settlements stay outside actual cash. Receipt posting is transactional in live PostgreSQL and serialized in the fixture store. Stable create request IDs and retained deletion tombstones prevent accidental cash duplication. Forecasts project only scheduled pending receipts; no bank/provider action is implied.

`periods.ts` groups ledger events before deriving chart values; Monday weeks and partial boundary buckets are explicit. `reports.ts` supplies ten typed datasets from the same calculation logic. Saved definitions store filters and selected metrics. `report-files.ts` dynamically imports Excel/PDF generators only on export; data stays in the browser. Excel exports include a Context sheet and literal user strings. PDF tables include filter/mode/scope and explicit size/text limits.

Automation uses shared pure repricer/PPC decision functions, strict action schemas and a server-only execution engine. All mutations are serialized by the fixture store or live optimistic revision/CAS transaction. Proposals bind current configuration; live writes are rejected. SP provider code supports validated offers and non-persistent listing previews only. Simulation changes current metadata without altering historical finance/cash. Two execution audit report types extend reporting to twelve datasets. See AUTOMATION_SAFETY.md.

## SellerPiece listing infrastructure — 15 October 2026

The existing application now includes a lazy-loaded Listing Manager and draft editor. New listing-domain/provider/repository/router modules reuse existing verified-session authentication, tenant memberships, encrypted Amazon credentials and canonical repricer protection evaluation. Listing tables are independent of financial and automation state. Immutable revisions, request IDs and a per-revision uniqueness guard protect submission intent. Persistent Amazon writes are single-attempt and gated off by default; accepted/observed outcomes are not labeled live. The four new tables use membership RLS with service-only transactional writer RPCs. The private email/role lookup uses fixed-search-path SECURITY DEFINER because service_role cannot directly read managed Auth users; only service_role can call it. See SELLERPIECE_IMPLEMENTATION.md and tasks/plan.md for the assessment and remaining phases.


## Phase 2.5 local processing and private operations — 15 October 2026

Shared deterministic listing validation now runs in browser-safe modules and on the server. Local Bulk Builder parses in a dedicated worker and keeps editing/history in RAM plus user/workspace-scoped IndexedDB; explicit snapshots return to mandatory authorized server validation. A bounded Node dispatcher uses durable validation cursors and existing CAS leases; its serverless entrypoint does not launch the daemon. Long financial/Ads synchronization and feed submission still need the persistent worker. The separate private platform control center uses current UUID ownership, active Auth sessions and AAL2, with service-only RPCs and private RLS tables. See SELLERPIECE_PHASE25.md, PLATFORM_ADMIN.md and SERVERLESS_READINESS.md. Financial formulas are unchanged.
