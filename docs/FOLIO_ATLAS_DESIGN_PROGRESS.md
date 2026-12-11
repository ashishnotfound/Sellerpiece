# Folio × Atlas implementation

Branch `codex/folio-atlas` starts at the approved studies in `1510359`. Source commits `2381c0a` and `5de162e` implement the default and the operational compositions. Commit `e4102de` fixes keyboard focus timing in shared menus. The previous qualified application is available at `fc57852` and the prior branch includes its evidence. The [approved gallery](../design-review/index.html) records the design reference.

## What changed

- Appearance uses the existing versioned, actor- and tenant-scoped key. A new or reset workspace gets Folio × Atlas, Light and Aurora. Stored Hybrid, Original, chart and theme choices still parse. A stored record from before the look setting retains the original compatibility fallback. [Preference checks](../reports/folio-atlas/preferences.json)
- Overview pairs revenue with recorded spending on desktop. Business insights and settlements share the next ledger column with the calendar. Aurora uses a diagonal texture, signed series colours and the existing visual intensity. The selected theme supplies surface and foreground colours. The serif treatment is reserved for prominent figures and suitable headings.
- Sales Intelligence uses a desktop chart-tool column and a compact mobile control group. Metric, interval and chart geometry stay immediately available. Chart settings discloses appearance, linked metrics, comparisons and applicable indicators. Selecting a chart continues through the existing data and inspection components.
- Catalog uses the existing paginated records, sortable desktop ledger and detail drawer. Mobile rows label identity, SKU, ASIN, marketplace and price. Catalog-wide search stays primary and Filter current page discloses the separate local operation. Keyboard and touch users can reach the sort controls.
- Financial workspaces share a continuous summary band and aligned financial columns. Editing workspaces distinguish the draft preview from writable fields. Operational overviews emphasize the status introduction and actions. Settings keeps its index beside the form on desktop and uses a horizontal section selector on mobile. Reports separates configuration from saved outputs. Research separates evidence inputs from contextual information.
- Authentication and onboarding use a quieter account form with an editorial title and supporting context. On desktop the form comes first. Connection screens reuse the updated title and constrained reading width.
- Compact INR totals in the crore range now display a grouped number of crore instead of a compound ICU abbreviation such as KCr. Hover, keyboard and touch inspection still expose the exact signed amount and minor units.
- There are no backend, cloud, provider, protected-listing or marketplace-operation changes.

## Visual evidence

[Previous Hybrid Overview](../reports/premium-ui-polish/Obsidian-1440-Overview.jpg) · [Approved Folio study](../design-review/captures/folio-1440-Overview.jpg) · [Implemented Light Overview](../reports/folio-atlas/Light-1440-Overview.jpg) · [Obsidian Sales Intelligence](../reports/folio-atlas/Obsidian-1440-Sales-Intelligence.jpg) · [Mobile Catalog](../reports/folio-atlas/Light-390-Catalog.jpg) · [Previous mobile onboarding](../reports/premium-ui-polish/onboarding-390.jpg) · [Current mobile onboarding](../reports/folio-atlas/onboarding-390.jpg)

The [capture gallery](../reports/folio-atlas/index.html) contains 162 initial-viewport captures covering 27 routes at three widths in Light and Obsidian. None had document-level horizontal overflow. The mobile Catalog fixture separately exercised [loading](../reports/folio-atlas/Catalog-loading.jpg), [failure](../reports/folio-atlas/Catalog-failed.jpg), [empty results](../reports/folio-atlas/Catalog-empty.jpg) and [record inspection](../reports/folio-atlas/Catalog-drawer.jpg). At 120% text scale the ring displays −₹1,234.57 crore for the synthetic negative ₹12,34,56,78,901.23 example, with the exact value available for inspection. [Currency receipts](../reports/folio-atlas/text-scaling.json)

The read-only local preview uses synthetic records. Overview startup was checked from a fresh document in Light and Obsidian at 1440, 768 and 390 px. All six cases used seven scoped reads and zero full-workspace reads. The eight mobile accessibility samples for Spending, Calendar, the chart toolbar and the fees table reported zero WCAG 2/2.1 A/AA axe violations. [Route measurements](../reports/folio-atlas/measurements.json) · [Accessibility checks](../reports/folio-atlas/accessibility.json)

## Remaining acceptance

1. Review the real financial, analytical, product and setup screens with product owners at their preferred text size and density. Retain the user's explicit look when making subsequent refinements.
2. Qualify the below-fold Command Center's named layouts, reorder and collapse interactions visually under the new look. The browser suite covers their behavior. Recheck the expanded sidebar and keyboard commands with extreme custom accent and panel settings.
3. Capture populated and failed states for the listing image editor, protected drafts, bulk mapping and row-level validation. Verify interrupted automation recovery, repricer approvals and PPC budget review. The reusable surfaces apply to these workflows, while full visual sign-off for their individual steps remains open.
4. Validate long multilingual labels, large mixed-currency settlement histories, narrow mobile tables, screen-reader navigation and target browser/device coverage. Research provider configuration, report-generation failures and authenticated Amazon connection states need representative fixtures for final visual review.
5. Continue integrating legacy module reads only against separately qualified scoped contracts. Current performance evidence covers the local fixture and cannot establish production latency.

## Local qualification

Vitest passed 625/625 in 94 files (189.50 seconds). Final Playwright result: 106 passed (7.5m). TypeScript, ESLint, production and serverless builds passed. The first full browser run exposed a focus race after opening a menu using ArrowDown. The implementation synchronizes focus before the next key event. Both affected regressions passed three consecutive times each before the complete suite rerun.

Three fresh synthetic Overview loads transferred 20,757 bytes over seven scoped reads, equal to the previous local measurement. The median ready time was 1,055 ms. Revealing Financial Pulse took a median additional 528 ms and the Command Center read seven scoped responses totaling 15,648 bytes. These local samples include fixture and browser overhead. [Performance measurements](../reports/folio-atlas/performance.json) · [Command Center](../reports/folio-atlas/Command-Center-1440.jpg) · [Connection recovery](../reports/folio-atlas/Amazon-connection-390.jpg)
