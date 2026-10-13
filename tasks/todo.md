# Tasks and acceptance checks
- [x] Reference inventory: record inspected and inaccessible screens with source URLs.
- [x] Financial ledger: expected net profit, refund reversal, no duplicate fees, zero-denominator ratios, currency isolation pass unit tests.
- [x] Dashboard local slice: view/period/product/currency filters and drilldown work in browser; geographic map/forecast remain open.
- [x] Operational local slice: period costs and expense edits persist; forecasting, PO receipt and CSV export work in tests.
- [x] SQL migration executes and RLS prevents cross-tenant reads/writes in embedded PostgreSQL tests.
- [ ] Full Supabase runtime: Auth/PostgREST lifecycle, database advisors and local/production environment validation.
- [ ] Amazon: OAuth/retry/normalization tests pass; live authorization and imports verified with authorized seller.
- [x] Local quality: build, type checking, lint, 60 unit/API/database checks and 9 E2E tests pass; responsive screenshots and baseline diffs reviewed.
- [ ] Full parity: every documented subsystem, live integrations, production operations and verified visual comparisons meet acceptance criteria.
