# SellerPiece interface exploration · R1

Status: **01 · Precision selected by the owner**. Precision is now wired into the branch's actual Dashboard, still pending build/test/hosted review before merge.

## Objective
Replace the recognizable Sellerboard-inspired layout with a distinctive SellerPiece visual system. Visual direction: Ramp's presentation ambition + Raycast's low-latency interaction standards + Impeccable's design discipline. References are for principles, **not** replication.

## Brand
- Product name: **SellerPiece**. Retire visible Ledgerboard/Seller Plus brand references in active app surfaces.
- Chosen logo concept: strong professional wordmark; P integrates a subtle adventurous wave / straw-hat gesture as a quiet One Piece homage. **Current CSS mark is an interim rendition**, not a final vector identity.
- Do not introduce licensed character artwork, One Piece logos, pirate skulls or existing trademark artwork.

## Reviewed app-shell directions
1. **Precision**: light finance-first dashboard, expanded readable sidebar, clear hero and operational focus. Most approachable.
2. **Command**: dark compact left rail, high data density, clear contextual actions. Most efficient for experienced sellers.
3. **Studio**: horizontal product navigation, large editorial headline, asymmetric dark chart and warm neutral surfaces. Most distinctive.

The owner selected **Precision (01)**. The browser-review prototype is a separate, self-contained HTML artifact produced during exploration. It intentionally uses illustrative values and does not access production data. Do not commit its sample data into business APIs. The promoted `PrecisionOverview` uses the existing `analytics`, `groupedAnalytics`, and `ProductsTable` implementations instead.

## Non-negotiable functional requirements
- Keep existing routes and feature modules functional. No decorative buttons that claim working API operations.
- Preserve owner admission, authentication, tenant permissions, retry/recovery, approval gates, and disabled Amazon writes / paid AI in staging.
- Preserve explicit data provenance and incomplete-dataset warnings in `src/pages/Dashboard.tsx` and `src/App.tsx`. Missing metrics must remain unavailable, never silently treated as zero.
- Inventory must distinguish merchant-fulfilled and FBA quantities. Never aggregate unlike quantities without qualification.
- Existing dates, currencies, exports and product financial calculations must behave as before.
- Add quick actions only when routed to real existing functionality. Staging must not imply live integrations have completed.

## Acceptance checklist before a production rollout
- [x] Owner chose 01 · Precision for the app shell/dashboard direction.
- Define design tokens in one system (type scale, spacing, surfaces, accent, motion, contrast).
- [x] Implement the Precision overview using **existing** workspace models and finance functions; no demo financial constants.
- [ ] Run and visually approve the actual React implementation in a browser, including real fixture and provisional Amazon states.
- All existing dashboard views remain accessible during migration and data completeness gates still apply.
- Keyboard support, search, filters and dialogs verified in browser.
- Test viewport widths 320, 390, 768, 1024, 1440 and reduced motion.
- Check fixtures vs real import behavior, empty states and large catalog responsiveness.
- Run repository `npm run build`, `npm test`, `npm run lint` and relevant Playwright E2E suites before merge.
- Confirm user-facing brand text and accessibility labels are SellerPiece.

## Current branch scope
Changes now include the approved Precision overview as the default dashboard view, more readable SellerPiece app chrome, existing live filters, existing product table and functional links to live workspaces. Legacy dashboard views remain available. Backend and SP-API code are unchanged. The approved logo image still needs a separate production-quality vector asset.
