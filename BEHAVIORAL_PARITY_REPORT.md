# Behavioral parity report

13 October 2026. Documentation evidence and local browser behavior are distinct. The interactive demo remains behind authentication; no workflow below is claimed an observed private-demo match.

| Workflow | Reference status | Local action and resulting state | Verification / remaining difference |
|---|---|---|---|
| Dashboard filters and drilldown | Verified from public help | Apply SKU/date/marketplace; totals and products recalculate; open product details | Browser tested; multiselect and exact reference interactions unverified |
| Tile details | Published image and article | More expands cost components; Less collapses | Browser tested; independent detail rows, custom tile periods/forecast missing |
| Chart periodicity | Publicly documented | Daily/Weekly/Monthly/Yearly aggregate real records; weeks start Monday | Totals-preservation unit tests and browser controls; partial boundary periods explicitly disclosed |
| Cost history | Product article | Save effective date; eligible historical COGS change | Unit, API and SQL atomicity tests; FIFO/weighted average missing |
| Expenses | Publicly documented | Save/remove, recur monthly, allocate one-time expense across dates/product | Unit/API/browser tested; expense edit and bulk import remain missing |
| Orders and campaigns | Public help / API models | Search/filter/paginate; drill into line or daily campaign records | Browser tested locally; imported refund/return lifecycle remains incomplete |
| Purchase receipt | Public PO feature | Draft → Ordered → Received changes stock/inbound once | API/SQL/browser tested; partial receipts and supplier workflows missing |
| Cash ledger | [Public cashflow help](https://help.sellerboard.com/2-1-7-cashflow/) | Add/edit/remove cash; balance recalculates independently of profit | Unit/API/browser tested; removal retains retry tombstone; payout-based timeline and imports missing |
| Settlement receipt | Task requirement; independent implementation | Enter expected payout, confirm observed bank cash, show difference and Matched/Review | Unit/API/SQL/browser tested; duplicate receipt no-op, changed replay rejected; no automated bank verification or Amazon settlement import |
| Cash forecast | Public feature; algorithm unverified | Project 90 days from pending entered settlements; overdue values marked | Unit/browser tested; historical-pattern forecast not reproduced |
| Saved reports | Reporting task requirement | Save report type/columns/filters; reload and regenerate using current records | API/browser tested; scheduled generation and delivery missing |
| CSV/Excel/PDF | Export requirements | Generate filtered datasets; reopen Excel workbook and verify PDF bytes | Unit/browser tested; PDF Latin text/10,000-row limits disclosed |
| Error recovery and responsive UI | Required behavior; reference unverified | Invalid money triggers review screen; settings remains accessible | Browser tested; loading/empty states implemented |
| Roles and connections | Supabase/Amazon source contracts | Verified session and owner/admin write boundary; OAuth state consumed once | SQL/security tests; live Supabase/Amazon lifecycle unverified |

Automated tests cover our expected initial/action/result states. They cannot certify reference parity where source interactions are inaccessible. See FEATURE_PARITY_MATRIX.md and KNOWN_LIMITATIONS.md for uncovered features.

## Repricer and PPC continuation

Repricer browser coverage verifies simulation observation refresh, rule creation, bulk assignment, explicit enablement, approval, protected listing persistence and emergency stop. PPC coverage verifies paused campaign/ad-group/target creation, rule creation and a guarded dry run. Unit/API checks cover conservative integer profit floors, current seller-calendar costs, scope precedence, stale data, cooldowns, caps, approval replay, rollback requests, targeting validation and financial independence.

Campaign charts group the existing daily advertising dataset; audit datasets use the existing export pipeline. No provider mutation or real-time spend containment is verified. Ad-group editing, product-ad creation, advanced targeting, Sponsored Brands/Display, continuous scheduling and actual provider reconciliation remain open.

## Dedicated Repricer refinement — 14 October 2026

See REPRICER_REFERENCE_AUDIT.md for the per-feature comparison and the distinction between documented behavior and observable screens. Profit, sales and liquidation paths now have deterministic independent implementations. Product fixed limits override profile formulas; every strategy and approval still intersects hard profit, configured Amazon and available reference-price limits. Missing initial reference, stale inputs, conflicting constraints, suppressed/pending flags, protections and stops pause unsafe decisions.

Browser coverage now includes profile formula creation, duplication, editing with missing-date validation, safe deletion, assignment/unassignment, product overrides, profile filters, competitor details, calculation breakdown and chart/table history. Existing approval/protection/stop and PPC tests remain. Unit coverage includes candidate-price ROI/margin/GST math, seller-calendar costs, shared-SKU strategy independence, paced ownership changes, liquidation stock goals, single-seller evidence/opt-in, override precedence and representative ownership coverage. Live outcome and exact proprietary algorithm parity remain unverified.

The final workflow check also verifies that pausing retains assigned profiles, fixed bounds and protections. Paused profiles stay discoverable. Search/currency/market filters fence the selection; profile/status filters remove hidden selections. Repricing runs require explicitly selected products, with a 500-product batch limit visible in large-catalog selection controls. Unassignment is separate from pause.

## Repricer profile experience

REPRICER_PROFILE_EXPERIENCE.md documents the new end-to-end workflow. Essential profile fields are separated from Advanced Settings without removing persisted settings or legacy strategies. Assignment, enrollment and enabled state are distinct; new listings remain excluded, enrollment starts paused, and only explicit resume plus existing global controls permits decisions. The server rejects enabled-but-explicitly-unenrolled actions and enabled listings without a matching profile. Existing manually assigned legacy records retain their prior enrollment behavior.

Products lists enrolled SKUs; Overview retains catalog diagnostics. Searchable selection uses product IDs, never expands an ASIN selection to unselected offers, and caps batches at 500. Per-product editing saves the profile and optional fixed/Seller Central boundaries together. Estimated profit and suggestions use the established financial/decision engines; missing or stale competition never becomes a fabricated observation. Reversed entered boundaries are rejected, constraints conflict visibly, and every approval rechecks current enrollment and all existing guards. Removal preserves configuration, protection and history. Actual provider outcomes and proprietary interaction parity remain unverified.
