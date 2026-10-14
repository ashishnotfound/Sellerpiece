# Repricer and PPC automation

13 October 2026. These are functioning local simulation subsystems with server-enforced rules. They are **not accepted production trading/spending integrations**. No Amazon price, campaign, bid or budget was changed during development.

## Modes and approval contract

Automation defaults OFF and Read only. Recommendations records proposals without changes. Dry run validates guards and records Simulated outcomes without changes. Manual approval applies only explicitly approved, current-revision proposals in the fixture workspace. Automatic requires explicit seller confirmation and records the actor; it currently processes an invoked batch, not a scheduled worker. Live automatic mode is rejected.

Approvals expire after 15 minutes and bind entity, before/after amounts and configuration revision. Changes to configuration, observations, protections or execution invalidate pending proposals. Identical successful approval replay does not apply twice. Bulk approvals are one serialized batch; every entity is checked against current limits. Live approvals cannot submit mutations and record rejection rather than simulated API success.

Emergency stop disables both engines and persists across reload. It halts this application's automation; it does not remotely pause Amazon advertising delivery or undo prior prices. Campaign pause controls currently change simulation state only. Rollback requests go through current floors, caps, cooldowns and approvals; they are not unconditional reversals.

## Pricing safeguards

The 14 October refinement adds profile ROI/margin/COGS-markup formulas and fixed product min/max overrides. Overrides replace profile formulas but cannot bypass the separate hard profit/margin floor. Configured Seller Central bounds, the initial enabled price ±50% envelope and available provider thresholds further intersect this range. A competitive threshold is landed, so own shipping is removed from the permitted item price. Conflicts pause execution. The stricter published 90-day median +25% cap is used amid conflicting reference articles; this is not an Amazon policy certification. New core strategies require a captured initial price; re-enabling a legacy assignment captures a missing reference.

Inclusive GST is explicitly treated as non-recoverable: tax is rounded up from `gross * rate / (10000 + rate)`, while the floor uses a conservative rounded effective rate. Input credits, COD tax settlements and official fee sourcing are not inferred. Single-seller upward testing needs the seller's opt-in, a positive baseline and sufficient velocity. Profit-winning tests shrink and wait longer at higher prices; liquidation uses the seller calendar deadline and stock goal. Profile deletion is refused while products or pending proposals remain; historical profile names survive deletion.

Effective COGS follows the seller's configured calendar date, including India midnight boundaries. Rule schedules, cooldown timestamps and daily execution limits use UTC. A regression test covers the calendar boundary so a new cost period cannot silently leave the pricing floor on yesterday's cost.

Rules have currency, scope, explicit assignments, priority, strategy, bounds, profit targets, movement limits, UTC schedule, cooldown, daily limits and maximum data age. Priority wins; equal priority uses scope specificity (SKU, ASIN, family, category, all) then stable rule ID. Bulk assignment cannot clear protection. Scope protection is checked on every price execution and validation preview; only server-authorized writers can explicitly remove it.

Current effective COGS and confirmed unit allowances feed the calculation. Let `F` be COGS + fixed fulfillment + shipping + packaging + expected return costs + advertising allowance. Let `v` be combined variable fee/tax basis points, `m` required margin basis points, and `t` target profit in minor units. The model rounds combined variable fees up, with an extra one-minor-unit reserve when both fee and tax percentages apply. Add a further rounding reserve to `F` for the floor. The conservative floor is the maximum of `ceil((F+t)*10000/(10000-v))` and `ceil(F*10000/(10000-v-m))`. Impossible denominators or unsupported amounts are rejected. This conservative envelope keeps prices safe across fee-rounding jumps; it is not asserted to be the exact mathematical minimum.

The final price is clamped to minimum, calculated floor and maximum, then checked for maximum movement. No eligible competitor or missing/stale data pauses changes. Landed comparisons add competitor shipping and remove separately observed own customer shipping. New-condition and fulfillment filters apply. Velocity averages at least seven days of shipped units; no guarantees of Featured Offer ownership are made.

Fee inputs are confirmed seller estimates or clearly labeled simulation assumptions. Official fee-estimate ingestion and India tax validation remain missing. Incorrect seller assumptions can produce incorrect estimated profit; live price execution remains disabled pending source and integration validation.

## PPC safeguards and attribution

Bid optimization uses minimum clicks/spend/conversions, a compatible report window, freshness, minimum/maximum bids, capped movement, cooldown and daily/global limits. The ACOS ceiling is the smaller of the seller target and modeled pre-ad unit contribution less desired margin. Budget recommendations require at least seven days of data, profitability evidence and high utilization before increases. Active configured budgets are constrained by a currency-specific aggregate cap. Imported daily spend triggers a stop threshold; delayed reports and Amazon budget semantics mean this is not a guarantee of real-time spend containment.

Campaigns, ad groups, positive/negative keyword and product targets are created as paused simulation entities. Activation, bid and budget requests pass through proposals and safety modes. Bulk pause/activation and batch approval are supported. Search-term suggestions expose evidence and require review; they do not activate new targeting. Advanced targeting expressions, placement management, Sponsored Brands/Display and live management/import are not implemented.

Ad attribution stays separate from order revenue. Estimated ad contribution applies the confirmed per-unit pre-ad contribution ratio to attributed sales and subtracts spend; it is an estimate, not booked campaign profit. Simulated budget/bid/price changes do not create advertising expense events, revenue or cash entries, so existing imported spend is not counted again. Cashflow remains actual recorded cash. Repricing/PPC audit datasets are available through the existing CSV/XLSX/PDF reporting pipeline; rejected changes appear in Alerts.

## Persistence and provider boundary

All automation mutations use typed boundary validation and owner/admin authorization. Live state commits use a row-locked compare-and-swap revision RPC that separately verifies writer membership, updates normalized tenant projections and writes audit in one transaction. Public automation tables are tenant-readable and server-written; client-forged approvals are denied. The 20-seller RLS harness runs every migration, not a concurrent load test.

SP-API offer reading uses the [official Product Pricing model](https://github.com/amzn/selling-partner-api-models/blob/main/models/product-pricing-api-model/productPricingV0.json). It validates money/currency/ASIN, excludes the authenticated seller's offer, requires own price and preserves unavailable Featured Offer signals. The Listings Items adapter only submits `VALIDATION_PREVIEW`, documented as non-persistent in the [official Listings Items model](https://github.com/amzn/selling-partner-api-models/blob/main/models/listings-items-api-model/listingsItems_2021-08-01.json). It preserves other offer attributes and refuses complex scheduled prices. Mock transport tests are not live validation. No live Ads management mutation adapter is claimed verified; existing authorized reporting adapters remain separate.

Required before live execution: authorized seller/profile capability discovery, complete Ads API contract validation, official fee inputs, asynchronous application reconciliation, durable job leasing/checkpoints, unknown-outcome handling, idempotency, distributed rate limits and spending controls, protected-listing races under load, and real approved integration tests. No continuous scheduler is currently installed.

Bulk pause only disables selected product assignments; it does not replace their profiles or clear protections/overrides. UI pricing runs require explicit product selection. Selection is scoped to current search/currency/market, and local profile/status filters discard hidden selections. Batches are bounded to 500 products. A paused profile may be displayed for review, but execution always selects enabled assignments and enabled profiles.
