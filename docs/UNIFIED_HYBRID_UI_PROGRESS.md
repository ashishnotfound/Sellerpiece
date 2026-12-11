# SellerPiece unified Hybrid UI

## Local implementation

Application source `16d3b20c32b318460516a1ec8ca9e3becf98a129`.

The `codex/unified-hybrid-ui` branch starts at documentation commit `bb6412d`, which preserves the application source qualified at `70ce37f`. The prototype is the reference for the layout and navigation. The Hybrid Overview and the earlier Zentra direction guide surfaces and chart texture. The supplementary references informed command and analytical interactions. [Hybrid design report](HYBRID_DESIGN_SYSTEM_PROGRESS.md) · [Linear](https://linear.app/) · [Raycast](https://www.raycast.com/) · [Vercel](https://vercel.com/) · [TradingView chart synchronization](https://www.tradingview.com/support/solutions/43000629992-how-to-sync-the-charts-of-my-layout/)

- New or invalid preferences resolve to Hybrid Light, Aurora and the existing blue accent. The existing expandable navigation starts compact. Appearance → Preview defaults → Apply appearance saves the new defaults for the actor and workspace. Older version-one preferences without chart fields retain Original and Follow layout. Authentication and workspace startup use the light canvas while account identity resolves. The shell applies saved preferences on its first render.
- Shared interactive controls cover the workspace selector, summary filters, Studio chart controls and embedded financial filters. Dropdowns open in the browser's top layer, with viewport-aware placement, selected-item focus, arrow keys, Home, End, Escape and focus restoration. Legacy routes embedded in `/app` use the shell's account and notification controls. The embedded help action and Dashboard view tabs are still available where rendered.
- Semantic surface, border, status and text tokens reach embedded workspaces, drawers, table rows, help and dialogs. Numerical tables use tabular figures. Shared controls use themed hover and focus treatments. Bulk Jobs and the embedded Local Bulk Builder share a file chooser and drop area.
- Studio can show a heatmap, including explicit unavailable cells, and a linked second metric on its own scale. The charts share the visible date window and selected period. Both use the existing financial response. Saved views retain the linked metric through the existing version-one read and storage model. The primary-series CSV retains its existing contract.
- Sales History supports a current-page CSV from scoped records. The file identifies minor-unit amounts and includes currency. The order collection accepts date sorting in either direction with marketplace and record ID tie-breaks. Sorting resets paging and cursors stay bound to the filters and direction. Column sorts still act on the visible page.
- Amazon fees and Expense history pair the existing record collections with an independently loaded reconciled summary, daily chart and contextual investigation. Expense categories use the finance engine's recurrence allocation. Wider date filters still work on the record collections with a 366-day summary limit. Cashflow, PPC and repricer chart axes and tooltips use the shared theme tokens.
- Repricer, PPC Manager and PPC Automation show the existing operating mode, available current recommendations and loaded execution count with links into their existing workflows. Advertising uses the shared chart appearance tokens for the recorded-day series and adds keyboard-selectable days and contextual investigation. The investigation shows the authorized chart scope and the existing provider-setup state.

## Authenticated visual checklist

Each listed route has desktop and mobile captures in Hybrid Light and Hybrid Obsidian. The review considers alert or empty states, theme contrast, chart or form readability, and the existing next action. The optional browser matrix writes filenames, width, theme, document overflow, observed read counts and alert text alongside the screenshots.

| Route | Reviewed surface | Open work |
| --- | --- | --- |
| Overview | Initial revenue, daily calendar, spending, insights, settlements, shell | Original and Hybrid remain separate available appearances. Full approved-baseline pixel comparison belongs in final visual sign-off. |
| Business Command Center | Reveal, configurable cards, named layouts and operational counts through existing browser coverage | Authorized product-media join, filtered Stock and alert deep links, additional chart variety |
| Sales Intelligence | Toolbar, chart workspace, theme menus and saved views | Stacked geometry, product comparisons, business event annotations and before/after analysis, targets |
| Sales history | Scope filters, activity, order table, detail drawer and scoped page export | Additional collection sorts, authoritative product identity enrichment and thumbnails, integrated full-scope export |
| Catalog | Catalog filters, search, results and drawers | Authorized product media and catalog-wide sorting |
| Stock | Stored stock and source-specific inventory records | Authoritative filtered stock links and inventory workflows closer to the scoped view |
| Profit & loss | Summary metrics, daily trend, statement and operating costs | Additional period comparisons and contextual investigations |
| Product profitability | Completeness and amount columns, scoped paging | Product media and more analytical drilldown |
| Amazon fees | Reconciled amount, posting-day trend, contextual investigation and transaction ledger | Record-to-source reconciliation details |
| Expense history | Reconciled allocation, category breakdown, daily trend and original expense history | Closer integration of editing and history |
| Settlements | Expected and recorded amount, outstanding totals, payout history and reconciliation entry | Integrated reconciliation actions |
| Returns & refunds | Adjustment tabs, trends and ledger | Additional context and order drilldown |
| Refunds | Scoped ledger and reconciliation entry | Additional comparison and record context |
| Reimbursements | Scoped ledger and empty state | Populated receipt acceptance and additional analysis |
| Cashflow | Forecast and reconciliation on the legacy workspace | Scoped read contract and full workflow sign-off |
| Repricer | Operating status, actions, approvals and pricing table | Full workflow reconstruction and representative normalized-job fixture coverage |
| Advertising | Recorded attribution, chart day selection, totals and campaign list | Scoped campaign reads, broader chart and campaign filtering controls |
| PPC Manager | Campaign controls, performance and existing workflow tabs | Scoped PPC analytics, deeper performance and optimization layouts |
| PPC Automation | Operational status, approvals and history entry | A unified status and recovery workspace across job sources |
| Alerts | Inventory and operational state | Scoped filtering and contextual destination links |
| Bulk Jobs | Upload, job totals and empty job list | Capture populated validation, mapping, recovery and submission states |
| Listing Manager | Catalog introduction, connection state and draft list | Populated and protected listing workflows under both themes |
| Create Listing | Capture of draft, preview and connection-gated controls | End-to-end themed editor states for every section |
| Local Bulk Builder | Local file selection and draft surface | Extensive themed editor and mapping captures |
| Research | Facts, saved-work navigation, file selection and provider consent | Loaded provider configuration and populated saved-research evidence |
| Reports | Creation, format selection, saved reports and quick exports | Scoped report inputs, export progress and fuller configuration sign-off |
| Settings | Sections, general settings and appearance links | Scoped settings bootstrap, more field/control conversions |
| Appearance | Designer and chart preview | Additional interaction-state samples across all control families |
| Orders | Legacy export and workflow link from Sales History | Routine record operations embedded closer to scoped orders |
| Products | Legacy costs and profitability | Scoped editing for routine changes |
| Inventory | Legacy inventory planner | Scoped planning workflows |
| Returns | Legacy order reconciliation | Scoped reconciliation workflow |
| Expenses | Legacy expense editing | Scoped mutation entry |
| Dashboard | Legacy Dashboard view tabs and records | Theme consistency throughout every subview |

The browser review also captured login, signup, password recovery, verification, account, onboarding, Amazon connection, the signed-out admin entry and the demo at 1440 and 390 pixels. Signed-in admin states, protected tenant data and deeper editor states need their own visual acceptance. The checked-in gallery and machine results use synthetic data.

## Screenshot evidence

| Theme | Desktop route review | Mobile route review |
| --- | --- | --- |
| Hybrid Light | [Overview through PPC Automation](../reports/unified-hybrid/light-1440-route-review-1.jpg), [Alerts through Dashboard](../reports/unified-hybrid/light-1440-route-review-2.jpg) | [First group](../reports/unified-hybrid/light-390-route-review-1.jpg), [second group](../reports/unified-hybrid/light-390-route-review-2.jpg) |
| Hybrid Obsidian | [First group](../reports/unified-hybrid/obsidian-1440-route-review-1.jpg), [second group](../reports/unified-hybrid/obsidian-1440-route-review-2.jpg) | [First group](../reports/unified-hybrid/obsidian-390-route-review-1.jpg), [second group](../reports/unified-hybrid/obsidian-390-route-review-2.jpg) |

Hybrid Light Overview [1920 px](../reports/unified-hybrid/light-1920-overview.jpg) · [1440 px](../reports/unified-hybrid/light-1440-overview.jpg) · [1280 px](../reports/unified-hybrid/light-1280-overview.jpg) · [1024 px](../reports/unified-hybrid/light-1024-overview.jpg) · [768 px](../reports/unified-hybrid/light-768-overview.jpg) · [390 px](../reports/unified-hybrid/light-390-overview.jpg)

[Desktop Command Center](../reports/unified-hybrid/light-1440-command-center.jpg) · [Mobile Obsidian Command Center](../reports/unified-hybrid/obsidian-390-command-center.jpg) · [Fees](../reports/unified-hybrid/light-1440-amazon-fees.jpg) · [Advertising](../reports/unified-hybrid/light-1440-advertising.jpg) · [Repricer](../reports/unified-hybrid/light-1440-repricer.jpg) · [Mobile listing editor](../reports/unified-hybrid/light-390-create-listing.jpg) · [Open Light menu](../reports/unified-hybrid/light-390-open-marketplace.jpg) · [Open Obsidian menu](../reports/unified-hybrid/obsidian-390-open-marketplace.jpg) · [Desktop login](../reports/unified-hybrid/entry-1440-login.jpg) · [Mobile login](../reports/unified-hybrid/entry-390-login.jpg) · [Desktop linked heatmap](../reports/unified-hybrid/obsidian-1440-linked-heatmap.jpg) · [Mobile linked heatmap](../reports/unified-hybrid/light-390-linked-heatmap.jpg).

## Verification and performance

- Chromium captured 188 authenticated route and viewport combinations, with zero document overflow in the sampled first viewports. A further 20 entry-page captures recorded zero overflow. Each major authenticated route and legacy workflow alias was captured at 1440 and 390 pixels in Hybrid Light and Obsidian. Seven representative routes were also captured at 1920, 1280, 1024 and 768 pixels in both themes. [Authenticated matrix](../reports/unified-hybrid/matrix.json) · [Entry points](../reports/unified-hybrid/entry-points.json)
- The sampled Studio chart menu had zero WCAG 2 A/AA and 2.1 A/AA axe violations under Graphite, Midnight, Forest and System. The existing full browser suite exercises responsive Overview and registered legacy pages. [Additional theme sample](../reports/unified-hybrid/presets.json)
- The existing startup regression preserved seven scoped requests, 20,296 JSON response bytes and zero legacy workspace reads. The visual fixture uses different synthetic values. Its cold Overview measured 1,037 ms to ready content, seven reads, 20,004 bytes and zero legacy requests. Cold Sales Intelligence used two scoped reads and Sales History used three. Repricer, Advertising, Reports and Settings each still made two legacy reads on cold entry. These are local Chromium observations, including test server and fixture overhead. [Cold navigation evidence](../reports/unified-hybrid/cold-reads.json)
- The complete Playwright suite passed 101 tests in 7.8 minutes. The serial unit and integration suite passed 620 tests in 93 files in 172.74 seconds on the final source. Focused browser checks passed startup and reset, workspace switching, collection date-sort requests, scoped page downloads, linked chart selection and fees/expense summaries. TypeScript, ESLint, Vite production and serverless builds passed. Vite continues to flag its existing large chunks.

## Reproduce locally

From the worktree in PowerShell:

```powershell
$env:SELLERPIECE_VISUAL_MATRIX = '1'
npm run test:e2e -- tests/e2e/ui-integration.spec.ts -g 'capture the authenticated Hybrid route matrix'
Remove-Item Env:SELLERPIECE_VISUAL_MATRIX
```

The captures are generated from isolated fixtures and mocked authorized catalog, account and financial reads. The matrix records app navigation timing with the local browser and test servers. It does not qualify managed database plans, complete datasets, real service latency or every component state.

## Remaining release gates

Application-wide visual acceptance remains open. Some forms, calendars and module-specific selects still use native controls. The progress checklist records the routes and states needing deeper redesign or richer data. Cross-device preferences, provider execution, marketplace writes, managed migrations and rollout require separate approval and qualification. The 10,000-row finance bound and release prerequisites remain in force. [Release readiness](RELEASE_READINESS.md)

## Business Command Center refinement

Financial Pulse, actionable alerts, product and stock inspection, adjustment comparisons and saved section layouts are available below Overview. The initial seven-request budget was preserved. [Implementation, screenshots and qualification](COMMAND_CENTER_REFINEMENT.md)
