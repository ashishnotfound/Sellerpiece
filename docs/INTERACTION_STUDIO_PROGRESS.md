# Interaction and analytics milestone

Work is on `codex/interaction-studio`, based on `558c9092ba74c26b5e893b35de2104f7916934d5`. The local preview uses the isolated synthetic adapter at `http://127.0.0.1:5321/app`. The original prototype and qualified branches are preserved.

## Implemented

- Expanded and compact navigation, keyboard command search, existing route aliases, and a workspace-scoped navigation preference.
- Appearance preview, apply, discard and restore defaults. Obsidian, Graphite, Midnight, Forest, Light and System share semantic surface tokens. The preset accent or validated custom accent changes selected bars and Studio chart color. The settings also cover density, text scale, sidebar width, panel borders and reduced motion.
- The first Overview viewport still uses the approved component and chart styles. A command center loads below it after scrolling or explicit activation. It contains a bounded product profitability sample, inventory observations and a refunds and reimbursements switch.
- Command-center editing supports visibility, standard or wide panels, drag reorder and keyboard-accessible move controls, default restoration, financial and inventory templates, and up to eight named local layouts. The first-viewport cards remain fixed.
- Sales Intelligence uses the existing scoped finance contract for daily, weekly and monthly textured bars, lines and area charts. Daily line and area views support 7-, 14- or 30-day moving averages and an optional equal-length previous period. Views support inspection, client-side zoom and pan, expanded analysis space, CSV export of visible primary series, and up to ten named chart configurations.

## Persistence and financial semantics

Appearance, layouts and Studio views are versioned and validated before use. The browser keys include the authenticated actor and tenant identifiers. Preferences are local to this browser and workspace. A future server model can key rows by authenticated actor, authorized tenant and preference kind, with a schema version, bounded payload and optimistic revision. Any server sync or migration needs separate qualification and approval.

Studio periods sum integer minor-unit data before presentation. Weekly boundaries use Monday, and a partial first or last bucket keeps its actual covered dates. Margin divides aggregated profit by aggregated positive net sales. Missing costs keep cost or profit figures unavailable, and rolling averages omit windows containing unavailable points. Charts retain the finance source coverage and completeness notices. The optional previous-period overlay uses the same metric, currency and market on a separately bounded read.

The existing `financial_window` reconciliation and 10,000-row bound remain authoritative. A scalable materialization should retain the existing finance engine as its comparison oracle and test indexes over tenant, marketplace, currency and event date. Late replacements and changes to effective historical costs can invalidate already reported dates, so daily summaries need explicit invalidation and recomputation before they can replace those reads.

## Visual evidence

- [Overview reference viewport](../artifacts/interaction/overview-1440.png) and [command center](../artifacts/interaction/overview-command-center-1440.png)
- [Appearance in Light](../artifacts/interaction/appearance-light.png) and [expanded mobile navigation](../artifacts/interaction/navigation-390.png)
- [Studio desktop](../artifacts/interaction/studio-1440.png) and [Studio mobile](../artifacts/interaction/studio-390.png)
- [Browser audit](../artifacts/interaction/audit.json)

## Open scope

Repricing, Advertising and Automation still need purpose-built reconstruction. Sales History still needs collection-wide sorting and authoritative product metadata. The new themed dropdowns cover Studio controls. Calendar, account and legacy controls still need conversion. The command center currently offers the scoped samples above. Advanced chart families, event annotations and event comparisons, product comparisons, multi-axis or linked charts, user targets and scalable aggregation are pending. No backend schema, deployment, Amazon write gate or provider setup was changed.

## Verification checkpoint

The complete browser run passed 94 tests before the final comparison and named-layout changes. The three focused browser tests passed afterward, including prior-period request alignment, workspace isolation, and invalid layout recovery. Four focused calculation and validation tests passed, as did TypeScript, ESLint and both builds. The serial full-suite attempt recorded 609 passes and three existing database test timeouts. The assertions and timers were preserved.

The synthetic Overview started with seven scoped reads and zero full-workspace reads. The 1440 × 900 comparison against the previous Overview capture found no RGB difference above five levels in the chart and panel crop. All six Appearance presets passed automated contrast checks on the sampled Appearance screen. These checks complement visual review and do not certify every themed route.

## Research workspace increment

The authenticated Research route now opens after scoped bootstrap and reads Research configuration directly. Product facts and advanced context sit in a separate region from image preparation and provider consent. The existing saved products, keyword groups, sessions and review flows remain available. The image chooser prepares files locally. Provider actions still require the existing configuration, eligibility and affirmative consent.

The focused browser run passed 14 tests, including both existing Research workflows and the new scoped-entry and consent test. The captured mobile Research page had no automated accessibility violations. The preview recorded zero full-workspace reads for Research. [Desktop Research](../artifacts/interaction/research-1440.png) · [Mobile Research](../artifacts/interaction/research-390.png)

## Milestone commits and responsive measurements

- `823fab7e37dec2e1f880dd2923277c001e0e0aed` integrates interaction, Appearance, command-center layouts and Sales Intelligence.
- `24aef334f551c7e20b71831ea84b0c9f6c936eee` integrates scoped Research entry and the product facts and provider consent workspace.

Local Chromium opened Overview, Sales Intelligence, Appearance and Research at 1920, 1440, 1280, 1024, 768 and 390 pixels. All 24 checks found zero document-level horizontal overflow and zero full-workspace reads. The timings measure navigation to the first observed ready content on an isolated synthetic preview. They do not measure deployed service latency or large-tenant query performance.

| Route | Ready content at 1440 px | Largest ready time in six samples | Scoped live reads at 1440 px |
| --- | ---: | ---: | ---: |
| Overview | 1,191 ms | 1,567 ms | 7 |
| Sales Intelligence | 1,161 ms | 1,161 ms | 2 |
| Appearance | 957 ms | 957 ms | 0 |
| Research | 1,005 ms | 1,088 ms | 1 |

Research also separately reads `/api/research/config`. Studio uses a second finance window only when a daily line or area comparison is selected. Product profitability, inventory and refund or reimbursement reads start when the command center is revealed. All six themes passed the sampled WCAG 2.0 and 2.1 A/AA automated checks on both Appearance and Overview. Mobile Research passed the same checks. [Responsive measurements](../artifacts/interaction/responsive.json) · [Overview theme audit](../artifacts/interaction/overview-theme-audit.log)

## Finance scale investigation

The existing finance path fetches authorized orders, reconciled events, expenses, products and effective cost history before computing totals. Its 1,000-row transport pages still share a 10,000-row cap per relation. Increasing the cap would increase query, transfer and calculation work. The existing workspace, date, component and actual order-level indexes give the reconciliation query indexed paths to evaluate locally. No query plan or performance gain was measured for a replacement during this phase.

The first comparison candidate is an indexed aggregate over resolved events and effective-dated order-line costs. Its input must preserve source and replacement keys across dates, distinguish reviewed zero cost from missing cost, and keep unallocated expenses and partial days identifiable. Check the existing component and order-total lookups before adding indexes. Compare elapsed time, examined rows, result bytes and plan shape over tenant, market, currency and date combinations. Use the existing integer totals, day-level output and completeness flags as the oracle.

If direct aggregation cannot sustain repeated reads, a daily summary can retain tenant, currency, market, day and optional product as explicit keys. A late actual event must invalidate both the removed estimate's date and the actual event date. A backdated cost correction must invalidate affected order days through the next effective cost boundary. Confirm full-scope parity for refunds, reimbursements, unallocated expenses and currency isolation before inserting a summary into the frontend read path.

[Frontend API parameters and semantics](FRONTEND_INTEGRATION_CONTRACT.md) · [Existing million-order retrieval benchmarks](ENGINEERING_REMEDIATION.md)

## Reports and Settings

- `31fca0e7dd0108606ae3e55907c2a081637487db` separates report creation, saved configurations and quick exports. Saved configurations support case-insensitive name search, collection-wide table sorting and pagination over the available saved reports. Loading a configuration reinstates its filters. CSV, XLSX and PDF retain their existing calculations and export behavior.
- `623aef5c45f7da907043d6aaad270fd01bb7716b` adds responsive Settings navigation, separates the workspace controls from Appearance and Dashboard links, and gives the financial accuracy section themed text with readable contrast. General preferences, connection controls, record import and sign-out keep their existing authorization and mutation paths.

Reports and Settings still load the legacy workspace when opened. Report exports continue to use the existing financial model and filters. Their migration to scoped reads and report-specific payloads remains work for a separate backend increment. The Overview, Sales Intelligence, Appearance and Research request budgets are independent of these legacy routes.

Local Chromium captured populated Reports and the filtered empty state. It also captured General and Data & accuracy in Settings. At 1440 and 390 pixels both workspaces recorded zero page-level overflow and passed the scoped WCAG A/AA automated checks on the sampled screens. The focused browser suite passed 16 tests for Reports, Settings and existing workflows, including saved report search, XLSX/PDF downloads, section navigation and sign-out.

[Reports desktop](../artifacts/interaction/reports-1440.png) · [Reports mobile](../artifacts/interaction/reports-390.png) · [Reports empty filter](../artifacts/interaction/reports-empty-1440.png) · [Settings desktop](../artifacts/interaction/settings-general-1440.png) · [Settings mobile](../artifacts/interaction/settings-accuracy-390.png)

## Serial unit and integration verification

The complete rerun passed 614 tests in 93 files in 250.16 seconds with the existing test settings. The two recurring timeouts from the earlier run also reproduced on the untouched `558c909` baseline, and the remaining timeout passed on its focused rerun. This later full pass covers the calculation, validation, finance, authorization and database tests with the original five-second limits. [Full serial run](../artifacts/interaction/unit-current.log) · [Baseline timeout comparison](../artifacts/interaction/unit-baseline-comparison.log)

The theme matrix also exercised the Reports workspace and the Settings Data & accuracy panel under all six presets. `653b1f3212f178b489676a8e5b5d696010a579b4` corrected the Settings footer contrast in Light and System. All twelve scoped theme checks then passed. [Theme audit](../artifacts/interaction/module-theme-audit.log)

## Final browser and build verification

The combined branch passed all 96 Playwright tests in 7.8 minutes. The suite covered demo and authenticated paths, tenant switching, six dashboard widths, scoped startup and filters, report creation and export, the Amazon connection wizard with synthetic receipts, listing protections, and existing automation recovery. TypeScript, ESLint, Vite and the serverless bundle passed. The Vite build still warns about large chunks. [Final browser run](../artifacts/interaction/browser-final.log) · [Final build](../artifacts/interaction/build-finishing.log)

## Business Command Center reconstruction

The Command Center now uses compact financial bands, textured posting-day trends, product ranks, stock risk and operational panels. Reconciled finance is shared by the financial and adjustment cards. Alerts reference recorded zero stock, missing manufacturing costs and the latest sync attempts in the job window. Recent activity combines scoped finance with workspace-wide sync and recommendation jobs. The optimization card shows the latest completed recommendation batch, with review and approval available through Repricer.

Two authenticated, read-only endpoints supply the product and inventory cards. Rankings are computed over all matching products with activity, while the stock watchlist represents the lowest recorded quantities within the matching catalog. Both endpoints keep the existing fail-closed 10,000-row bounds. The inventory view describes recorded stock and separates unknown quantities. It does not infer channel availability or safety from an unobserved quantity. [Frontend contracts](FRONTEND_INTEGRATION_CONTRACT.md)

Widgets can use four widths, independent visibility and drag or keyboard reordering. The financial band displays one to four selected metrics. Version-two layouts preserve valid previous named and current layouts through migration, with actor and tenant isolation. Expanded sidebar links now appear within their parent disclosure, with active-route marking and keyboard collapse.

Before reveal the local Overview made seven scoped requests and zero full-workspace reads. At 1440 × 900, the original build and updated build rendered the same chart-and-panel region with zero RGB channel differences above five levels. Isolated Chromium captures covered populated desktop and mobile, Light, widget editing, empty, loading and unavailable states. The sampled desktop, editor, mobile and Light Command Center views recorded zero horizontal overflow and zero WCAG 2.0/2.1 A/AA axe violations.

[Desktop Command Center](../artifacts/command-center/center-desktop.png) · [Operations](../artifacts/command-center/center-operations-desktop.png) · [Mobile](../artifacts/command-center/center-mobile.png) · [Expanded navigation](../artifacts/command-center/expanded-sidebar.png) · [Verification](../artifacts/command-center/verification.json)
