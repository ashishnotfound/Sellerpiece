# SellerPiece design standard

SellerPiece is a configurable Amazon seller operating workspace. Aim for an editorial financial hierarchy, quiet controls and compact operations with expressive, honest charts. The approved default is **Folio × Atlas / Light / Aurora**. [Implemented gallery](reports/folio-atlas/index.html) and [approved studies](design-review/index.html) are the primary design references. The original Next.js study at `F:\SellerpieceREBOOT\SELLERPIECE UI SAMPLE`, Original and Hybrid Overview, the Command Center and the supplied Zentra reference inform continuity. Use Ramp for financial density, Mercury for calm presentation, Linear for navigation, Raycast for command interactions, Vercel for restraint and TradingView for chart inspection. Use principles and keep SellerPiece's own composition, assets and identity.

## Implemented foundations

| Concern | Current implementation and intent |
| --- | --- |
| Surfaces and text | Folio Light canvas `#f8f7f3`, panel `#fffefa`, raised `#f0f1ee`, edge `#d8dcd6`, ink `#1b2932`. Use `--sp-base`, `--sp-panel`, `--sp-raised`, `--sp-edge`, `--sp-rule`, `--sp-ink` and `--sp-caption` through the active theme. |
| Accents and status | Blue `#88b8ff`, Teal `#71d4c6`, Violet `#c4a6ff`, Amber `#f7c983` are accent inputs. Apply semantic action ink/fill and positive/negative ink, edge and fill tokens. Pair colour with text or icon. Keep missing, partial and unverified values distinguishable from loss, zero and completion. |
| Type | Operational controls and navigation use the shell sans-serif (Arial/Helvetica fallback). Select Folio headline amounts and headings use Georgia, regular weight. Revenue headline uses 30–48px clamp; many section headings use 550. Use tabular figures for comparable amounts; keep exact signed, currency-qualified amounts inspectable, including when lakh/crore display is shortened. |
| Space and shape | Use 4–8px within control groups, 12–16px between related regions and 18–24px for editorial separation as design guidance. Existing Overview grid uses 14px in Folio at desktop. Stored radius choices are 12/16/20px; Folio panel treatment subtracts 7px. Use rules to divide ledger rows and avoid nested shadowed cards. Folio surfaces are generally flat; reserve elevation for transient overlays. |
| Icons and nav | Prefer existing Lucide icons with accessible names for icon-only actions. Preserve compact and expanded sidebar, inline groups, visible active state and command search. Keep navigation separate from workflow controls and avoid repeating page headings. |
| Responsive | Review at 1920, 1440, 1280, 1024, 768 and 390px. Folio Overview and Studio change composition at 1100px; the configuration layout changes around 960px; Catalog and settings use mobile treatments at 650px. Prefer wrapping controls and stacked product detail over shrinking desktop layouts or adding global horizontal scrolling. |

Sources: [theme and motion](src/ui/interaction.css), [shared semantic treatments](src/ui/hybrid.css), [Folio composition](src/ui/folio-atlas.css), [shell and Original](src/ui/SellerShell.tsx), [appearance schema](src/ui/appearance.tsx), [money fitting](src/ui/FittedMoney.tsx), [auth](src/pages/public-site.css). Token values are theme-specific; use the source as authority if the stylesheet evolves.

## Appearance and controls

Themes are Obsidian, Graphite, Midnight, Forest, Light and System. System follows the OS preference. Workspace designs are Original, Hybrid and Folio × Atlas. Preserve explicitly saved choices, custom accent and chart colour, Comfortable/Compact density, 100/110/120% text, Compact/Expanded navigation, 216/256/296px rail, radius, Soft/Defined borders, System/Reduced motion, named Command Center layouts and Studio views. Preferences are actor- and tenant-scoped, versioned and stored in the browser.

- Tables use readable headers, aligned numerical columns, explicit sort and pagination scope, labelled mobile fields and row actions that remain reachable by keyboard and touch.
- Forms group fields by task, label inputs, disclose advanced choices and keep validation beside the action with entered values retained. Use existing date fields with labelled From/Through, applied-state feedback and ordered ranges. Search labels distinguish collection search from filtering the current page.
- Reuse [DesignChoice](src/ui/DesignChoice.tsx) for anchored choices. Preserve first-frame positioning, focus restoration, Escape, arrows and selected state. Use real buttons for actions and links for navigation. Distinguish default, hover, focus, pressed, pending and disabled states. Keep keyboard focus visible and unobscured.
- Use named dialogs/drawers with labelled close actions and predictable focus return. Details exposed on hover must also be visible on focus or activation. Keep file selection clear with format/size guidance, visible progress, retry and error text. Preserve native control semantics when styling.
- Loading communicates what is pending without resetting prior state unnecessarily. An empty search offers a scoped recovery action. Errors distinguish permission, transient failure and absent data. Success and warning states describe what happened and any next action. Honor system or explicit reduced motion with stable transitions.

## Charts and reporting

Chart **appearance** is separate from geometry. Follow layout resolves to a compatible default, while Obsidian, Aurora, Pulse, Precision and Minimal control styling. Existing controls also include colour, intensity, texture and dot size. [Chart presets](src/ui/chart-appearance.ts), [Studio](src/ui/IntelligenceStudio.tsx), [contextual investigation](src/ui/ChartInvestigation.tsx).

Use textured and gradient bars for discrete periods, lines for trends, areas for bounded magnitude, steps for interval changes, heatmaps and dot-matrix for activity, sparklines for compact context and donuts for positive shares of a meaningful whole. Show comparisons with distinct series, clear equal-length periods when applicable and coverage labels. Atlas texture should reinforce reading bar extent. Use accurate scales, axes and units, keep negative values below zero, and preserve gaps and financial completeness. Keyboard and touch inspection must expose the same values as hover. Linked metrics, moving averages and previous-period comparison are implemented in Studio. Any new geometry is planned until the implementation and fixtures prove it.

## Workspace standards

| Workspace | Composition and acceptance |
| --- | --- |
| Overview | Pair revenue and spending at desktop. Keep investigation nearby, calendar and settlements independently readable and the Command Center below the fold. |
| Business Command Center | Prioritize actionable, sourced findings, comparable financial pulse, stock and product drill-downs. Preserve ordering and named layouts. |
| Sales Intelligence | Chart first with a primary toolbar, progressive settings, exact inspection, zoom, comparison, saved views and export. |
| Sales History | Date/filter controls, order activity, sortable paginated ledger and inspectable transactions. Separate estimated entries from recorded facts. |
| Profit and Loss | Summary band, trend and expandable statement. Missing costs and source coverage stay visible. |
| Settlements | Distinguish expected, recorded and unmatched amounts. Preserve reconciliation context. |
| Catalog and inventory | Product identity and status before actions. Desktop ledger and labelled mobile rows. Use authoritative product records and honour inventory freshness. |
| Listing Manager and Create Listing | List, draft and preview have distinct roles. Keep protected, validation, revision and approval state near actions. |
| Bulk Operations | Group intake, mapping, validation and resulting jobs. Keep progress and recovery in view. |
| Returns and refunds | Organize events and reason/impact with financial scope and coverage. |
| Research | Separate evidence inputs from results. Retain usable manual flow with provider unavailable. |
| Advertising, PPC and Repricing | Lead with status and outcome. Separate actual, simulated and proposed changes. Keep stops and approvals visible. |
| Automation and Alerts | Prioritize active/recovering work. State what can be retried safely and expose history. |
| Reports | Separate configuration, saved reports and output. Give errors and empty results actionable recovery. |
| Settings and Appearance | Section index beside the edited form on desktop; keyboard-reachable mobile index. Make Preview, Apply, Discard and Defaults distinct. |
| Authentication and onboarding | Single primary account action with a readable form, meaningful errors and constrained supporting context. Keep connection recovery accessible. |

Avoid generic dashboard templates, clones, redundant card stacks and heavy borders, identical layouts for unrelated roles, gratuitous icons/glow/gradients, unstructured forms, bare browser styling that breaks the system, empty states with no next action, duplicate headings/navigation, and invented visuals or money. These are acceptance standards. Full-state visual sign-off for legacy and populated operational workflows remains tracked in [Folio × Atlas progress](docs/FOLIO_ATLAS_DESIGN_PROGRESS.md).
