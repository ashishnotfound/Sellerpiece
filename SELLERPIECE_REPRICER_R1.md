# SellerPiece Repricer R1 — financial accuracy and input integrity

22 October 2026. Starting baseline: audit commit `982396b9b577e4cac383647c4918b1f9bfcc26ca` (270 automated checks / 53 browser tests). This phase strengthens deterministic recommendations and simulations. **Amazon price application and live Automatic remain disabled.** No project reset, production data mutation, new worker, marketplace permission activation, paid AI call or destructive migration was performed.

## Implementation

The seven existing strategies now share explicit financial and observation validation. Missing inputs produce structured HOLDs instead of implicitly becoming zero. Existing profiles, assignments, approvals, products, cost periods, histories, authentication and RLS remain intact. The old accounting functions `profitAt`, `minimumPrice` and ledger formulas are retained; the new contribution model is used by repricer recommendations, bounds and approval revalidation.

### Files and responsibilities

| Files | R1 behavior |
|---|---|
| `src/domain/repricer-financial.ts` | Version-1 financial contract, schema, completeness/freshness validation, exact candidate contribution and conservative price-band floor search. |
| `src/domain/repricer-integrity.ts` | Exact tenant/account/product/SKU/ASIN/market/currency/fulfillment/input revision binding, current COGS and shipping-receipt consistency, quality and recovery evidence. |
| `src/domain/repricer.ts`, `repricer-profiles.ts` | Structured decisions, validated bounds, tier-safe candidate evaluation, eligibility-aware holds and stronger existing recovery guards. |
| `src/domain/seller-calendar.ts` | Bounded cache of immutable timezone formatters; no tenant data cached. Keeps seller-date cost selection consistent while avoiding formatter recreation per SKU. |
| `src/domain/automation-types.ts`, `types.ts` | Additive optional reviewed models, model history, observation quality/binding and decision snapshots; non-secret current account metadata. |
| `src/domain/repricer-simulation.ts` | Explicit fixture-only builder for reviewed synthetic inputs. Rejects live workspaces; never migrates seller estimates automatically. |
| `server/automation-validation.ts`, `automation-engine.ts` | Strict `financialModel` action, seller review confirmation, model CAS, history snapshots, current-identity checks and exact approval-time strategy/financial revalidation. |
| `server/amazon-automation.ts` | SKU-specific offer read, SKU/ASIN/marketplace echo and MyOffer checks, eligibility and available shipping-time preservation; stricter seller/SKU/ASIN validation in preview helper. Still no price writer. |
| `server/supabase.ts`, `live.ts` | Current authorized-account metadata from the existing service-only credential RPC; never return credential material. Reauthorization/version conflict invalidates old bindings. Existing writer authorization and state CAS remain enforced. |
| `RepricerFinancialReview.tsx`, `RepricerFeeEditor.tsx`, `RepricerAmountInput.tsx` | Seller review, explicit component states/effective dates, fee-band editor, exact decimal input conversion, advanced structured configuration, tax choice, source references, extra expenses/requirements and read-only prior versions. |
| `RepricerDecisionExplanation.tsx`, `RepricerProducts.tsx`, `RepricerPricingEditor.tsx`, `AutomationWorkspace.tsx` | Structured HOLDs, contribution estimates, model/observation provenance, price limits, actual modeled fees, approval requirement and disabled-live wording. Scoped styles preserve the existing design. |
| `tests/repricer-financial-r1.test.ts`, `repricer-r1.test.ts`, `e2e/repricer-r1.spec.ts` | Independent financial examples/oracle, identity and approval cases, all seven strategies, actual browser review/persistence, responsive containment and accessibility. |
| Existing repricer/adapter/database tests and `tests/fixtures/repricer-audit.ts` | Explicitly reviewed synthetic fixtures and stronger R1 regression assertions; canonical JSON/history persistence and existing tenant isolation checks. |
| `scripts/audit-repricer-performance.ts --r1` | Repeatable synthetic two-band benchmark; writes a separate R1 report, preserving the original audit measurements. |

## Financial model

Each reviewed model stores its contract version, revision, fee version, seller/workspace and complete listing binding, fulfillment, source/reference, original effective date, verification instant, expiry and maximum underlying-input age. Each component separately records state, value, source reference, original effective date and verification instant. A recent top-level confirmation cannot make a 2020 cost current.

Required components are COGS, packaging, referral, fixed/closing fees, fulfillment fees, shipping expense, tax treatment, return allowance, advertising allowance, discount and customer-paid shipping. Every supported IN/INR or US/USD fulfillment binding uses this conservative minimum requirement set. Per-model requirements may add other component IDs; they cannot remove the essential set. User-defined `other:` expenses are supported. Fulfillment or marketplace changes require a newly compatible review.

- **Known:** explicit reviewed amount; zero is allowed for applicable non-COGS components when deliberately reviewed. Known fee components require a reviewed schedule, including an explicit zero-rate/zero-charge band if truly zero.
- **Unknown:** missing/uncertain, even if the old numeric estimate was zero; produces HOLD.
- **Not applicable:** explicitly reviewed exclusion, without a charge. An included-in relationship must name a known component, cannot be self-referential/chained, and cannot carry a second charge. Duplicate IDs, fee IDs, ambiguous allocations and charges in both component and fee fields are rejected.

COGS must remain positive and agree with the current matching-currency catalog/cost-period record, including its actual effective date when a period exists. This preserves the prior safe hold for zero COGS. Seller-calendar dates, including India midnight, are used consistently. Timestamp verification and expiry use actual instants; future timestamps and malformed inputs are rejected. Default review age is 30 days; sellers can deliberately choose 1–365 days. Synthetic fixtures explicitly use a longer policy to preserve their fixed reporting data; this does not label live legacy costs verified.

History is append-only at model replacement: the old complete model is cloned into `modelHistory`, then the new model revision is saved. Financial review uses `expectedRevision` and a server-authorized identity. A replayed/stale review or foreign binding fails. Decision snapshots are cloned, so later edits cannot rewrite their provenance.

Legacy inputs start Unknown. Original COGS period dates are retained; missing dates stay blank. Sellers can explicitly apply a reviewed document date to missing non-product dates, without overwriting existing dates or refreshing COGS. The fee editor presents currency amounts and percentages, converting them exactly to minor units and basis points on commit. Advanced JSON documents those internal units.

### Revenue, tax and deductions

Money and authoritative financial operations use integer minor units/BigInt. A candidate's base receipts are item price + reviewed customer shipping − reviewed discount. Shipping expense is a separate cost. Modeled customer shipping must match observed own landed minus item price; a free-shipping offer cannot be financed by imaginary shipping receipts.

Supported tax models are explicit:

- **None:** zero output-tax rate and no assumed credit.
- **Inclusive:** output tax is extracted from receipts using `ceil(receipts × taxBps / (10000 + taxBps))`.
- **Exclusive pass-through:** tax collected in addition to the quoted price is added to reported gross revenue and deducted by the same amount. It is not charged twice against contribution.

Revenue-based fees use base receipts before exclusive pass-through tax; Item-based fees use the candidate item price. This basis is stated in the UI and must match the reviewed fee source. Recoverable input-credit attribution, credits exceeding output liability, overlapping fee/tax allocations and unsupported tax situations are not inferred: positive input-credit configurations HOLD. This is a supported model boundary, not a complete tax-accounting engine.

Contribution = estimated gross receipts − product/flat expenses − applicable modeled fees − output tax. Margin uses estimated gross receipts as denominator. Output includes current/candidate prices, revenue, fee details, tax, total deductions, contribution and margin, bounds, limiting rules, model/fee revision, verification/expiry and observation provenance. Unknown inputs show unavailable economics with actionable reasons. Nothing labels this guaranteed realized net profit.

### Fee bands and bounds

A generic schedule supports unique fee IDs, explicit component attribution, Item/Revenue basis, contiguous ordered bands, inclusive lower/exclusive upper prices, percentage and fixed charges, minimum/maximum fees and Ceil/Floor/Nearest minor-unit rounding. The final band is open. Gaps, overlaps, malformed numbers and conflicting caps are rejected. No actual Amazon fee rates are bundled or invented; schedules require reviewed seller evidence or a future separately validated source.

Exact candidate fees are evaluated using the applicable band and BigInt rounding. Floor search splits the domain at every relevant band boundary (shifting revenue-basis boundaries by shipping/discount), searches a conservative rational rounding envelope within each segment, and verifies the resulting integer price exactly. Intersected profile/product/Seller Central/application ceilings remain enforced. The displayed minimum is also tested within that final range; if a fee jump invalidates a later target, its exact contribution/margin is checked again and it holds.

The floor is deliberately conservative, not a promise of the smallest mathematically possible minor-unit price. A tight ceiling can exclude a rounded feasible point below the conservative root. Nominal aggregate fee/tax/margin slopes at or above 100% are unsupported even when caps might eventually make them feasible. Such configurations hold instead of weakening safety. These are documented limitations for a future solver extension.

## Observation identity and evidence

Bindings include tenant, authorized seller/account revision, product ID, SKU, ASIN, marketplace ID, currency, fulfillment and input revision. Non-secret current account identity is loaded from the existing server-only credential function; a changed seller/account revision cannot reuse old observations. Product/SKU/ASIN/market/currency changes invalidate both cost and observation binding. A missing own fulfillment/item/landed-price basis holds.

The adapter now reads the **seller SKU** with `getListingOffers`, rather than asserting exact SKU identity from an ASIN-wide response. It requires matching SKU, ASIN and marketplace echoes, identifies the requested own offer through `MyOffer`, verifies authorized seller identity and rejects missing/ambiguous own offers. All same-seller offers are excluded from competitors. Ownership and eligibility must come from that exact own offer. Preview GET additionally verifies returned root SKU and marketplace summary ASIN. Its PATCH remains `VALIDATION_PREVIEW` only and is still not connected to a live repricer execution route.

Quality distinguishes Complete/Lowest offers/Partial/Unknown coverage, Eligible/Ineligible/Unknown own eligibility and Provider/Seller reviewed/Simulation provenance. The API's lowest-offer response is marked **Lowest offers**, never a complete competition census. Missing eligibility remains Unknown; strategies depending on Featured Offer participation hold unless eligibility is explicitly Eligible. Observed ownership is not a guarantee of a future win. Available provider shipping-time and competitor eligibility fields are retained; absent values remain unavailable.

Featured Offer, Maximize profit and Maximize sales also require explicitly eligible competitor offers. Price-only Match lowest and Undercut retain ordinary comparable-price behavior without claiming Featured Offer eligibility. Only explicit synthetic fixture preparation supplies synthetic eligibility defaults.

Legacy matching/undercutting can no longer raise simply because all offers were filtered out or a partial response was empty. Existing recovery requires a complete observation and independently referenced, fresh no-competition evidence. Core strategies additionally preserve their velocity/baseline thresholds and opt-in upward-testing checks. No demand-prediction model or autonomous optimization was introduced. Current API coverage alone does not establish no-competition recovery evidence; it will hold until a suitable source exists. Historical replay can consume the versioned inputs and structured output later without overriding financial guards.

Official response contracts checked against Amazon's [Product Pricing v0 model](https://github.com/amzn/selling-partner-api-models/blob/main/models/product-pricing-api-model/productPricingV0.json). Live account roles, SKU-offer behavior and price acceptance remain unverified; no requests to Amazon were made in this phase. Existing registration/write gates were not enabled.

The current [getListingOffers documentation](https://developer-docs.amazon/sp-api/reference/getlistingoffers) lists a default 1 request/second and burst 2, subject to the approved operation plan. An approximate 5,000-SKU steady-state read sweep would therefore still take about 83 minutes before token refresh, retries and persistence. This differs from the audit's older ASIN operation budget; local calculation throughput must not be described as Amazon throughput.

## Safety and compatibility

Enrollment, protection, stop, schedules, cooldowns, daily/movement limits, manually configured Seller Central bounds and application envelopes are preserved. Approval validates current identity, completeness, freshness, before-price, model revision, bounds, exact fee tier and a newly calculated strategy target; changing costs, eligibility or listing identity holds/rejects even without a synthetic state revision change. Existing 15-minute approval expiry and workspace CAS continue to apply. Global revisions still include PPC and can conservatively invalidate unrelated approvals; per-listing orchestration belongs to R2.

**PPC compatibility:** the legacy flat estimates and established PPC/accounting formulas are not rewritten. A reviewed tier model cannot be represented safely by refreshing the old flat estimate's timestamp. Financial review therefore invalidates `confirmedAt` for that legacy estimate, so dependent PPC recommendations hold pending their own explicit review; it never makes old/zero fees appear fresh. Legacy model updates are retained in history and leave repricer inputs unverified until R1 review. This is deliberate safe handling of the shared cost record.

The fixture seed builds explicit synthetic identities/models and remains fixture-only. Repeated synthetic refreshes bind the newly appended observation rather than only the first historical row. No live catalog is auto-migrated or filled with synthetic observations.

### Database migration and rollback

No SQL schema migration is required: the existing tenant-scoped canonical `automation_state.data` JSON and versioned CAS RPC already persist these additive fields. Existing projection tables, RLS/grants, users and records are unchanged. SQL tests verify exact new/legacy/history JSON preservation, foreign-tenant isolation and denied client writes through the actual migrations in isolated PGlite. The workspace loads one additional service-only credential metadata RPC; it returns only selected non-secret identity fields to the browser.

Reverting UI/contract additions does not require deleting records. Keep unverified financial inputs in HOLD/read-only when rolling back; an older application ignoring these fields cannot be claimed to enforce R1 safety. Prior decisions and model versions remain auditable, without restoring them as automatically verified current values.

## Before / after examples

All amounts below are synthetic minor units, not Amazon fee rates or measured seller outcomes.

| Situation | Audit baseline | R1 |
|---|---|---|
| Shipping left blank with numeric zero | Fresh confirmation could accept zero | Unknown until explicitly reviewed; HOLD: Missing Costs. |
| COGS effective in 2020, settings confirmed today | Old positive cost could pass | Underlying date policy fails; HOLD: Stale Financial Data. |
| Same product ID reassigned to a new ASIN | Could reuse previous observation | Binding mismatch; HOLD: Invalid Competitor Identity. |
| Two own seller offers, sibling is Featured Offer winner | Seller-only selection could borrow sibling ownership | Exact SKU/MyOffer ownership only; sibling excluded. |
| Price 9,999 below a 10,000 tier; COGS 3,000; 10% first band, 20% +500 second band | Constant 10% predicts about 6,000 contribution at 10,000 | Exact second-band fees 2,500, contribution 4,500; a 5,000 profit requirement holds that target. |
| Modeled shipping receipts 1,000, observed shipping zero | Extra modeled receipts could hide a loss | Contradiction holds before any candidate is actionable. |
| Empty/filtered lowest-offer response with recovery enabled | Legacy strategy could raise | HOLD without independent complete evidence; valid evidenced fixture recovery remains covered. |

## Verification and performance

Final counts, command outcomes and raw benchmark results are recorded in `reports/repricer-r1-verification.json` and `reports/repricer-r1-performance.json`. Original audit reports are retained as historical evidence. Tests changed from reproducing audit weaknesses to enforcing the intended R1 correction; existing positive behavior retains its assertions under explicit valid fixtures.

Final isolated unit run: **315/315 checks across 45 files**, 62.34 seconds. Final browser run: **54/54 passed**, 349.50 seconds, zero skipped or flaky tests. TypeScript, production build and lint pass. The unchanged large-bundle advisory remains. A previous concurrent unit/build/browser run exceeded the existing 5-second bulk API timeout; the isolated rerun passed without changing that timeout or assertions. Auth regressions use controlled browser protocol/fixtures; no new actual email delivery test was performed.

An external editor changed the proposal screen during the full browser run. The user requested restoration of the committed implementation. The three affected repricer/PPC browser checks then passed again in 30.6 seconds; the restored source matches the source used by the passing build/unit checks.

Reproducible checks:

```powershell
npm test -- --maxWorkers=1
npm run test:e2e
npm run build
npm run lint
npx tsx scripts/audit-repricer-performance.ts --r1
```

Financial checks include known/unknown zero, missing costs, original effective dates, seller midnight, all fee rounding modes, bands/caps/fixed fees, independent candidate arithmetic, unsatisfiable floors, discounts/shipping, inclusive/exclusive tax, duplicates and unsupported credits. Integrity checks include nine identity mutations, stale/future/partial observations, unknown/ineligible Featured Offer, filtered competitors and same-seller exclusion. Safety checks cover all seven strategies, bounds, stop/protection/pause, approval expiry and mutated model/price/eligibility, history/CAS and valid live-shaped inputs that still cannot change prices.

The browser review test uses the real local fixture HTTP/persistence path: unverified legacy state → explicit component review → two fee bands → save/reload/history → decision provenance. It checks 320px/desktop containment and axe, and captures `artifacts/screenshots/repricer-r1-financial-review.png`. No screenshot threshold was relaxed. Existing listing/bulk/financial/PPC/Auth/reporting/inventory/browser regressions remain required.

The benchmark uses deterministic 10/100/500/1,000/5,000-SKU catalogs, a reviewed synthetic two-band schedule, three strategy trials, actual recommendation execution and isolated loopback fixture persistence. It measures wall time, CPU and process memory snapshots, not peak allocation. Database and Amazon requests are zero. Raw results separate pricing arithmetic from executor and HTTP/file persistence; they are not measurements of Supabase or Amazon throughput. Benchmark environment/load limitations are recorded with final results.

Final dedicated-process measurement (milliseconds; pure columns are medians of three trials):

| SKUs | Match | Profit | Liquidation | Recommendation executor | Fixture HTTP + file save | Executor CPU ms | Heap after MiB | RSS after MiB |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 11.25 | 6.71 | 8.25 | 15.91 | 269.23 | 16 | 78.5 | 181.8 |
| 100 | 64.83 | 60.22 | 37.60 | 40.40 | 85.74 | 47 | 58.8 | 212.0 |
| 500 | 280.91 | 249.69 | 232.14 | 322.66 | 800.02 | 250 | 77.4 | 220.6 |
| 1,000 | 845.51 | 611.17 | 779.98 | 1,605.97 | 1,609.71 | 1,063 | 109.7 | 254.2 |
| 5,000 | 11,817.67 | 15,345.78 | 10,549.15 | 12,098.63 | 21,132.08 | 8,906 | 188.2 | 351.2 |

The 5,000-SKU executor produced about 413 recommendations/second; the fixture HTTP path about 237/second. Its canonical automation JSON was 28,851,688 bytes and response 30,388,777 bytes. Rich reviewed models and decision provenance increase state size; R2 must address indexed/paged storage and retained-history amplification. Five concurrent duplicate 100-SKU fixture runs serialized in 780.28 ms, retained 500 proposals and reached revision 5; event deduplication and bounded backpressure remain absent.

The first benchmark overlapped full regression work and was repeated after it stopped. Final results above use a separate process on the same desktop, not a controlled performance laboratory. Compared with the simpler historical audit fixture, R1 adds validation, schedules and larger snapshots: it is slower but uses substantially less resident process memory in this run. The formatter cache is a plausible contributor to reduced native allocations, not a proven leak diagnosis. Before/after snapshots are not peak memory or per-SKU allocations. No production database query latency, percentile SLA or live capacity is established.

## Remaining limits and Phase R2

- Actual Amazon approval, seller permissions, live SKU reads/preview semantics, provider fee quotes and exact marketplace tax/settlement acceptance are not verified. No live price writer or autonomous repricer worker exists; this phase does not supply one.
- Seller-reviewed numbers are estimates backed by declared references, not independently certified provider truth. Completeness and contradictions are validated; a deliberately inaccurate reference/rate cannot be economically verified by code alone.
- Only IN/INR and US/USD bindings are supported. Provider FBA/FBM data cannot prove Easy Ship/Prime subtypes; incompatible fulfillment remains held. Fee bases/tax models outside the stated contract and positive input credits hold or require an explicitly representable reviewed configuration.
- Conservative floor buffers and high aggregate nominal slopes can produce extra holds. Fee discontinuities can create unsafe gaps above the first floor, so exact target checks remain essential.
- Order coverage, stock freshness, causal demand response and historical strategy uplift remain unverified. Existing velocity/liquidation heuristics are preserved, not certified sales optimizers.
- Full state loading/projection amplification, global revisions, duplicate recommendation intents, unbounded retained histories, per-listing worker leases, event coalescing/shared rate budgets and durable Amazon send/reconcile handling remain R2 work. The formatter cache is a scoped calculation improvement, not a worker rewrite.
- Prioritize normalized immutable decision/input records and paged history; approved pricing notifications and read reconciliation; shared operation budgets/token caching; bounded fair queues and idempotency; replay/anti-oscillation measurement. Any future live executor needs separately authorized provider qualification, uncertain-outcome recovery and observed-price confirmation before a controlled canary.

R1 makes the conditions for a safe recommendation explicit. It does not guarantee realized profit, sales growth or Featured Offer wins, and it does not authorize marketplace execution.
