# Sellerboard public reference inventory

Research date: 13 October 2026. Implementation identity: Ledgerboard. This is independent code and artwork, with no SellerPlus dependency and no Sellerboard branding or proprietary application assets in the shipped bundle.

## Evidence and access limits

- [Public website](https://sellerboard.com/): feature descriptions, dashboard examples and demo link inspected.
- [Knowledge base](https://help.sellerboard.com/): 37 publicly linked article/category URLs retrieved successfully. Titles and section headings are recorded in `docs/reference/public-inventory.json`. Retrieval is not a claim that every described interaction was exercised.
- [Profit dashboard](https://help.sellerboard.com/tiles-view/): article text and published Tiles, Chart and P&L screenshots inspected.
- [Products](https://help.sellerboard.com/2-1-2-products/): cost periods, FIFO/weighted average, tags, product groups, shipping, imports and visibility documented.
- [Inventory planner](https://help.sellerboard.com/3-1-1-analyzing-and-automating-ppc/): velocity, stock coverage, reorder planning, prep stock and purchase/shipment links reviewed.
- [PPC dashboard](https://help.sellerboard.com/2-2-1-ppc-dashboard/): hierarchy, chart summary, campaign metrics, recommendations and export reviewed.
- [General settings](https://help.sellerboard.com/general-settings/): tax, pick/pack, calculation, retention and miscellaneous settings reviewed.
- Public demo navigation reached a two-factor verification screen. No verification code was requested. Other public retrieval also showed maintenance/robot confirmation. No private API or authenticated application was inspected.
- Video pages and tutorial headings were inventoried. Video playback/transcripts were not reviewed.

## Verified visual inventory

| Reference | Original dimensions | Observations | Verification limit |
|---|---:|---|---|
| Published Tiles screenshot | 1706 × 501 | White ~60px header; Dashboard + five view tabs; gray search field; period/marketplace/currency; five tiles with blue-to-green headers; More disclosure; tab underline | A published fixture screenshot, dated 2029; not a live app capture |
| Published Chart screenshot | 1705 × 692 | Column/line chart, light horizontal grid, configuration and legend, cost/profit summary on right | Tooltips and configuration behavior documented, not exercised |
| Published P&L screenshot | 1705 × 578 | Dense financial rows, horizontal period columns, selected period shading, negative costs and total column | Row expansion documented, not exercised |
| Demo authorization gate | Browser observation | Two-factor authentication request | App behind gate inaccessible |

The tile region is 1668 × 342 at x=17, y=143 in the original published screenshot. The local capture uses a 1922 × 1080 viewport so the corresponding component has the same dimensions. Reference PNGs reside locally under `docs/reference`; they are ignored by Git and are never used by application rendering.

## Navigation evidence

Knowledge base categories establish Profit (dashboard, products, shipping, expenses, search terms, LTV, cashflow, reports), PPC (dashboard, recommendations, log, bid/keyword automation), Inventory (planner, purchase orders, reseller workflow, shipments, suppliers), Autoresponder (campaigns/products/orders), reimbursements, alerts and settings. The exact expanded sidebar dimensions and responsive collapse rules cannot be verified from the published dashboard crops. Ledgerboard's sidebar is independently organized around implemented modules; it does not represent verified sidebar parity.

## Design observations

White surfaces, restrained blue active states, thin gray separators, square financial tiles, dense tabular information, compact controls, and five distinct period colors. The published screenshots use different fixture currencies and date labels from the local INR-first fixtures. Local text and header colors are darker to meet automated WCAG contrast checks. The local mobile layout is independently implemented and tested; Sellerboard mobile behavior is unverified.

## Conflicting reference details

The marketing page mentions constant COGS, while the newer Products help article says the legacy constant method is no longer available. Ledgerboard implements date-effective cost periods and documents FIFO/weighted average as missing. Likewise the public tile screenshot contains a month forecast; the local fourth tile is an explicitly labeled selected period, not a claimed forecast.

## Repeatable research and comparison

`npm run reference:research` refreshes the article metadata inventory. Public screenshot URLs are supplied in `DESIGN_SYSTEM.md`. `npm run visual:capture` crops the original tile reference and captures the same-size local tile component. `npm run visual:compare -- reference.png local.png output-folder` produces a pixel diff and JSON report. Unequal dimensions fail instead of silently resizing.

Current comparison: 23.2367% different pixels. This is evidence of material remaining differences, not a visual acceptance pass. Reference article screenshots cannot replace complete screen captures from an authorized demo.
