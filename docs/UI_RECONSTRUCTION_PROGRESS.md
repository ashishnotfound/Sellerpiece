# Secondary page reconstruction

Local branch `codex/secondary-reconstruction` was created from refinement commit `7c0c495dc4210387338ce292f5b2626915aa3fa1`. The qualified branches and supplied prototype remain available for rollback and visual comparison. The approved Overview still uses its existing component and stylesheet.

## Implemented workspaces

- Sales History uses scope-wide finance metrics, textured day bars, metric switching, collection-wide Amazon order identifier search, visible column controls, cursor pagination and an order details drawer. The existing orders workspace supplies exports.
- Settlements uses a bounded server summary across the selected scope, a paired payout chart and operational side panel, a detailed history table and a settlement drawer. Unknown receipt amounts are marked separately. Reconciliation and export open the existing cashflow workspace.
- Bulk Operations uses lightweight workspace bootstrap and the existing authenticated jobs API. The redesigned index includes page-scoped job counts, file selection and drop handling, the import workflow, and progress and status in job history. Server validation and approval remain authoritative.
- Catalog and Stock have contextual headings and record drawers. Catalog searches names, SKUs and ASINs before cursor pagination.
- Profit & Loss has a summary strip, net sales trend, detailed statement and operating expense breakdown. Returns & refunds shows the financial impact and keeps the separate refund and reimbursement ledgers.
- Listing Manager and Create Listing use lightweight startup. The editor retains its form sections and existing validation and adds a preview based on the current draft. The manager offers a small scoped inventory observation sample and links to the paginated stock view.

## Local visual evidence

The isolated preview at `http://127.0.0.1:5320/app` serves explicitly synthetic data, including 420 orders, 45 products, 19 settlements and 13 bulk jobs. It runs through an ignored local adapter. The production code contains no synthetic business records.

| Workspace | Desktop | Mobile |
| --- | --- | --- |
| Overview reference | [1440 px](../artifacts/reconstruction/overview-1440.png) | [390 px](../artifacts/reconstruction/overview-390.png) |
| Sales History | [1440 px](../artifacts/reconstruction/sales-history-1440.png) | [390 px](../artifacts/reconstruction/sales-history-390.png) |
| Settlements | [1440 px](../artifacts/reconstruction/settlements-1440.png) | [390 px](../artifacts/reconstruction/settlements-390.png) |
| Bulk Operations | [1440 px](../artifacts/reconstruction/bulk-jobs-1440.png) | [390 px](../artifacts/reconstruction/bulk-jobs-390.png) |
| Catalog | [1440 px](../artifacts/reconstruction/catalog-1440.png) | [390 px](../artifacts/reconstruction/catalog-390.png) |
| Stock | [1440 px](../artifacts/reconstruction/stock-1440.png) | [390 px](../artifacts/reconstruction/stock-390.png) |
| Profit & Loss | [1440 px](../artifacts/reconstruction/profit-loss-1440.png) | [390 px](../artifacts/reconstruction/profit-loss-390.png) |
| Returns & refunds | [1440 px](../artifacts/reconstruction/returns-refunds-1440.png) | [390 px](../artifacts/reconstruction/returns-refunds-390.png) |
| Listing Manager | [1440 px](../artifacts/reconstruction/listing-manager-1440.png) | [390 px](../artifacts/reconstruction/listing-manager-390.png) |
| Create Listing | [1440 px](../artifacts/reconstruction/create-listing-1440.png) | [390 px](../artifacts/reconstruction/create-listing-390.png) |

## Open scope

Repricing, Advertising, Automation, Reports, Settings, and Research still need individual visual reconstruction and acceptance. Secondary table sorting remains page-local. Orders expose the available product identifier and do not yet have joined thumbnail or listing metadata. The existing exports and reconciliation actions open their established workspaces. Job counts are explicitly limited to the job history page. No cloud environments were changed.

## Verification

Eight frontend HTTP contract tests and 14 focused Playwright tests passed, along with TypeScript, ESLint and the production and serverless builds. The final preview sweep recorded zero full workspace reads on the ten captured routes. All ten fit at both capture widths and returned no WCAG 2.x A/AA axe violations in the sampled mobile view. Browser checks exercised collection search, the order drawer, metric selection, independent chart failure and retry, empty results, and valid and invalid bulk file selection.

[Browser audit](../artifacts/reconstruction/audit.json) · [Empty search](../artifacts/reconstruction/sales-empty-390.png) · [Independent chart recovery](../artifacts/reconstruction/sales-error-390.png)
