# Architecture

Ledgerboard is an independent application in E:\sellerboard. No SellerPlus dependency.

React renders shared calculated data through a tenant-scoped API. Vite proxies /api to Express in development. Express serves the build in production. Financial amounts are integer minor units with explicit currency. Marketplace and dates are applied before aggregation; cross-currency aggregation is prohibited.

Fixture mode binds only to loopback by default and saves a clearly labeled fixture workspace on disk. Live mode disables fixture endpoints and uses encrypted HttpOnly cookies; the server verifies and refreshes the Supabase session. Bearer tokens are also supported for explicit API clients. Tenant access is checked by the user's RLS-scoped Supabase client. The service-role client is reserved for integration jobs, private token storage and server-only transactional configuration/audit RPCs after role verification.

Supabase stores tenants, memberships, products, orders, immutable financial events, costs, expenses, campaign daily metrics, inventory snapshots, purchase orders, sync jobs, reconciliation and audit records. Credentials use authenticated AES-256-GCM encryption in a private schema. OAuth state is random, expires and is consumed once, bound to user/tenant/provider.

Jobs must store checkpoints only after successful ingestion, use natural unique keys to upsert, and expose last successful synchronization. Orders are estimates until normalized actual financial events replace estimate components. Ads are a separate authorization surface.

Current sync implementation runs date-range jobs in the API process with persisted status and completion metadata. Durable worker leasing, crash recovery and automatic checkpoint scheduling remain unimplemented. Full parity is tracked separately in FEATURE_PARITY_MATRIX.md.

Financial calculations resolve actual-vs-estimated events across the available ledger before period filtering. Monetary calculations use validated integer minor units and BigInt for derived expressions. Product period costs and daily expense allocations feed the same calculations used by cards, tables and exports. Advertised sales are not duplicated in revenue. Unknown import components and missing costs are explicitly displayed as unreconciled.

Deployment: separate environments and databases, TLS reverse proxy, server-only secrets. Backups and restoration need operational verification on the selected Supabase project. No production readiness claim until live validation and operational checks are complete.
