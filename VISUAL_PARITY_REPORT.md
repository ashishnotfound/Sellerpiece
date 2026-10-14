# Visual parity report

13 October 2026. Full visual acceptance remains open. Published help images are reference evidence, not application assets. Local screenshots use independently generated fixtures and identity.

| Screen | Reference evidence | Local evidence | Status |
|---|---|---|---|
| Dashboard Tiles | Published 1706 × 501 image, inspected | 1922 × 1080 viewport; matching 1668 × 342 tile crop | Compared; 23.2367% different pixels in initial run, not visually matched |
| Dashboard Chart | Published 1705 × 692 image, inspected | Windows 1440 × 900 browser capture and regression baseline | Implemented; grouping control reviewed; exact reference match unverified |
| Dashboard P&L | Published 1705 × 578 image, inspected | Browser workflow and module layout | Implemented; full crop comparison pending |
| Products, Orders, Expenses, Inventory, Advertising, Returns, Reports, Alerts, Settings | Public article descriptions; private layouts inaccessible | Desktop captures and automated accessibility checks | Implemented subsets; private visual parity unverified |
| Cashflow | Public article description; interactive screen inaccessible | Cashflow desktop capture plus narrow viewport overflow check | Implemented subset; reference visual match unverified |

Comparison settings: PNG pixelmatch threshold 0.1, anti-alias differences excluded, no automatic resizing. The initial Tiles crop has 132,555 different pixels out of 570,456. Different fixture values, currency, accessible contrast and missing reference forecast behavior contribute. A local screenshot regression pass establishes consistency with our reviewed implementation, not equivalence to Sellerboard.

Chart differences remain material: reference metric configuration and multiple series, right units axis, circular points, top legend, wider summary with expandable rows, refund percentages and sessions are not fully reproduced. Sidebar hierarchy and responsive reference behavior remain unverified. No protected logos or screenshots ship in the interface.

The updated local chart baseline must be reviewed when controls or geometry intentionally change; do not weaken screenshot tolerances to pass a test. Evidence lives in `artifacts/screenshots`, `artifacts/reference-comparison`, and `tests/e2e/visual.spec.ts-snapshots`. See TEST_RESULTS.md for the latest executed regression status.

## Repricer and PPC continuation

The three added pages have reviewed Windows 1440px empty-state baselines in `tests/e2e/automation-visual.spec.ts-snapshots`. The same check verifies all three at 320px without document overflow. Populated Repricer/PPC Automation workflows have separate captures and axe checks. Shared table scroll regions are keyboard focusable; narrow toolbars and tabs wrap or scroll within their containers. These are local regression baselines: private Sellerboard repricer/PPC screens were unavailable, so their exact visual parity remains unverified.

## Dedicated Repricer refinement — 14 October 2026

Public article/demo captures use the same 1440 × 900 viewport as local captures. The public images are editorial artwork and the demo remains a maintenance/loading confirmation page, so no valid same-screen Sellerboard Repricer pixel comparison is available. Typography, shell, colors and table conventions were preserved; Profiles, filtered metric cards, effective limits and the product detail dialog were refined around documented behavior. No protected reference asset is shipped.

Reviewed captures include `repricer-win32.png`, `artifacts/screenshots/repricer-1440.png`, `repricer-profile-1440.png` and `repricer-details-1440.png`. Only the intentionally changed Repricer baseline was updated; PPC and dashboard baselines retain their comparison settings. The complete browser run verifies these baseline images without updates, plus narrow layout, keyboard table regions and axe. The detail chart has a readable legend and a table alternative. Private modals, spacing, fonts, fields and responsive behavior remain unverified; see REPRICER_REFERENCE_AUDIT.md.

## Repricer profile experience

The latest presentation is original and informed by publicly documented behavior. Private Sellerboard Repricer navigation, profile editor, product selector and per-SKU pricing dialog are still inaccessible and visually unverified. The existing font, color, table and modal conventions are retained. Advanced controls are collapsible; irrelevant liquidation and formula fields are hidden while their values remain preserved. Products has separate min/max columns and wrapping row actions. The selector uses existing category illustrations with explicit disclosure; no source product photograph or fulfillment method is fabricated.

Reviewed local evidence: `artifacts/screenshots/repricer-simple-profile-1440.png`, `repricer-simple-profile-1024.png`, `repricer-profile-list-1440.png`, `repricer-add-products-1440.png`, `repricer-edit-pricing-1440.png`, `repricer-edit-pricing-320.png`, `repricer-live-preview-1440.png` and `repricer-enrolled-products-1440.png`. The profile dialog was checked at 320, 768, 1024 and 1440 pixels; populated pricing passed narrow-layout and automated accessibility checks. Only the intentional Repricer empty-state baseline changed; PPC/dashboard images and screenshot tolerances were retained. These are local regression comparisons, not Sellerboard pixel comparisons.
