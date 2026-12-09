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

Repricing, Advertising, Automation, Reports and Settings still need purpose-built reconstruction. The new themed dropdowns cover Studio controls. Calendar, account and legacy controls still need conversion. The command center currently offers the scoped samples above. Advanced chart families, event annotations and event comparisons, product comparisons, multi-axis or linked charts, user targets and scalable aggregation are pending. No backend schema, deployment, Amazon write gate or provider setup was changed.

## Verification checkpoint

The complete browser run passed 94 tests before the final comparison and named-layout changes. The three focused browser tests passed afterward, including prior-period request alignment, workspace isolation, and invalid layout recovery. Four focused calculation and validation tests passed, as did TypeScript, ESLint and both builds. The serial full-suite attempt recorded 609 passes and three existing database test timeouts. The assertions and timers were preserved.

The synthetic Overview started with seven scoped reads and zero full-workspace reads. The 1440 × 900 comparison against the previous Overview capture found no RGB difference above five levels in the chart and panel crop. All six Appearance presets passed automated contrast checks on the sampled Appearance screen. These checks complement visual review and do not certify every themed route.

## Research workspace increment

The authenticated Research route now opens after scoped bootstrap and reads Research configuration directly. Product facts and advanced context sit in a separate region from image preparation and provider consent. The existing saved products, keyword groups, sessions and review flows remain available. The image chooser prepares files locally. Provider actions still require the existing configuration, eligibility and affirmative consent.

The focused browser run passed 14 tests, including both existing Research workflows and the new scoped-entry and consent test. The captured mobile Research page had no automated accessibility violations. The preview recorded zero full-workspace reads for Research. [Desktop Research](../artifacts/interaction/research-1440.png) · [Mobile Research](../artifacts/interaction/research-390.png)
