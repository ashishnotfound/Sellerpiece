# Premium UI polish

This local increment starts at `871e36d` on `codex/unified-hybrid-ui`. The implementation is on `codex/premium-ui-polish` in `b183fd6`, `e10c4da`, `eeeb7a8` and `fc57852`. The brief arrived as text only. The live synthetic Overview and a rebuild of the actual starting revision supplied the visual baseline.

## Bug register

| Surface | Reproduction and cause | Change and evidence |
| --- | --- | --- |
| Spending | At 390 px the original ring allowed arbitrary wrapping. A signed amount occupying three lines in INR and two in USD crossed the chart opening. | Measure the actual exact and compact glyph widths against available space. Preserve sign, minor units and the exact accessible value. Click, tap or press Enter to inspect. Use the same component for Overview settlement amounts. [Before INR](../reports/premium-ui-polish/before-large-INR.png) · [After INR](../reports/premium-ui-polish/after-large-INR.png) · [USD comparison](../reports/premium-ui-polish/large-amounts.json) |
| Calendar | The first few grid positions had hardcoded striped fills, independent of financial activity. Keyboard users also had to traverse each date individually. | Remove positional stripes. Mark the inspected date when its authorized daily record contains activity. Arrow keys move focus by day or week, Home and End move within the month, and Enter selects. A regression covers inspection without an extra finance read. |
| Amazon connection | A failed initial status request continued to render the loading message because the status object stayed null. The public header also offered sign-up to the signed-in user. | Render a single failure state and retry action. Show account navigation and group the constraints, recovery action and financial disclosure. Limit the one-second progress clock to active runs. [Before](../reports/premium-ui-polish/before-connect-390.jpg) · [After](../reports/premium-ui-polish/after-connect-390.jpg) |
| Scoped tables | Financial columns used generic left alignment. An empty local search told users to clear it without giving them an action in the result. Empty collection searches showed a generic filters message. | Mark financial columns at the column definition and align amounts and headings together. Distinguish an empty collection query from a page-local miss. Each clear action preserves the relevant date, currency and marketplace filters. |
| Chart inspection | Pen movement and a mouse click without prior movement did not consistently inspect the pointed-to value. | Sales Intelligence now handles hovering pointers and point selection after a click or tap. The existing date slider remains available for keyboard inspection. Pen hardware qualification remains open. |
| Shared choice menus | An actual mobile capture caught a chart menu at the viewport origin. The browser could paint the open top-layer element before its asynchronous toggle handler positioned it. | Keep the open menu hidden until trigger-relative positioning completes each time. A Chromium regression samples the first visible frame and verifies focus. [Before](../reports/premium-ui-polish/before-menu-position-390.jpg) · [After](../reports/premium-ui-polish/studio-tools-390.jpg) |

## Visual and interaction changes

The Spending period picker uses the shared top-layer menu with arrow-key navigation and focus restoration. The ring and selected revenue bar have quieter shadows. Business insight links have distinct action targets, and the active sidebar item uses a low-depth outline. The Sales Intelligence toolbar uses two aligned columns on narrow screens. Financial ledger rows show the same contextual emphasis during keyboard navigation as on hover.

The synthetic mobile checks exercised the open Spending period menu, hover colours, exact amount inspection and calendar selection under Light, Obsidian, Graphite, Midnight, Forest and System. All six had seven initial scoped reads, zero full-workspace reads and zero observed page exceptions. System was sampled with the browser's light preference. [Interaction receipts](../reports/premium-ui-polish/interaction-checks.json)

The local preview transferred 20,757 scoped response bytes over seven startup reads at all six widths, matching the previous Command Center measurement. Spending became inspectable in roughly one second in these individual local runs. Each exact-value popover fit the viewport. The sampled 120% text setting covered zero, signed sub-unit amounts and large positive and negative INR values. [Widths and timings](../reports/premium-ui-polish/overview-widths.json) · [Text scaling](../reports/premium-ui-polish/text-scaling.json)

## Route review and continuation checklist

Chromium captured the following 27 authenticated destinations in Hybrid Light and Obsidian at 1920, 1440, 1280, 1024, 768 and 390 pixels. Full-resolution examples include the [fees ledger](../reports/premium-ui-polish/Light-1440-Amazon-fees.jpg), [listing editor](../reports/premium-ui-polish/Light-1440-Create-Listing.jpg), [mobile catalog](../reports/premium-ui-polish/Light-390-Catalog.jpg) and [Obsidian Research](../reports/premium-ui-polish/Obsidian-390-Research.jpg). Each recorded width has a retained contact sheet. The 324 route/width/theme observations recorded zero document overflow. [Intermediate widths](../reports/premium-ui-polish/intermediate-widths.json) The matrix records viewport overflow and rendered alerts. The captures and contact sheets show the initial viewport. Interaction depth varies by route. An empty fixture cannot qualify a populated workflow.

[Light desktop](../reports/premium-ui-polish/Light-1440-routes.jpg) · [Light mobile](../reports/premium-ui-polish/Light-390-routes.jpg) · [Obsidian desktop](../reports/premium-ui-polish/Obsidian-1440-routes.jpg) · [Obsidian mobile](../reports/premium-ui-polish/Obsidian-390-routes.jpg) · [Route measurements](../reports/premium-ui-polish/route-sample.json)

| Route | Surface reviewed | Next acceptance item |
| --- | --- | --- |
| Overview | Spending, calendar, insights, settlements and navigation | Inspect large positive charge tags and dense settlement histories across customized sidebar widths. |
| Sales Intelligence | Chart tools and plot | Exercise pen input on hardware, keyboard focus in full screen and long international axis labels. |
| Sales history | Scoped toolbar, summary and order activity | Inspect populated order details with long product and order identities at 120% scale. |
| Profit & loss | Summary, trend and financial statement | Verify long currency values through statement and comparison views. |
| Product profitability | Scope and empty results | Exercise a populated negative-margin page and unavailable costs in both appearances. |
| Catalog | Collection search and product table | Review long titles and contextual product actions under compact density. |
| Stock | Stored stock list | Inspect qualified inventory detail and empty-search recovery with real product associations. |
| Amazon fees | Posting trend and finance ledger | Inspect dense posting references and keyboard row actions. |
| Expense history | Trend, categories and records | Exercise edit success and failure with longer category names. |
| Settlements | Overview amounts, payout history and details entry | Inspect mixed-currency and outstanding reconciliation details. |
| Returns & refunds | Summary, chart and ledger | Inspect populated refund and reimbursement comparisons. |
| Refunds | Scoped financial ledger | Verify cross-order detail and page-local sorting with large amounts. |
| Reimbursements | Empty collection | Capture populated receipts and an unavailable source. |
| Cashflow | Cashflow controls and forecast | Compare interrupted editing and long schedules. |
| Repricer | Status, safeguards and pricing sections | Inspect populated recommendations, approvals and protected products under customization. |
| Advertising | Spend and attribution visuals, campaigns | Inspect populated campaign drill-down and narrow toolbar interactions. |
| PPC Manager | Campaign tabs and work area | Verify budget and approval forms with realistic long names. |
| PPC Automation | Operational controls and counts | Review interrupted, failed and recovery states visually. |
| Alerts | Inventory and operational lists | Capture grouped alerts with actionable product context. |
| Bulk Jobs | Upload, job summary and history | Inspect populated mapping, validation and recovery stages. |
| Listing Manager | Scoped list and draft section | Review protected drafts and long product titles. |
| Create Listing | Editing fields and preview | Inspect every editor tab, image preparation and inline validation on mobile. |
| Local Bulk Builder | Import surface and local workflow | Review populated column mapping and large-table editing. |
| Research | Progressive forms and saved work navigation | Review saved research, provider consent and optional input errors. |
| Reports | Format selection, exports and history | Inspect generation and failure states across formats. |
| Settings | Configuration navigation and forms | Review each secondary settings workflow at increased text size. |
| Appearance | Theme controls and saved preferences | Expand custom accent, density, panel radius and text scale combinations across editing routes. |

The Command Center's existing below-fold qualification remains in the [refinement report](COMMAND_CENTER_REFINEMENT.md). This increment did not requalify every Command Center panel. Login, signup, password recovery/reset, verification, account and Amazon connection were also opened at 390 px without horizontal overflow. Onboarding redirected an already-onboarded fixture to Overview. A separate incomplete account fixture exposed a second signed-in navigation defect on the onboarding and account pages. Both now reuse the signed-in header and omit the guest login prompt. The onboarding form fit 390 and 1440 px. [Onboarding before](../reports/premium-ui-polish/before-onboarding-390.jpg) · [Onboarding after](../reports/premium-ui-polish/onboarding-390.jpg) The existing [application checklist](UNIFIED_HYBRID_UI_PROGRESS.md) covers additional legacy destinations. Orders, Products, Inventory, Returns, Expenses and the legacy Dashboard were also sampled at 390 and 1440 px in Light and Obsidian. The next pass should exercise each populated editing and recovery state above, test unusual accent and density combinations, and verify focus behavior in the legacy workflows. [Additional route measurements](../reports/premium-ui-polish/legacy-routes.json)

Eight scoped axe checks found zero WCAG 2/2.1 A/AA violations in Spending, Calendar, the Studio toolbar and the Amazon fees table on mobile in Light and Obsidian. Catalog and fee-table search recovery were exercised at 390 and 1440 pixels. [Accessibility checks](../reports/premium-ui-polish/accessibility.json) · [Table interaction checks](../reports/premium-ui-polish/table-checks.json)

## Local regression results

Vitest passed 625/625 in 94 files in 179.84 seconds. The final Playwright run passed 106/106 in 9.6 minutes with one worker. TypeScript, ESLint, Vite production and serverless builds passed. Vite continues to report its existing large-chunk advisory. An earlier browser run overlapped source edits and encountered a transient development-server hot reload failure. Verification used a fresh server after the edits. No hosted deployment or external service qualification was performed.
