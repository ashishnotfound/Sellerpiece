# SellerPiece interface system

## Current direction

**01 · Precision** is the owner-selected application shell and dashboard direction. It is a light, warm-neutral interface with restrained operational green. `src/styles.css` owns the `--sp-*` semantic tokens, `src/precision-system.css` applies them to shared workspace controls, and `src/pages/precision-overview.css` styles the dashboard. Existing module CSS continues to own feature-specific layouts and behavior.

The earlier Sellerboard-influenced UI remains available through the legacy Dashboard views while equivalent Precision capabilities are checked. This document describes the current source branch, not the deployed R4.0A runtime.

## Foundation

The continuing workbench revision replaces the always-visible sidebar with a five-area top map (Overview, Operations, Catalog, Growth, Finance), contextual page links, an on-demand complete tool drawer, and a four-action mobile dock. Every previous hash route remains available. The dashboard now leads with a recorded-sales trend, a compact financial ledger, and factual links to order, inventory, and product records. The old Dashboard views remain available as separate tabs. `src/workspace-shell.css` owns the new shell tokens and responsive rules; `src/pages/precision-overview.css` owns the overview composition.

Live previous-period comparison appears only when the recorded import window covers that entire period. The existing provisional Amazon import gate still suppresses the Precision overview when imported data is incomplete. The review links show record counts, not inferred risk or profit.

- **Type:** self-hosted Open Sans with 14px application body text, 13px data tables and controls, and 12px secondary labels. Financial values use tabular numerals where available.
- **Surfaces:** warm off-white canvas, white working panels, subtle green-gray borders, and restrained radii. Dense data and long tables scroll within their regions on small screens.
- **Color:** dark ink for primary content, muted dark green-gray for supporting text, and deep green for primary actions and positive operational emphasis. Negative or unavailable values retain explicit text, not color alone.
- **Spacing:** shared `--sp-space-*` scale and control/panel radius tokens. Motion is short and useful, with a reduced-motion override.
- **Focus and navigation:** visible `:focus-visible` rings, grouped sidebar routes, mobile drawer, skip link, and searchable Ctrl/⌘+K route palette. Existing hash deep links remain valid.
- **Data and finance:** dashboard values come from existing workspace analytics. Source/freshness and provisional import warnings are visible; unavailable financial metrics stay unavailable. Tiles, Chart, P&L, Map, and Trends remain reachable.

## Brand

Visible application, public-site, export and local email-template copy uses **SellerPiece**. The CSS P/wave mark and `public/favicon.svg` are explicitly temporary renditions. The approved final logo asset was not present in the repository; replace these only when the owner supplies or approves the actual vector. Internal compatibility identifiers, contracts and storage keys retain their existing names.

## Verification boundary

The source branch is separate from the deployed R4.0A Preview runtime. Browser, unit, lint and build results for this redesign belong in `TEST_RESULTS.md` and the current development handoff. Engineering tests do not establish real owner signup, Amazon authorization, or financial reconciliation acceptance. No production deployment is implied by this design system.
