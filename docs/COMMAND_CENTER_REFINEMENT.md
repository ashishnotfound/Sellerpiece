# Business Command Center refinement

Local application source `4a4b876ceb75ebc982af13798f1d06231de66d6b` on `codex/unified-hybrid-ui`.

The Command Center extends the existing below-the-fold Overview workspace. Hybrid Light remains the default. The first Overview viewport and the existing approval and marketplace-operation boundaries are preserved.

## Implemented

- Financial Pulse shows precise values, equal-length comparisons, signed changes and metric-specific links. Sparklines expose dates and values on hover, touch and keyboard. Missing manufacturing costs suppress the whole net-profit chart for that scope and show the cost review action. A prior period without activity has no percentage comparison. Individual missing days are gaps.
- The Business Intelligence and Action Centre groups recorded stock risks, missing costs, failed sync attempts, settlement discrepancies and available recommendation job states. It distinguishes recorded issues from findings for review and historic job recommendations. Actions open existing workflows. The timing, scope and amount shown reflect the available records.
- Product Performance pairs the ranking with an attention list at approximately 65/35 on wide layouts. Rankings cover net sales, net profit, margin, units and net-sales growth. Growth requires a positive prior-period baseline. Other ranks use one current read and reuse authorized product details. Selecting a product opens an inspection drawer. Stock risks and negative net profit populate the attention list. Known estimates are labeled.
- Inventory Health uses clickable distribution segments and selectable category controls. Each category loads up to four matching examples from the bounded health response. Recorded stock and unconfirmed quantities stay distinct. Stock leads into the existing workspace for further inspection.
- Recent Adjustments compares recorded refunds and reimbursements, identifies when financial amounts may be estimated, and links into the ledger and fees workspaces. A settlement count links to the existing reconciliation view. Estimated opportunities are separate from recorded adjustments.
- Layouts support collapse, visibility, order, sizing, presets and named saves through the existing workspace-local preference keys. Older saved layouts retain their sections and ordering. The new integration cards start hidden in older saves. Resetting loads the revised default.

## Integration boundaries

- Keyword Intelligence links to Research for supported keyword discovery and saved groups. Ranked observations require an authorized, tenant-scoped source with marketplace, tracked term, ASIN, capture time and comparable historical positions. The tile exposes the current unavailable state until a source is qualified.
- Reyo Pack requires an authorized, tenant-scoped order and fulfilment feed with stable order IDs, recorded packing and label states, event times and source freshness. Label processing and order actions stay in their own existing approval and permissions flow when a connection becomes available.
- Product-level advertising efficiency, return rates, keyword and competitor alerts, estimated stockout timing and overstock classification require qualified source data. The product drawer uses the authorized catalog fields available to this API. Product thumbnails require an approved media association. Potential missing reimbursements and individual fee adjustments require source-specific classification.

## Local verification

TypeScript, ESLint and production and serverless builds passed. A broad test edit initially applied the Command Center summary-request matcher to Studio's full-series comparison. The matcher was restored to the original Studio contract. The focused rerun passed that Studio check and all three Command Center cases.

The synthetic Chromium checks cover the Command Center at 1920, 1440, 1280, 1024, 768 and 390 pixels in Hybrid Light. The ranking menu was opened and hovered in Obsidian, Graphite, Midnight, Forest and System. The sampled views had zero viewport and Command Center overflow and zero scoped WCAG A/AA axe violations.

| Synthetic median of three fresh local navigations | Previous UI | Refined UI |
| --- | ---: | ---: |
| Initial Overview scoped requests | 7 | 7 |
| Initial Overview response bytes | 20,757 | 20,757 |
| Initial Overview legacy workspace reads | 0 | 0 |
| Post-reveal scoped requests | 5 | 7 |
| Post-reveal scope response bytes | 12,651 | 15,648 |
| Overview ready | 966 ms | 992 ms |
| Financial Pulse ready after reveal | 877 ms | 906 ms |

The two added post-reveal reads supply comparison totals and settlement counts. The comparison omits daily records and categories. The settlement read omits its timeline and upcoming list. Ranking payloads share product details by ID. The lazy Command Center JavaScript chunk grew from 23.81 kB to 39.15 kB minified. It still loads after reveal. These local timing samples include browser and fixture overhead and do not qualify managed database latency or production load. [Performance receipt](../reports/command-center-refinement/performance.json) · [Visual checks](../reports/command-center-refinement/visual-verification.json)

[Desktop Financial Pulse and Action Centre](../reports/command-center-refinement/light-1440-pulse-and-actions.jpg) · [Desktop product rankings](../reports/command-center-refinement/light-1440-products.jpg) · [Mobile Financial Pulse and actions](../reports/command-center-refinement/light-390-pulse-and-actions.jpg) · [Mobile inventory inspection](../reports/command-center-refinement/light-390-inventory.jpg) · [Obsidian ranking menu](../reports/command-center-refinement/obsidian-1440-rank-menu.jpg).

[Product growth inspection](../reports/command-center-refinement/light-1440-growth-drilldown.jpg). Some investigation links open a module landing page. Exact filters and product context currently carry through only where the destination supports them.

Standalone Vitest passed 625/625 tests in 94 files (165.58 seconds). A concurrent run hit the five-second history-workload deadline. The final full Playwright run passed 101/102 in 8.3 minutes. The emergency-stop test missed its 1.5-second module-request deadline and passed in isolation with the original assertion. All 102 browser cases passed across those runs.
