# Repricer refinement evidence — 14 October 2026

Baseline `b414f34` was checked before implementation: 102 checks and 15 browser tests passed. This audit covers the Repricer; PPC workflows and financial accounting remain in place.

## Reference access and evidence

- [Sellerboard public overview, 3 September](https://blog.sellerboard.com/2026/09/03/the-sellerboard-repricer-dynamic-amazon-repricing-that-runs-on-your-real-profit-numbers/) and [strategy article, 28 September](https://blog.sellerboard.com/2026/09/28/maximize-profit-maximize-sales-or-liquidate-how-to-choose-a-repricing-strategy-for-each-sku/) returned HTTP 200. Both were read and captured at 1440 × 900. Their images are editorial illustrations; they do not expose actual Repricer controls.
- The [public demo](https://app.sellerboard.com/en/auth/demolink/) redirected to `demolinkConfirm`, with maintenance/loading and robot-confirmation text. No private account, CAPTCHA bypass or live seller access was used. [Help](https://help.sellerboard.com/) did not expose a dedicated Repricer screen during this inspection.
- Raw local inspection evidence is in `artifacts/repricer-reference/observations.json`, with overview, strategies and demo screenshots. The reproducible capture script is `scripts/inspect-repricer-reference.ts`.
- **No actual Sellerboard Repricer screen or interaction was observable.** Publicly documented behavior below is distinct from observed interface behavior. Exact private layout, navigation, colors, typography, dialogs, validation wording and responsive interactions remain unverified. Comparing an editorial illustration to an application table would not establish visual parity.

## Evidence-backed comparison

“Overview” and “Strategies” refer to the two official articles above. Baseline describes the previous implementation; refined describes the current independently developed behavior.

| Area | Public documentation / verification | Baseline discrepancy | Refined behavior and remaining gap |
|---|---|---|---|
| Profit strategy | Overview + Strategies: loss response; slowing upward tests after ownership | Competitive matching only | Small downward steps; shrinking, less frequent increases; unknown ownership pauses. Exact proprietary timing is unobserved. |
| Sales strategy | Overview + Strategies: follow market / Featured Offer | Separate lowest/undercut rules | Featured Offer tracking with a hold tolerance. No conversion guarantee. |
| Liquidation | Strategies: deadline-driven sell-through | Velocity rule without inventory goal | Stock goal/date, required pace, gradual reductions, hold when on target. Response curve is an approximation. |
| Single-seller listings | Strategies: velocity relative to starting pace | Optional blind increase | Captured baseline, velocity evidence and paced testing; filtering competitors out does not imply a single seller. |
| Pricing profiles | Overview: profiles per SKU | Rules, create/edit only | Create/edit/duplicate/delete, bulk assignment/unassignment, currency/scope/priority. Assigned profiles cannot be deleted. |
| Profile inheritance | Overview: product limits supersede formulas | Fixed rule boundaries | Products inherit profile formulas; explicit fixed bounds replace them. No claim of documented parent-profile hierarchy. |
| Formula limits | Overview + Strategies: ROI, margin, COGS markup | Amount/margin floor only | Formula minimum/maximum, manual bounds, separate hard profit floor. ROI denominator is COGS; margin is selling price. |
| Cost changes | Overview: floors track shared costs | Current date-effective COGS already used | Shared costs retained; percentage fees solved at candidate price; inclusive non-recoverable GST option and detailed breakdown. Live fees/credits are unverified. |
| Competitor eligibility | Strategies: fulfillment and seller quality | FBA/FBM selection only | Same-channel option; optional absolute feedback threshold. Unknown ratings are excluded if required. Exact relative-rating policy is unobserved. |
| Same-ASIN competition | Strategies: separate products are out of scope | ASIN offer reader | Preserved; explicit explanation in competitor details. No cross-ASIN competitor inference. |
| Seller Central bounds | Overview: intersect or pause | Missing | Configured seller-entered bounds intersect the effective range. Automatic boundary import remains unavailable. |
| Reference-price caps | Overview and Strategies disagree on median-price cap | Missing | Stricter published 25% median cap, available landed competitive threshold, initial-price ±50% envelope. Source imports for median/threshold remain unavailable. |
| Dashboard metrics | Overview: four filtered metrics | Different counters | Repricing count, applied actions today, known sampled holders, boundary count; product/profile/status filters. Operational day counters use UTC. |
| Product analytics | Overview: limits, sellers, BSR, share, margin/ROI | Limited price/profit columns | Effective range, observed sellers/Featured Offer, 30-day ledger margin/ROI. BSR and insufficient 24-hour coverage display unavailable. |
| Price charts / logs | Overview: chart supports judging behavior | Event list only | Product chart/table, sampled ownership, immutable profile names, old/new prices, reasons/outcomes, local timestamps and existing rollback workflow. |
| Safety states | Current task; Amazon source boundary | Existing protection/cooldowns | Preserved stops, roles, tenant isolation, approval/replay. Added pending/suppressed flags when provided, missing initial reference and conflicting-range pauses. Live execution stays disabled. |
| Interface layout | Private screens inaccessible | Local compact shell | Existing shell, colors/fonts and table conventions retained; focused filters, profile management and detail dialog refined. No exact Sellerboard visual claim. |

## Independent algorithm and accounting decisions

The price path is a deterministic approximation of the documented strategy intent. Profit loss moves down by at most the configured step; winning increases shrink with position in the permitted range and wait longer as price rises. Sales follows observed Featured Offer landed pricing after subtracting our shipping, with a configured deadband. Liquidation compares shipped velocity with remaining stock divided by days to the goal, and reduces gradually while behind. Each path passes the same current-cost, protection, schedule, freshness, movement and boundary checks again at approval.

The September articles give conflicting median-price safeguards (25% versus 50% above the 90-day median). The implementation uses 25% when a reference is provided. This is our conservative interpretation, not a verified Amazon policy or an observed private Sellerboard setting. Consult [Amazon's Product Pricing reference](https://developer-docs.amazon/sp-api/lang-en_us/reference/getlistingoffers) and [notification fields](https://developer-docs.amazon.com/sp-api/docs/notification-type-values) for available provider signals; no absent threshold, BSR, suppression or pending-update signal is invented.

India support uses INR integer minor units and the seller calendar for effective COGS/liquidation deadlines. FBA/FBM offer data comes from the existing SP adapter; feedback is accepted only when present. Easy Ship/Prime subtype discovery, current official fee schedules, GST input-credit recovery, COD settlements and live provider validation remain incomplete. An inclusive GST input is treated as non-recoverable and extracted from gross price; it does not claim to calculate a filing liability.

## Visual review and remaining acceptance

Review evidence includes the revised 1440px empty-state regression image, populated overview, pricing-profile workflow and product calculation/history dialog; browser checks include 320px document containment and axe. The existing global shell and PPC screenshots are retained. Source-visible article/demo captures share the 1440 × 900 viewport, but they cannot serve as same-screen Repricer pixel references. A future authorized reference capture is required to compare private pages, columns, profiles, dialogs and responsive states systematically.

Production acceptance still requires authorized, non-simulated integration tests, complete provider signal imports, durable scheduling/reconciliation and an actual private-screen reference. See TEST_RESULTS.md and KNOWN_LIMITATIONS.md for the executed checks and explicit exclusions.

The bounded catalog check rendered 1,000 synthetic products with 10,000 orders / 42,000 financial rows in 1,427ms and searched in 141ms in one local run, without browser errors or persistence. Each SKU was limited to ten orders. A preceding full-history duplication exhausted the Node generator's memory, which confirms that aggregate payload scaling remains unaccepted rather than proving production readiness. The financial data is grouped once per view and assigned profiles/costs/observations are indexed; unused velocity scans are deferred. No live throughput result is claimed.

## Profile experience continuation from `21f761f`

The homepage, help center and September overview were read again on 14 October. The demo still redirects to `demolinkConfirm`; no authorized private Repricer layout was observable. Publicly documented profiles, three strategies, profit floors, formula limits and per-product overrides informed an original UI. Separate enrollment, navigation, simple/advanced field grouping and pricing-dialog arrangement are requested independent product decisions, not verified Sellerboard screen reproductions. Shipping-profile articles were excluded as evidence for the Repricer's actual controls.

See REPRICER_PROFILE_EXPERIENCE.md for workflow, persistence, screenshot evidence and limits. The established strategy mathematics and provider boundary are retained. Existing tests were preserved; new coverage exercises three-SKU selection, assignment without enrollment, paused enrollment, overrides/reload, preview, pause/removal, protected listings, explicit server gates and database projection persistence. Exact proprietary workflow/layout and production integration remain unverified.
