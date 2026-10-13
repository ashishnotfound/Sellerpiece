# Test results — 13 October 2026

## Executed checks

| Check | Result | Evidence / scope |
|---|---|---|
| `npm test` | **78 passed**, 14 files | Previous checks plus cash independence/opening/closing/forecast, idempotent receipts/tombstones, reconciliation, chart grouping totals, ten report types, Excel reopening, PDF generation, saved definitions and new migration/RLS boundaries |
| `npm run build` | **Passed** | TypeScript check and production Vite build. Main JS ~304KB; charts and cashflow lazy-loaded; fonts self-hosted. Excel ~929KB and PDF libraries load only when requested; large export-chunk warning remains visible |
| `npm run lint` | **Passed** | ESLint / TypeScript rules, no errors |
| `npm audit --json` | **0 known vulnerabilities** | Checked installed/locked dependency graph; not a blanket supply-chain certification |
| `npm run test:e2e` | **12 passed** | Windows Chromium browser; fixture servers on separate ports/files; final run passed without updating snapshots |
| Automated accessibility | **Passed for implemented pages** | Axe WCAG2A/AA/2.1AA tags on dashboard and all nine other pages; not a manual screen-reader certification |
| Responsive layout | **Passed** | 320, 768, 1024, 1440 × 900; no document overflow; table scrolling is contained |
| Local screenshot regression | **Passed** | Reviewed intentional chart grouping layout change, updated Chart baseline without tolerance changes; final full run passed without updates |
| Built-app browser smoke | **Passed** | Port 3001 served built assets, lazy Chart/Cashflow and real Excel/PDF downloads; HTTP 200, API healthy, CSP present and no browser errors |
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

## Database checks

The actual SQL migration runs in embedded PostgreSQL (PGlite), using test auth roles and a minimal auth schema. Checks include tenant read isolation, cross-tenant insert/update rejection, membership self-escalation rejection, viewer write rejection, anonymous denial, 20 separate sellers, financial-event uniqueness, private credential and RPC restrictions, OAuth expiry/replay, atomic purchase receipts, and atomic cost/history/audit rollback.

This does **not** verify Supabase Auth, PostgREST, cookie refresh against a real instance, advisor output, RLS under every production JWT claim, backups or concurrent seller load. Docker/psql are unavailable and the full local Supabase stack was not launched.

All three migrations execute in the PostgreSQL harness. Added checks cover cash/settlement/saved-report tenant isolation, denied direct client cash writes, atomic receipt/audit replay, rejection of receipt mutation and changed replay, and protection of removed cash tombstones.

## Visual evidence

`artifacts/screenshots` contains desktop module images, four responsive dashboard captures and a wide reference-aligned dashboard. `artifacts/reference-comparison` contains the published crop, local crop, diff image and JSON report. The local baselines live in `tests/e2e/visual.spec.ts-snapshots`.

Material differences include independent fixture currency/values/dates, accessible color contrast, unsupported forecast tile, custom shell and unverified private layouts. Chart/P&L screenshots were inspected but corresponding full-reference pixel comparisons are not complete. No pixel-perfect claim is made.

## Not executed / remaining acceptance

- Live Amazon consent, token rotation/revocation, API imports, advertising reports or financial settlement reconciliation.
- India GST/TCS/TDS/COD/Easy Ship actual settlement tests or all Amazon fee categories.
- Full Supabase auth lifecycle, actual staging/production migrations, deployment, CI hosted run, Docker build, backup/restore drill or operational load test.
- Missing modules listed in FEATURE_PARITY_MATRIX.md.

The project is a tested local beta, not an accepted full replica or production launch.
