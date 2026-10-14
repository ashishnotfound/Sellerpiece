# Ledgerboard implementation plan

Independent Amazon seller analytics application. Reference: Sellerboard public website and knowledge base. No SellerPlus code or assets.

## Decisions
- React / TypeScript / Vite frontend, Express server, shared integer-minor-unit financial engine.
- Local fixture workspace runs immediately; live mode requires Supabase and Amazon authorization. Never blend fixtures with live records.
- Supabase relational tenant data, immutable financial events, tenant-scoped unique identifiers, RLS and private encrypted credentials.
- Build the observable compact dashboard (five time-period tiles, chart, P&L, product drilldown). Private screens remain unverified.

## Ordered slices
1. Research and architecture: source inventory and explicit feature gaps.
2. Financial engine: failing tests then arithmetic, deduplication, currency isolation, forecasting and exports.
3. Dashboard: shell, filters, period tiles, chart, P&L and products backed by shared calculations.
4. Operational flows: orders, costs, inventory, expenses, campaign analysis, returns, reports and preferences.
5. Persistence and authorization: local isolated fixtures; Supabase schema, authenticated tenant API and credential encryption.
6. Amazon: OAuth state, LWA exchange, API request retry/pagination and sync jobs. Live validation requires seller access.
7. Verification: calculations, API/security, E2E, responsive screenshots, reference comparison and build.

Each slice must have passing focused tests before a save point. Dependencies follow the order above. Cloud deployment and live synchronization cannot be accepted until a dedicated database and seller authorization are available.

## Complete recreation continuation

8. Cashflow and manual settlements: independent money ledger, balances, pending receipts, immutable/idempotent observed cash, discrepancies and scheduled forecast. Implemented and tested locally; automatic Amazon settlement/bank ingestion remains open.
9. Reporting: ten source-backed datasets, persisted definitions, CSV/XLSX/PDF, currency/source context and browser downloads. Implemented and tested locally; scheduled jobs/delivery remain open.
10. Calendar analytics and evidence: daily/weekly/monthly/yearly buckets, conserved financial totals, reviewed local screenshot changes, visual/behavioral/limitations reports. Implemented/tested locally; exact private parity remains unverified.
11. Continue independent missing subsystems from FEATURE_PARITY_MATRIX.md: inventory cost batches/movements/suppliers/shipments, reimbursements, broader alerts/review requests, roles/settings and advanced PPC. None is marked complete by the above slices.

12. Repricer/PPC continuation: independent simulation engines, scoped rules and protections, conservative profit floors, managed SP entities, bounded bid/budget recommendations, modes, approval/replay, bulk controls, audit/rollback and emergency stop. Implemented with tenant schema and local test coverage. Live price/Ads execution, group editing, advanced targeting, continuous scheduling and provider reconciliation remain open; see AUTOMATION_SAFETY.md.
