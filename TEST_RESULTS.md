# Test results — 14 October 2026

## Executed checks

| Check | Result | Evidence / scope |
|---|---|---|
| `npm test` | **132 passed**, 19 files | Prior 125 checks plus explicit enrollment, three-SKU assignment including a shared ASIN, approval revalidation, atomic profile/bounds updates, currency guards, precise conflict reasons, API persistence and tenant-scoped enrollment projection persistence |
| `npm run build` | **Passed** | TypeScript check and production Vite build. Main JS ~307KB; charts, cashflow and automation pages lazy-loaded; fonts self-hosted. Excel ~929KB and PDF libraries load only when requested; large export-chunk warning remains visible |
| `npm run lint` | **Passed** | ESLint / TypeScript rules, no errors |
| `npm audit --json` | **0 known vulnerabilities** | Checked installed/locked dependency graph; not a blanket supply-chain certification |
| `npm run test:e2e` | **17 passed** | Windows Chromium; isolated fixture servers/files; full regression run without snapshot updates. Added simple profile creation, three-SKU assignment without enrollment, searchable paused enrollment, pricing preview, reload, pause/removal, rejected boundaries and protection preservation; all previous scenarios retained |
| Automated accessibility | **Passed for implemented pages** | Axe WCAG2A/AA/2.1AA tags on existing pages and new populated automation workflows; not a manual screen-reader certification |
| Responsive layout | **Passed** | 320, 768, 1024, 1440 × 900; no document overflow; table scrolling is contained |
| Local screenshot regression | **Passed** | Reviewed intentional chart grouping layout change, updated Chart baseline without tolerance changes; final full run passed without updates |
| Built-app browser smoke | **Passed** | Port 3001 served built assets, Chart/Cashflow, all three automation pages and real Excel/PDF downloads; HTTP 200, API healthy, CSP present and no browser errors |
| Public-reference tile comparison | **Compared, not accepted** | Same-size 1668 × 342 crops; 132,555 different pixels, **23.2367%** difference at threshold 0.1, anti-alias pixels excluded |

## Browser workflows verified

1. Tile expansion; SKU search; product details; filter clearing; chart metric and previous-period comparison; P&L/Trends; marketplace switches currency.
2. Custom dates and an empty order state.
3. Expense creation, persistence across reload, CSV download and removal.
4. Purchase order draft → ordered → stock receipt.
5. Order pagination/detail, campaign daily detail and custom report download.
6. Responsive capture and dashboard contrast/semantics checks.
7. Injected invalid financial data produces a recoverable review screen and can navigate to Settings. Its deliberately triggered React error is expected test evidence, not a normal-page console failure.
8. All implemented pages render, capture screenshots and pass automated accessibility checks without unexpected page errors.
9. Local Tiles/Chart screenshot regression.
10. Cash entry create/edit/reload/remove; pending settlement and forecast; record a differing receipt; Review status and immutable receipt label; CSV download; daily grouping; axe and 320px overflow check.
11. Daily/weekly/monthly/yearly profit chart selection, with separate unit tests proving conserved totals and Monday week boundaries.
12. Save/reload/load report configuration; download and reopen Excel; generate/inspect PDF; remove saved report. PDF rendered via PDFium and visually reviewed; P&L preserves all rows and includes product filter context. XLSX literal-text cells and Context sheet tested.
13. Repricer observation refresh, rule creation, bulk assignment, manual approval, protected SKU persistence and emergency stop; populated axe check and screenshot.
14. Paused PPC campaign/ad-group/target creation, profit-aware rule and guarded dry run; populated axe check and screenshot. A subsequent focused two-test run also passed monthly chart grouping, accessible data table and 320px populated layout checks.
15. Three automation page screenshot regressions and 320px overflow checks; final full run passed without baseline updates.

16. Seller-friendly Repricer: fixed profile bounds and collapsed advanced defaults; exactly three SKU assignments remain unenrolled; search/select paused enrollment; per-product override and financial preview; reload persistence; UI/API rejection of reversed limits; explicit resume/dry run/pause; confirmed removal retains protection/configuration/history. Profile selector checked at 320, 768, 1024 and 1440 pixels; pricing dialog at 320 and 1440 with axe checks. Only the intentional Repricer baseline was regenerated; final full run passed without updates.

## Database checks

The actual SQL migration runs in embedded PostgreSQL (PGlite), using test auth roles and a minimal auth schema. Checks include tenant read isolation, cross-tenant insert/update rejection, membership self-escalation rejection, viewer write rejection, anonymous denial, 20 separate sellers, financial-event uniqueness, private credential and RPC restrictions, OAuth expiry/replay, atomic purchase receipts, and atomic cost/history/audit rollback.

This does **not** verify Supabase Auth, PostgREST, cookie refresh against a real instance, advisor output, RLS under every production JWT claim, backups or concurrent seller load. Docker/psql are unavailable and the full local Supabase stack was not launched.

All five migrations execute in the PostgreSQL harness. Added checks cover cash/settlement/saved-report tenant isolation, denied direct client cash writes, atomic receipt/audit replay, rejection of receipt mutation and changed replay, and protection of removed cash tombstones. Automation checks additionally cover tenant reads, denied client approval writes, stale revisions and forged writer actors in the transactional state/audit RPC.

## Visual evidence

`artifacts/screenshots` contains desktop module images, four responsive dashboard captures and a wide reference-aligned dashboard. `artifacts/reference-comparison` contains the published crop, local crop, diff image and JSON report. The local baselines live in `tests/e2e/visual.spec.ts-snapshots`.

Material differences include independent fixture currency/values/dates, accessible color contrast, unsupported forecast tile, custom shell and unverified private layouts. Chart/P&L screenshots were inspected but corresponding full-reference pixel comparisons are not complete. No pixel-perfect claim is made.

## Not executed / remaining acceptance

- Live Amazon consent, token rotation/revocation, API imports, advertising reports or financial settlement reconciliation.
- India GST/TCS/TDS/COD/Easy Ship actual settlement tests or all Amazon fee categories.
- Full Supabase auth lifecycle, actual staging/production migrations, deployment, CI hosted run, Docker build, backup/restore drill or operational load test.
- Missing modules listed in FEATURE_PARITY_MATRIX.md.

The project is a tested local beta, not an accepted full replica or production launch.

## Dedicated Repricer refinement verification

The starting `b414f34` baseline was rerun before changes: 102 checks / 15 browser tests. The revised full suites pass 125 checks / 16 browser tests; no test was removed or screenshot tolerance weakened. The intentional Repricer layout baseline was reviewed and updated, while dashboard/PPC baselines remain stable. Empty-state visual tests fix the browser date so rolling 30-day analytics do not cause unrelated future-day diffs. The existing injected-invalid-money test deliberately logs its handled React error.

New checks cover profile duplication/edit/deletion, unassignment, inherited formulas and fixed overrides (including unsolvable inherited formulas), profit/margin/ROI at candidate fees, non-recoverable inclusive GST, separate SKU strategies, progressive profit tests, sales hold tolerance, liquidation pace/goal/date, stale/missing/protected/stopped/scheduled states, landed threshold shipping, median/initial envelopes, ownership coverage, transactional projection pruning and preserved audit history. Browser coverage includes missing-date validation, a detailed cost/competitor/history dialog, filtered product selection and 320px containment. The built-app smoke passed with HTTP 200, healthy fixture API, CSP and no browser errors.

Synthetic production-asset catalog measurements (one local Chromium run; ten orders per SKU): 100 products / 4,200 financial events rendered in 1,026ms and searched in 55ms; 500 / 21,000 rendered in 911ms and searched in 80ms; 1,000 / 42,000 rendered in 1,427ms and searched in 141ms. No browser errors occurred and no data was persisted. These are bounded interactive measurements, not a concurrency/throughput guarantee. An earlier generator that duplicated the complete fixture history exhausted the Node benchmark process's memory; this failure is not counted as an application pass. Full-history aggregate payload scaling remains open. Evidence is `artifacts/repricer-reference/catalog-performance.json` and the reproducible script.

Both public September articles and the demo were inspected at 1440 × 900. The demo exposed loading/maintenance confirmation, not an actual Repricer. No Sellerboard same-screen Repricer pixel comparison or actual authorized Amazon pricing request passed. REPRICER_REFERENCE_AUDIT.md distinguishes documented behavior, approximation and remaining acceptance.
