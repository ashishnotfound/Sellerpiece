# SellerPiece Amazon repricer deep audit

Audit date: 22 October 2026. Source baseline: `d84b252ab346e02ba2974af9ad6f1cd32d775f02`.

Scope: architecture, decisions, financial assumptions, safety, Amazon integration and controlled local performance. This audit adds evidence and tests only; it does not change application pricing logic, enable publishing, change permissions, call paid AI or mutate production application data. Synthetic tests modify isolated objects and temporary local stores. Connected Supabase access was limited to project identity, function definitions, policies and grants.

Evidence labels throughout:

- **VERIFIED**: inspected code, a named reproducible local test, measured benchmark, read-only deployed metadata, or linked official documentation. Local tests prove their particular inputs, not every possible state.
- **INFERRED**: a conclusion derived from that evidence, including projected production costs or business risks.
- **UNTESTED**: not exercised or not measurable from the available evidence.
- **BLOCKED**: requires authorization/provider access or enabling live operations outside this audit's scope.

Feature labels are separate: **IMPLEMENTED** means the named local capability exists; **PARTIAL** means important parts are absent; **MOCKED** means synthetic execution; **MISSING** means no active implementation was found. None of these alone means production-ready.

## 1. Executive summary

**VERIFIED:** SellerPiece has a substantial deterministic recommendation and simulation engine, seven named strategies, reusable profiles, SKU enrollment, cost-based price bounds, manual approval, protected listings, emergency stop, explanations and persistent history. It is not currently an operating Amazon repricer. In a live workspace, the execution engine unconditionally rejects price application; automatic live mode cannot be enabled through its controls. Dry run records a simulation without changing the product price. Fixture execution can change fixture catalog prices only.

**VERIFIED:** A read-only Amazon offer route exists. A separate Listings Items price validation-preview helper exists and is mock-tested, but has no application route or worker caller. There is no repricer scheduler, pricing notification consumer, durable Amazon price mutation queue, actual price submission, uncertain-response reconciliation or Amazon-confirmed price history. Listing creation/feed workers elsewhere in the repository do not supply these capabilities to the repricer.

**INFERRED:** The highest-value next work is trustworthy inputs and execution reliability, before more elaborate strategy names. The configured floor is mathematically conservative under its configured linear assumptions. It can nevertheless allow a real loss when fees are missing, tiered or changed: zero estimates count as complete, and old COGS is accepted. Offer observations also lack durable seller/marketplace/ASIN identity binding.

**VERIFIED:** All five requested catalog sizes were exercised without Amazon calls or database writes. The 5,000-SKU recommendation executor took 5.74 seconds and its fixture HTTP/persistence path 7.43 seconds in this run. Repeated array scans, full state persistence, growing histories and substantial process memory growth make these development measurements insufficient for a production capacity claim. Amazon's offer-read budget, not arithmetic alone, is a major bottleneck.

**UNTESTED/BLOCKED:** No actual marketplace price, Featured Offer win, sales uplift, realized margin improvement, production workload latency or live write recovery was verified. No profitability or competitive-success promise is justified.

## 2. Architecture and file-by-file map

```mermaid
flowchart TD
  UI[Profiles, enrollment, bounds, approvals UI] --> API[Workspace API and authenticated live routes]
  API --> LOAD[Load tenant catalog, orders, costs, automation JSON]
  LOAD --> ENGINE[executeAutomation]
  ENGINE --> RULE[selectRule and protection checks]
  RULE --> BOUNDS[costAt, minimumPrice, effectiveBounds]
  BOUNDS --> DECIDE[reprice: strategy, freshness, movement limits]
  DECIDE --> PROP[Proposal and execution explanation]
  PROP --> APPROVE[Revision-bound manual approval and 15-minute expiry]
  APPROVE --> CHECK[Recheck guards and current price]
  CHECK --> LIVE{Live workspace?}
  LIVE -->|Yes, applying price| HOLD[Reject: live execution unavailable]
  LIVE -->|Dry run| DRY[Simulated log, no price mutation]
  LIVE -->|Fixture application| FIX[Change local fixture price: Applied simulation]
  PROP --> SAVE[CAS save_automation_state and tenant projections]
  HOLD --> SAVE
  DRY --> SAVE
  FIX --> SAVE
  READ[Explicit offer-read UI action] --> OFFERS[readCompetitorOffers: getItemOffers]
  OFFERS --> SAVE
  PREVIEW[validatePricePreview: exported helper, tests only] -.-> VALID[GET listing, PATCH VALIDATION_PREVIEW]
  MISSING[No repricer send queue, Amazon confirmation or reconciliation worker]
```

All paths in the map below refer to baseline implementation unless marked audit addition. **VERIFIED by source inspection.**

| File | Responsibility, dependencies and execution status |
|---|---|
| [src/pages/AutomationWorkspace.tsx](E:/sellerboard/src/pages/AutomationWorkspace.tsx:75) | Repricer/PPC page, profile forms, enrollment, pauses, safety settings, models, approvals/history; shared `save("automation/actions", ...)`. Explicit `automation/offers` action near line 1567. Live Automatic option disabled. Cost editor defaults absent components to zero. |
| [src/components/RepricerProducts.tsx](E:/sellerboard/src/components/RepricerProducts.tsx) | Catalog presentation, filters, selected products, computed status/estimated economics/ownership. Builds per-product state for UI calculations. “Active” includes holds; it does not indicate a running Amazon worker. |
| [src/components/RepricerProductSelector.tsx](E:/sellerboard/src/components/RepricerProductSelector.tsx) | SKU/ASIN selection, 500-selection boundary, first 500 matching rows; works from already-loaded catalog. |
| [src/components/RepricerPricingEditor.tsx](E:/sellerboard/src/components/RepricerPricingEditor.tsx) | Product overrides, manually supplied Seller Central bounds, bound/estimated-profit preview; delegates formulas to domain functions. |
| [src/components/RepricerPriceChart.tsx](E:/sellerboard/src/components/RepricerPriceChart.tsx) | Observation and simulated-execution history, not Amazon write confirmation. Own item price and competitor landed price can appear on the same chart. |
| [src/components/AutomationForm.tsx](E:/sellerboard/src/components/AutomationForm.tsx) | Profile fields and strategy-dependent advanced settings; converts displayed money/percentages to minor units/basis points. |
| [src/context.tsx](E:/sellerboard/src/context.tsx), [src/api.ts](E:/sellerboard/src/api.ts) | Shared workspace state, persistence request and mode-specific API access; no independent marketplace execution in the browser. |
| [src/domain/automation-types.ts](E:/sellerboard/src/domain/automation-types.ts), [automation.ts](E:/sellerboard/src/domain/automation.ts) | Profiles, assignments, models, observations, proposals/executions/control contracts and defaults. Shared repricer/PPC state and revision. |
| [src/domain/repricer.ts](E:/sellerboard/src/domain/repricer.ts:196) | `reprice`, `selectRule`, `matchesScope`, `isProtected`, `fresh`, `changeGate`, `costAt`, `minimumPrice`, `profitAt`, `priceDeductions`. Pure deterministic decisions from supplied state; no network or persistence. |
| [src/domain/repricer-profiles.ts](E:/sellerboard/src/domain/repricer-profiles.ts:10) | `latestObservation`, seller-calendar `velocityAt`, `formulaPrice`, `effectiveBounds`, sampled `ownership24h`. Imports financial helpers from repricer. |
| [src/domain/cashflow.ts](E:/sellerboard/src/domain/cashflow.ts), [types.ts](E:/sellerboard/src/domain/types.ts) | Integer/BigInt monetary guards and underlying product/order/cost contracts. Financial ledger outputs are not automatically turned into authoritative repricer fee estimates. |
| [server/automation-validation.ts](E:/sellerboard/server/automation-validation.ts) | Zod action schemas, bounded values, allowed enums, currency and selection constraints; explicit run selections capped at 500 but omitted selection means whole catalog. |
| [server/automation-engine.ts](E:/sellerboard/server/automation-engine.ts:31) | `executeAutomation`: settings, proposals, approvals, revalidation, modes, synthetic application, rollback, audit entries. Live application rejection at lines 191–194; run/approve branches around 593/603. No Amazon client dependency. |
| [server/app.ts](E:/sellerboard/server/app.ts:118) | Fixture HTTP action route, request validation, rate/body limits and mode isolation. Fixture routes disabled in live mode. |
| [server/store.ts](E:/sellerboard/server/store.ts) | `FixtureStore`: clone, per-instance Promise queue, temporary-file/rename persistence. Serializes one instance, not multiple processes; queue is not bounded. |
| [server/live.ts](E:/sellerboard/server/live.ts:255) | Authenticated action route loads tenant state, runs engine and CAS-saves via service RPC. Offer route at 274 obtains tenant credential, verifies product marketplace, reads and saves observation. No price-write route. |
| [server/supabase.ts](E:/sellerboard/server/supabase.ts:31), [sessions.ts](E:/sellerboard/server/sessions.ts), [crypto.ts](E:/sellerboard/server/crypto.ts) | Verified authentication, selected membership and writer role, session/origin protection, service-only database access and encrypted credentials. `loadLiveWorkspace`/`readRows` load complete bounded catalogs and date-windowed financial data. |
| [server/amazon-automation.ts](E:/sellerboard/server/amazon-automation.ts:38) | `readCompetitorOffers` maps v0 lowest offers to observations. `validatePricePreview` at 132 is a non-persistent validation helper, only test-referenced. |
| [server/amazon.ts](E:/sellerboard/server/amazon.ts) | `AmazonClient`, official regional hosts, access-token header, bounded retry/status logic, decimal conversion. No shared per-seller operation limiter. |
| [server/sync.ts](E:/sellerboard/server/sync.ts) | `clientFor`: tenant credential decryption and LWA token refresh, then fresh AmazonClient. General financial/catalog sync is separate; it does not maintain repricer fee tiers or a price worker. |
| [server/index.ts](E:/sellerboard/server/index.ts), [bulk-worker.ts](E:/sellerboard/server/bulk-worker.ts) | Starts listing/bulk worker, not a repricer scheduler. No active timer/queue consuming repricing recommendations. |
| [server/listing-provider.ts](E:/sellerboard/server/listing-provider.ts), [bulk-feed.ts](E:/sellerboard/server/bulk-feed.ts) | Separate new-listing/JSON feed submission infrastructure with gates and mutation handling. Not connected to repricer proposals; reuse would require deliberate integration and price-specific safeguards. |
| [20261013102307_repricer_ppc_automation.sql](E:/sellerboard/supabase/migrations/20261013102307_repricer_ppc_automation.sql) | Canonical state, projection tables, membership RLS, transactional `save_automation_state`, actor/role validation and revision compare-and-swap. |
| [20261014073241_repricer_profile_projection.sql](E:/sellerboard/supabase/migrations/20261014073241_repricer_profile_projection.sql) | Removes deleted rule projections transactionally while preserving history. |
| [20261014095426_saas_accounts_onboarding.sql](E:/sellerboard/supabase/migrations/20261014095426_saas_accounts_onboarding.sql), [20261014151320_public_verified_signup.sql](E:/sellerboard/supabase/migrations/20261014151320_public_verified_signup.sql) | Membership/session policy chain and verified-user requirements underlying tenant reads; evaluate latest definitions, not just original automation DDL. |

### Persistence and deployed metadata

**VERIFIED:** Canonical `automation_state` is one JSON document and revision per tenant. Projections are `repricing_rules`, `repricing_assignments`, `competitor_observations`, `repricing_events`, `price_history`, `advertising_accounts`, `managed_campaigns`, `ad_groups`, `ad_keywords`, `ad_targets`, `search_term_performance`, `ppc_automation_rules`, `automation_execution_logs`, `seller_approvals`. Cost models and proposals reside in canonical JSON; the migration creates `advertising_accounts` but the state projection writer does not populate it. These names do not imply normalized execution queues.

`save_automation_state` verifies owner/admin membership for the server-supplied actor, locks the tenant row, requires expected revision and exactly one revision increment, saves JSON, projects retained arrays and writes an audit entry. Browser roles cannot execute it or directly insert projection rows. It does not update the database product price. `price_history` is written for **Applied (simulation)** events, not confirmed marketplace updates.

Read-only metadata confirmed existing project `reyo-image-host`, immutable ID `owrztiubkhgfnsyiczzi`, organization `mtfbolnxgpzcckgsfucs`, region `ap-south-1`, active status. Deployed RPC definition matched the inspected migration; authenticated/anonymous execution grants were false and tenant-read policies used membership checks. **UNTESTED:** independent account ownership beyond the connected organization's project metadata; production cross-account requests were not made. No private application rows were exported.

## 3. Complete feature inventory

| Capability | Status | Actual scope / evidence |
|---|---|---|
| Fixed price strategy | MISSING | Manual min/max and equal-bound constraints exist, but no named fixed-price strategy; unchanged target returns hold. `reprice`. |
| Competitor matching, fixed undercut | IMPLEMENTED | New-condition landed offers, own shipping subtraction; fixed adjustment only. |
| Percentage undercut | MISSING | No percentage strategy field/calculation. Basis points elsewhere control margin, movement and deadband. |
| Featured Offer targeting | PARTIAL | Observed winner following and heuristic upward testing; no eligibility model/FOEP integration. |
| Profit maximization | PARTIAL | Named strategy is bounded price testing, not optimization of expected units × contribution. |
| Minimum/maximum, currency profit, net margin | IMPLEMENTED | Profile/override bounds and conservative configured-model floor. Real-world completeness is partial. |
| Margin / ROI / COGS-markup limits | IMPLEMENTED | `formulaPrice`; markup and net ROI are distinct. |
| Price recovery | PARTIAL | Upward tests and legacy no-eligible-offer increases; disappearance and demand evidence incomplete. |
| Inventory awareness | PARTIAL | Liquidation deadline/target-stock pace using supplied stock and shipped history; no inventory freshness or low-stock profit optimization. |
| Fulfillment awareness | PARTIAL | FBA/FBM, optional same-channel and seller-rating filter; no Prime/service/location economics. |
| Manual approval, paused/read-only/recommendation/dry run | IMPLEMENTED | Engine and browser tests. Live application still rejected after approval. |
| Automatic execution | MOCKED | Fixture-only product mutation. Automatic live configuration is rejected. |
| Enrollment, protection, emergency stop | IMPLEMENTED | Explicit assignment/enrollment; protection/stop rechecked at application. |
| Offer reads | PARTIAL | Explicit v0 getItemOffers route, no continuous monitoring or notification subscription. |
| Validation preview | PARTIAL | Exported, mock-tested helper; not integrated into UI approval/execution. |
| Amazon price writes and confirmation | MISSING / DISABLED | No repricer write dispatcher or confirmed-price lifecycle. |
| Audit/explanations/history | PARTIAL | Deterministic reason and rejected/simulated records; no durable Amazon confirmation trail. |
| Historical replay / strategy evaluation | MISSING | Unit fixtures and audit harness are not a backtesting product. |
| AI-assisted decisions | MISSING in repricer | No paid or model-generated price decision; retain deterministic separation. |

## 4. Existing pricing algorithms and exact formulas

### Selection and common gates

**VERIFIED:** `selectRule` requires an enabled, enrolled assignment and eligible enabled rule with matching currency/scope. Ordering is priority descending, specificity SKU > ASIN > Group > Category > All, then ID lexical order. Merely creating a profile does not enroll products; new assignments are paused until explicitly enabled. Profiles have no separate marketplace field; currency and product identity supply partial scoping.

Before recommending: module enabled/not read-only/not stopped, listing not protected, eligible rule, initial reference for the three core strategies, UTC operating schedule, cooldown/day limits, positive COGS, matching fresh model, solvable bounds, fresh non-future observation, no pending/suppressed flag, valid own landed price, and Amazon-source own price equal to current catalog price. Eligible competitors are New, match configured channel/same-channel, and meet a configured rating threshold (unknown ratings fail that filter).

Let `P` be current item price, `S` own shipping = observed own landed − own item price, `L` eligible competitor item+shipping, `A` fixed adjustment, `[F,U]` final bounds. All money below is minor currency units. After strategy calculation, clamp to `[F,U]`; core deadband can hold; movement exceeding the configured basis-point limit holds rather than taking a smaller step. Exact equality becomes no-change hold.

| Strategy | Exact target before common clamp | Activation and limits |
|---|---|---|
| Match lowest | `min(L) − S` | Eligible offers required, except optional legacy recovery below. |
| Undercut lowest | `min(L) − S − A` | Fixed money undercut, not percentage. |
| Featured offer | `min(L where featured=true) − S` | Missing eligible featured competitor holds. Does not undercut. |
| Sales velocity (legacy) | `P+A` if shipped units/day ≥ high; `P−A` if ≤ low; otherwise `P` | Lookback filter uses UTC dates and shipped product orders. Unlike core `velocityAt`, does not explicitly filter order currency; no coverage proof. |
| Maximize profit | Own winner: `P + max(1,floor(A/(1+4u)))`. Not own winner: `max(P−A, min(P−1, C−A))`, where `C` is lowest eligible featured landed price minus S, falling back to all eligible offers | `u=clamp((P−F)/max(1,U−F),0,1)`. Up-test interval is base interval × `(1+4u)` since last simulated applied increase. Unknown own ownership holds. Bounded heuristic; no elasticity/expected-profit estimation. |
| Maximize sales | Lowest eligible featured landed price − S; if own winner and no competitor winner, target P | Missing ownership/featured evidence holds in the competitive branch. Follows an observation; does not estimate achievable unit sales. |
| Liquidation | `P − max(1,min(A,ceil((P−F)/days)))` if pace behind | Future seller-calendar deadline; remaining=`stock−targetStock`; required units/day=`remaining/days`; hold when target reached or shipped velocity ≥ required. |

For core strategies, `velocityAt` uses seller-calendar dates, matching product currency and shipped units/lookback days. Liquidation uses its stock/deadline branch first. For Maximize profit/sales with **zero raw competitor offers**, positive initial baseline and positive current velocity are required: ≥`max(highVelocity,1.1×baseline)` permits the shrinking upward test only if enabled; ≤`0.8×baseline` steps down; middle range holds. Filtering all raw competitors out does not enter this core single-seller branch.

For legacy Match/Undercut, **no eligible offers**, including all offers filtered out, can trigger `P+A` if `increaseWithoutCompetition` is enabled, without demand evidence. Featured offer always holds in this situation. Audit R4 reproduces this difference. A lowest-offer response is not a complete competition census.

Core deadband: hold when current and target are inside bounds and `abs(target−P)×10000 ≤ P×deadbandBps`. It is not applied to the four legacy strategies. Cooldowns/day counts and upward-interval history currently count **Applied (simulation)** events; future real execution must replace this with confirmed/uncertain-intent accounting, not merely reuse these statuses.

### Monetary model and floors

**VERIFIED:** `integral`/`safeMoney` and BigInt multiplication/division avoid binary floating arithmetic in financial floors. Define `ceildiv` for nonnegative integers, COGS `C`, percentage fee `f` basis points, tax `t`, margin target `m`, minimum profit `q`, and `K=C+fixedFee+shipping+packaging+returns+advertising`.

`priceDeductions(P)` returns `fee=ceildiv(P×f,10000)` and tax `ceildiv(P×t,10000+t)` for GST inclusive, otherwise `ceildiv(P×t,10000)`.

`profitAt(P)`:

- GST inclusive: `P−K−ceildiv(P×f,10000)−ceildiv(P×t,10000+t)`.
- Percentage allocation: `P−K−ceildiv(P×(f+t),10000)−I(f>0 and t>0)`.

The latter adds a conservative minor unit when both rates apply. It is an estimate with rounding protection, not an exact statement of the eventual settlement. UI separately rounded deductions can differ by a minor unit from the conservative estimate.

For the floor, set `r=f+t` in allocation mode or `f+ceildiv(t×10000,10000+t)` in inclusive mode; `B=K+I(r>0)+I(f>0 and t>0)`:

```text
profitFloor = ceildiv((B+q)×10000, 10000−r)
marginFloor = ceildiv(B×10000, 10000−r−m)
minimumPrice = max(profitFloor, marginFloor)
```

`r+m≥10000` is impossible and holds; floor above 100,000,000,000 minor units is rejected. This is conservative for the declared flat costs and rates. The audit sweeps 2,400 above-floor minor-unit points across tax/fee combinations and confirms both targets under that same model.

`formulaPrice`: Manual uses input; Margin solves the floor with minimum profit zero and specified margin; ROI uses required profit `ceildiv(C×ROI_bps,10000)`; COGS markup uses `ceildiv(C×(10000+markup_bps),10000)`. A markup is not net ROI; the independent safety floor still applies.

`effectiveBounds` lower = maximum of profile/product minimum, modeled profit floor, enabled manually configured Seller Central minimum and captured initial price ×0.5 rounded upward. Upper = minimum of supported range, profile/product maximum, enabled configured Seller Central maximum, initial price ×1.5 rounded downward, optional competitive threshold minus own shipping, optional 90-day median ×1.25 rounded downward. Missing optional bounds are omitted. Conflicts identify the responsible limits and hold. Product overrides bypass inherited formula evaluation but not the safety floor/envelope.

The median +25% limit and initial ±50% envelope are application policies. **UNTESTED:** their suitability by marketplace/category. They are not verified universal Amazon pricing rules. The current offer adapter does not populate competitive threshold or median fields; Seller Central bounds are manually entered, not confirmed against Amazon.

## 5. Price-change execution trace

**VERIFIED** from `AutomationWorkspace`, live/fixture routes, `executeAutomation` and database migration:

1. Seller saves profile, assumptions and assignment, explicitly enrolls/resumes selected SKUs. Server validates action, identity and writer role.
2. An explicit run loads workspace inputs and calls `reprice` for each selected product. Omitted selection runs the entire catalog, despite explicit selections being limited to 500.
3. Engine creates a new UUID proposal and execution reason, including rejected decisions. Every repeated run creates new records; no event identity coalesces duplicates.
4. Recommendations store decisions without applying. Manual approval requires current global revision, Recommended status and explicit confirmation. Approval records are appended before the final apply validation, so an approval record alone is not proof of execution.
5. Apply rechecks protection, stop/mode, 15-minute expiry, rule/model/observation freshness, unchanged own/catalog price, current floor/ceiling, maximum movement, schedule and counts. It checks safety, not a full fresh strategy recomputation. Config mutations increment revision and invalidate pending approvals; PPC mutations do too.
6. Live application rejects unconditionally. Dry run records Simulated with no product change. Authorized fixture Automatic/manual application changes only the in-memory fixture product and records Applied (simulation); fixture store persists that workspace.
7. Live route commits automation JSON/projections via revision CAS and reloads workspace. Stale writers receive a conflict. No Amazon mutation or real-price confirmation follows.
8. Rollback constructs a reverse proposal from an Applied (simulation) entry and subjects it to current guards. It is not a marketplace rollback mechanism.

Offer-read identity trace: verified tenant → encrypted credential → LWA access token → marketplace must match product → mapped IN/EU/INR or US/NA/USD → ASIN request → ASIN/currency/positive-price/own-seller checks → stored product-ID observation. All own seller offers are excluded from competitors. **Gap:** stored observations lack seller-account/ASIN/marketplace binding; changing the product ASIN can reuse an old observation if own price/currency still match (audit R2). An incorrect marketplace echo is not checked (R5).

Preview-only trace: recompute proposal match → GET authorized seller/SKU listing → select matching marketplace/currency ALL-audience offer and single unscheduled price → verify current price → clone full purchasable_offer attribute → replace price → PATCH with `mode=VALIDATION_PREVIEW` → parse validation status/issues. This preserves sibling attribute content in the mock test. No route invokes it, no provider confirmation was obtained, and GET ASIN identity is not independently checked here.

## 6. Profitability and floor-price analysis

| Cost / financial input | Verified treatment | Limitation / implication |
|---|---|---|
| Production/product cost | Latest matching-currency cost period ≤ seller date, else product.cost; nonpositive holds | No COGS freshness/completeness flag. A 2020 positive cost is accepted today (R1). |
| Packaging | Per-product fixed allowance | Zero can mean unknown or genuinely zero; no distinction. |
| Referral / closing fees | One percentage plus fixed allowance can approximate | No category/price-band/fulfillment-specific fee schedule or quote, component coverage or version. |
| FBA / Easy Ship / fulfillment | Shipping/fixed allowance | No weight, distance, zone, storage or tier computation; no fulfillment-specific cost model selection. |
| GST / other tax | Inclusive output-tax extraction or allocated percentage | No full input-credit/tax-on-fees/recoverability engine. Seller must avoid overlapping allocations; schema cannot prove tax coverage. |
| Customer shipping | Used for landed competitor comparison and own shipping subtraction | Revenue from customer shipping is not explicitly included in `profitAt`; whether shipping allowance is gross or net is undocumented/unenforced. |
| Discounts / promotions | No explicit price adjustment in model | Current target may not equal realized post-promotion revenue. |
| Returns / refunds | Flat per-unit allowance | Not inferred from refund cohort economics; actual fee recovery not modeled. |
| Advertising | Optional flat allowance | No automated attribution to expected units or contribution optimization; zero is accepted. |
| Minimum net profit / margin | Both analytically constrained | Only as accurate as the included assumptions; not guaranteed realized profit. |

**VERIFIED:** No code automatically reconciles actual Amazon financial-event fees into the repricer cost model. Existing ledger normalization tests protect against double counting advertising invoices/parent transaction totals, but that does not certify the repricer estimate. Repricer cost fields are manually aggregated estimates and can double count economic components if the seller supplies overlapping inputs.

**VERIFIED:** Missing model, zero COGS or expired model confirmation holds. **VERIFIED deficiency:** fresh confirmation of zero fees and old COGS is accepted as complete. R1 shows a configured positive-profit floor producing negative modeled profit when one omitted synthetic fixed cost is added. R7 tests an illustrative tier discontinuity at 10,000 minor units: declared flat fees predict 7,000 profit, while an illustrative omitted 8,000 tier charge produces −1,000. These synthetic values are not an Amazon fee schedule; they prove model incompleteness, not a particular seller's loss.

**INFERRED release requirement:** Essential cost components need explicit known/unknown/not-applicable states, source/version/effective dates and market/fulfillment coverage. Missing or expired essentials should hold rather than silently become zero. A fee-tier-aware candidate evaluation must prove the chosen floor on both sides of every applicable discontinuity; the present linear solver cannot establish that proof.

Decimal evidence: SP-API `decimalMinor` converts valid two-decimal strings with BigInt and rejects extra precision. Existing tests include `123.45`, `-0.01`, rejection of `1.234`; new sweeps exercise one-minor-unit jumps. UI money entry uses `Math.round(Number(raw)*100)` with form constraints; arbitrary invalid fractional input is not an exact-decimal parser. No demonstrated normal two-decimal UI error was found; do not infer one just from binary floating point.

## 7. Security and safety scenario results

**VERIFIED:** Live routes apply same-origin checks, verified authentication, membership-scoped loading and owner/admin writer authorization. Service credentials and refresh tokens stay server-side; encrypted credentials have tamper tests. RLS and service-only RPC prevent browser-direct projection forgery. Database tests exercise two tenants, foreign actors, denied writes and revision conflicts in isolated PGlite. This is substantial isolation evidence, not a fresh production penetration test.

| # | Required scenario | Result and evidence |
|---|---|---|
| 1 | Competitor below minimum | **VERIFIED:** target clamps to floor; excessive movement may instead hold. New audit floor test and existing repricer tests. |
| 2 | Competitor disappears | **VERIFIED/PARTIAL:** legacy can increase without demand proof; core requires positive velocity baseline. R4; lowest-offer subset does not establish disappearance. |
| 3 | Featured Offer unavailable | **VERIFIED:** dedicated Featured offer/core competitive ownership branches hold when required signal missing. `repricer-refinement`, audit guard test. |
| 4 | Eligibility changes | **VERIFIED gap:** `IsFeaturedMerchant` not retained/enforced; winner state is not eligibility. R5. Real eligibility transitions **UNTESTED**. |
| 5 | Different fulfillment | **VERIFIED:** FBA/FBM and same-channel filters; unknown premium service/delivery differences not modeled. Audit filter test. |
| 6 | Shipping reverses cheapest offer | **VERIFIED:** compare item+shipping, subtract own shipping. Audit test picks 9,000 landed over 8,000+2,000. |
| 7 | Stale data | **VERIFIED:** old/future observations hold, as do old model confirmations; own Amazon price mismatch holds. Audit guard tests. COGS age not checked. |
| 8 | 429 / 403 / 500 / malformed API | **VERIFIED mocks:** 429 retries; 403 no retry; 500 retries five then throws; invalid JSON/schema throws without observation. Existing `amazon.test` and new transport audit test. No real outage test. |
| 9 | Simultaneous workers | **VERIFIED:** one fixture store serializes five duplicate runs; SQL CAS rejects competing revisions/foreign actors. **MISSING:** per-listing worker lease, distributed execution idempotency. No price workers exist. |
| 10 | Seller changes price during processing | **VERIFIED:** catalog before-price mismatch or Amazon own-price mismatch rejects application. Audit approval test. Independent marketplace change between future send and confirm is **UNTESTED**. |
| 11 | Protected listing event | **VERIFIED:** protection checked during decision and apply; config change invalidates approvals. Tests include no preview network call when protected. |
| 12 | Disable/stop during execution | **VERIFIED:** paused enrollment/stop/mode and revision guards reject later approval. No in-flight Amazon request exists to cancel; future cancellation race **UNTESTED**. |
| 13 | Conflicting bounds | **VERIFIED:** hold with named conflicting boundary sources; new and refinement tests. |
| 14 | SKU/marketplace mismatch | **VERIFIED/PARTIAL:** live route checks credential/product marketplace; adapter checks ASIN echo/currency/own seller; price preview selects authorized SKU/market. Stored identity and marketplace echo gaps reproduced R2/R5. |
| 15 | Incomplete/outdated profit data | **VERIFIED/PARTIAL:** missing/nonpositive COGS and stale model hold; unknown zero components and ancient COGS pass (R1). |
| 16 | Price oscillates | **VERIFIED/PARTIAL:** cooldowns, daily caps, shrinking up steps/intervals and core deadband; refinement test exercises up-test/loss sequence. Legacy deadband absent. Long historical stability **UNTESTED**. |
| 17 | Retry after uncertain write | **BLOCKED/MISSING:** no actual repricer writer. No durable send intent, unknown-outcome state or read-before-retry recovery. Safe now because application disabled; critical before enabling. |
| 18 | Own seller appears as competitor | **VERIFIED:** adapter removes all own seller IDs, requires own offer; existing adapter test. Stored seller identity later lacks provenance. |
| 19 | Fee changes invalidate old floor | **VERIFIED gap:** no automatic fee refresh or tier selection; R1/R7 illustrate loss under changed economics. Real category fee change test **UNTESTED**. |
| 20 | Queued decision after config change | **VERIFIED:** approval revision mismatch rejects; 15-minute expiry rejects; changed bounds/protection/pause tests. No autonomous durable price queue exists. |

Additional constraints: approval equality is tied to a workspace-wide revision, so unrelated PPC changes can invalidate repricer approvals. Repeated observation timestamps use lexicographic UUID tie-break, not causal marketplace sequencing. The offer-read route does not itself check `AMAZON_AUTHORIZATION_VERIFIED`; OAuth authorization creation does. Existing credentials could therefore perform this read-only call despite that local flag; this is a gating consistency issue, not evidence of a live price-write bypass.

## 8. Tests and reproducible verification

Baseline first, before audit test additions:

```powershell
npx vitest run tests/repricer.test.ts tests/repricer-refinement.test.ts tests/automation.test.ts tests/amazon.test.ts tests/amazon-schemas.test.ts tests/amazon-automation.test.ts
```

**VERIFIED:** 58 checks / 6 files passed, 2.74 seconds. Relevant browser baseline: five tests passed in approximately one minute (automation, profile experience/refinement and visual layouts).

Audit additions: [tests/repricer-audit.test.ts](E:/sellerboard/tests/repricer-audit.test.ts), [deterministic fixture](E:/sellerboard/tests/fixtures/repricer-audit.ts), [performance harness](E:/sellerboard/scripts/audit-repricer-performance.ts), [raw measurements](E:/sellerboard/reports/repricer-audit-performance.json). The `AUDIT R…` tests intentionally demonstrate current limitations; a passing probe is not approval of the behavior. No production source was changed to make a test pass.

```powershell
npm test
npm run test:e2e
npm run build
npm run lint
npx tsx scripts/audit-repricer-performance.ts
```

Final regression results are recorded in the verification record accompanying this report. The first full unit run passed 268/268; two additional audit probes were then added for 500/malformed responses and fee-tier incompleteness. An initial build found an optional-currency type in the new test fixture action; specifying the required test currency corrected the harness, without changing application code. The final build/test/lint results supersede that initial attempt.

**VERIFIED final checks:** 270/270 unit/integration checks across 43 files passed in 37.42 seconds, including isolated database/RLS tests and 14 new audit tests. All 53 browser tests passed in 5.8 minutes, including the five focused repricer/PPC tests, unrelated modules and mobile/accessibility coverage. Type checking/production build and lint passed. Build retains its existing large-chunk advisory; the intentional invalid-financial-record browser scenario logs a recoverable render error and passes its recovery assertion. These are not marketplace or production email tests.

| Existing test file | Audit-relevant proof |
|---|---|
| [repricer.test.ts](E:/sellerboard/tests/repricer.test.ts) | Seller-date costs, integer floor rounding, rule priority, landed comparison and guards. |
| [repricer-refinement.test.ts](E:/sellerboard/tests/repricer-refinement.test.ts) | Enrollment and pause, boundaries/formulas, ownership coverage, independent core strategies, intervals/deadband/liquidation, reassignment and approval changes. |
| [automation.test.ts](E:/sellerboard/tests/automation.test.ts) | Modes, enablement, approval exactly-once simulation, protection/stop, validation and live refusal; PPC regressions. |
| [amazon-automation.test.ts](E:/sellerboard/tests/amazon-automation.test.ts) | Mock-only preview, attribute preservation, protected network refusal, own-seller filtering, currency/missing-price failures. |
| [amazon.test.ts](E:/sellerboard/tests/amazon.test.ts), [amazon-schemas.test.ts](E:/sellerboard/tests/amazon-schemas.test.ts) | Credential encryption, 429/403/retry bounds, decimal conversion, malformed data/download bounds and accounting normalization. |
| [database.test.ts](E:/sellerboard/tests/database.test.ts:870) | Actual migrations in isolated PGlite: tenant isolation, service-only automation writes, actor checks, revision conflicts, projection cleanup and history preservation. |
| [automation.spec.ts](E:/sellerboard/tests/e2e/automation.spec.ts), [repricer-experience.spec.ts](E:/sellerboard/tests/e2e/repricer-experience.spec.ts), [repricer-refinement.spec.ts](E:/sellerboard/tests/e2e/repricer-refinement.spec.ts), [automation-visual.spec.ts](E:/sellerboard/tests/e2e/automation-visual.spec.ts) | Interactive rule/assignment/enrollment/approval/protection/stop, persistence, override formulas, filters/history and reviewed screenshots. |

Machine-readable final evidence: [repricer-audit-verification.json](E:/sellerboard/reports/repricer-audit-verification.json). Scope of each check is recorded separately from production verification.

No test above sends marketplace requests; provider-facing tests inject transports. Browser tests run the test fixture server and mocked/local services. Actual Amazon response semantics, tenant-scale database performance and live price confirmation remain **UNTESTED/BLOCKED**. Real email, AI and OAuth delivery tests were outside this audit.

## 9. Performance benchmarks and limits

**VERIFIED measured run:** Windows x64, Node v26.7.0; deterministic clock `2026-10-13T10:00:00.000Z`, recorded 22 October 2026. Synthetic per-SKU model/assignment/observation, one rule, empty starting financial and execution histories. Three pure-decision trials per strategy/size after a warm-up; executor and fixture HTTP each one trial. Recommendations only; assert every SKU has a proposal and catalog prices remain unchanged. 26 completed cases, zero Amazon requests, zero database queries, zero production mutations.

| SKUs | Match median ms | Profit median ms | Liquidation median ms | Executor ms | Fixture HTTP + file save ms | Canonical automation bytes | HTTP bytes |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 4.21 | 2.81 | 7.03 | 5.51 | 212.19 | 14,558 | 17,875 |
| 100 | 92.70 | 74.35 | 107.34 | 41.83 | 65.30 | 136,058 | 166,555 |
| 500 | 193.99 | 147.98 | 366.93 | 160.54 | 226.28 | 678,458 | 830,955 |
| 1,000 | 365.62 | 373.96 | 716.49 | 465.82 | 542.98 | 1,356,458 | 1,661,455 |
| 5,000 | 4,441.67 | 8,305.94 | 14,442.40 | 5,735.46 | 7,427.48 | 6,804,458 | 8,341,455 |

Match throughput at those medians is approximately 2,374 / 1,079 / 2,577 / 2,735 / 1,126 decisions/second. The 5,000 executor is approximately 872 recommendations/second; fixture HTTP 673/second. These are local arithmetic/storage figures, not an Amazon update rate or SLA. Small cases include warm-up/GC/noise; one-trial executor results should not be treated as statistically established percentiles.

| SKUs | Executor CPU user+system ms | Executor heap after MiB | Executor RSS after MiB |
|---:|---:|---:|---:|
| 10 | 31 | 57.0 | 173.2 |
| 100 | 47 | 59.0 | 259.2 |
| 500 | 172 | 67.6 | 657.5 |
| 1,000 | 515 | 77.6 | 1,441.3 |
| 5,000 | 4,781 | 118.9 | 3,003.4 |

Memory is the process's before/after snapshot in a sequential long-running harness, without forced GC, not per-request allocation or measured peak. Native allocations, repeated Intl formatter construction and retained allocator pages may contribute; causation and leak behavior are **UNTESTED**, so do not describe this as proven linear per-catalog memory or a confirmed leak. The growth is a strong profiling signal. CPU accounting is coarse on this platform and excludes wall-time waits; raw JSON retains all trials and both snapshots.

**VERIFIED concurrency probe:** five concurrent duplicate 100-SKU runs on one FixtureStore completed in 216.77 ms, final revision 5 and 500 retained proposals. Serialization works, deduplication does not; queue is unbounded. Rule-update invalidation and SQL revision races are separately covered by tests, not a distributed production stress test.

**VERIFIED source bottlenecks:** server calls scan assignments, models, observations, costs and executions repeatedly per SKU; core strategies also scan orders. At increasing history sizes this becomes at least product × retained-history work. Run-all loops synchronously on the Node request thread. UI decisions run from the loaded catalog, not server-paginated recommendation data. A missing product selection bypasses the 500-selected-product cap (R6), allowing authenticated heavy full-catalog work.

`loadLiveWorkspace` makes at least 15 table-read paths (some paginated), loads full automation JSON and full catalog with a 10,000-row safety ceiling; financial history is date-windowed, normally 90 days with comparison-window adjustments. A capped load throws rather than silently truncating. An action reloads the workspace after saving. One RPC call loops all retained projection rows and serializes the entire JSON under one tenant lock. **INFERRED:** a clean N-SKU recommendation state with one rule entails about `1+4N` projection INSERT attempts (assignments, observations, executions, repricing events), in addition to canonical update, audit, membership/trigger work; this is static loop counting, not measured database latency. Every later action revisits retained history, even unchanged rows. Repricer and PPC contend on the same tenant revision/lock. No production SQL benchmark was run.

### Amazon request budget, distinct from local calculation

The implemented adapter requires one getItemOffers request per product read and `clientFor` refreshes LWA for each new client call; it has no bulk repricer refresh orchestration or token cache. Amazon documents default getItemOffers **0.5 requests/second, burst 1**. Approximate steady-state read sweep budgets below exclude retries, token refresh and persistence; first-burst timing may shave one interval. Actual approved plans can differ. [Official operation](https://developer-docs.amazon/sp-api/reference/getitemoffers).

| SKUs/reads | Approximate default sweep | Current request requirement if individually refreshed |
|---:|---:|---|
| 10 | 20 seconds | 10 SP-API + 10 LWA calls |
| 100 | 3m 20s | 100 + 100 |
| 500 | 16m 40s | 500 + 500 |
| 1,000 | 33m 20s | 1,000 + 1,000 |
| 5,000 | 2h 46m 40s | 5,000 + 5,000 |

**INFERRED:** at default plan a 5,000-item full sequential sweep cannot keep every observation within a 60-minute freshness budget; prioritize change events and selected reads instead of extending freshness blindly. No benchmark made these calls.

## 10. Amazon integration and missing capabilities

Official documentation checked 22 October 2026; current documentation, not inferred seller UI behavior:

| Surface | Official behavior | Repository status |
|---|---|---|
| [getItemOffers v0](https://developer-docs.amazon/sp-api/reference/getitemoffers) | Lowest offers for an ASIN/marketplace, condition/customer filters; default 0.5 rps/burst 1 | Implemented explicit read; excludes own seller; not complete competition discovery. |
| [getCompetitiveSummary](https://developer-docs.amazon/sp-api/reference/getcompetitivesummary) | Up to 20 ASIN/market requests; featured buying options, reference prices and lowest offers; default 0.033 rps/burst 1 | MISSING in repricer. Useful richer signals but still rate-budgeted. |
| [Featured Offer expected price batch](https://developer-docs.amazon/sp-api/reference/getfeaturedofferexpectedpricebatch) | Up to 40 requests; default 0.033 rps/burst 1; computed pre-promotion price, no guaranteed win; fulfillment/location matter | MISSING. Would be evidence for guarded decisions, not a guarantee. |
| [Product Pricing API/notifications](https://developer-docs.amazon/sp-api/docs/product-pricing-api) | Current 2022-05-01 with legacy v0; pull and push signals, including ANY_OFFER_CHANGED and PRICING_HEALTH | No pricing subscriptions, event ingestion, dedupe or coverage monitoring. |
| [Listings Items validation preview](https://developer-docs.amazon/sp-api/docs/preview-errors-before-partially-updating-a-listing) | Requires seller authorization and Product Listing role; whole-attribute PATCH, `mode=VALIDATION_PREVIEW`, schema-correct payload | Helper-only and mock-tested. No proof of approved roles or real preview. |
| [patchListingsItem](https://developer-docs.amazon/sp-api/reference/patchlistingsitem) | Seller/SKU/market identity, top-level attributes; default 5 rps/burst 5 | No non-preview repricer submission. Do not remove preview mode to “enable” execution. |
| [Listings Items lifecycle](https://developer-docs.amazon/sp-api/docs/listings-items-api) | Read, preview and update capabilities are distinct | Repricer lacks accepted/processed/current-price reconciliation lifecycle and issue handling. |
| [Feed workflow](https://developer-docs.amazon/sp-api/docs/submit-a-feed) | Upload document, submit, poll and inspect processing report; legacy XML/flat listing feeds unsupported since July 2025 | JSON_LISTINGS_FEED exists for separate listing work; no repricer feed batch, per-row price confirmation or recovery integration. |

**VERIFIED client reliability:** official regional hosts/path guard, token header, 30-second timeout, five attempts for retry-safe requests with 429/500/502/503/504, exponential delay plus jitter, Retry-After and rate header handling; 403 fails immediately. Network exceptions/timeouts are not automatically replayed. Malformed successful responses fail parsing/validation.

**VERIFIED limitations:** throttling is per new client instance and lacks an operation/seller shared token bucket or concurrent lock; absent rate headers do not trigger a default proactive plan. Repeated calls recreate clients and refresh tokens. Generic safe-request retries suit reads/preview, not blindly replayed future price writes. Provider acknowledgment is not a confirmed price. The observation adapter discards eligibility, delivery promise/Prime and provenance fields and does not populate price-health suppression, reference/median thresholds or pending-update status.

Runtime inspection found `APP_MODE=live`, `AMAZON_AUTHORIZATION_VERIFIED=false`, `AMAZON_LISTINGS_WRITE_ENABLED=false`. These settings were not changed. The engine's live price refusal is independent of those two Amazon flags, so merely flipping them would not implement a repricer. **BLOCKED:** actual pricing role approval, marketplace permissions, real offer correctness and live update confirmations are outside authorized audit execution.

## 11. Ranked bugs and release risks

Severity is relative to enabling a financially consequential system. No live price loss was observed; the disabled writer prevents these from being current automatic-write incidents.

| ID / severity | Finding, evidence and consequence | Required next treatment |
|---|---|---|
| R0 / P0 live-release blocker | No durable price intent/send/reconcile lifecycle. `automation-engine.apply`, unused preview, absence of repricer worker. A future naive writer could duplicate uncertain requests or report unconfirmed prices as applied. **VERIFIED missing; financial consequence INFERRED.** | Implement independently tested state machine and kill switches before any live canary. |
| R1 / P1 | Unknown zero fees/fresh confirmation and arbitrarily old COGS pass; no tiers/automatic fee revisions. `CostModel`, `costAt`, `minimumPrice`, model editor; audit R1/R7 reproduce optimistic economics. **VERIFIED.** | Explicit essential component completeness/freshness, authoritative fee provenance, candidate tier validation. |
| R2 / P1 | Stored observation only binds product ID; changed ASIN can reuse it. Marketplace echo ignored; eligibility omitted. `latestObservation`, adapter schemas and audit R2/R5. **VERIFIED.** | Bind tenant/seller/SKU/ASIN/market/currency/fulfillment/input versions; reject mismatch before calculation. |
| R3 / P1 capacity | Full-state load/rewrite/projection loops, repeated scans, uncapped run-all and growing histories. Benchmarks and RPC source. **VERIFIED structure; production impact INFERRED.** | Bounded job chunks, indexed snapshots, paged history, append-only decisions and incremental persistence. |
| R4 / P1 future throughput | No repricer event pipeline/shared seller-operation limiter or refresh-token cache. `AmazonClient`, `clientFor`, worker inventory. **VERIFIED.** | Explicit budgets, notifications plus reconciliation sweeps, bounded fair queues and cached access tokens. |
| R5 / P2 | No dedupe; same run stores duplicate intent/reason and grows projections. Audit R3 and concurrency probe. CAS prevents lost state, not duplicate decisions. **VERIFIED.** | Event IDs, coalescing and listing-version intent uniqueness; distinguish duplicate from changed inputs. |
| R6 / P2 decision quality | Legacy increases on no eligible offers; no competition census, no demand proof, no legacy deadband. `reprice`, R4. **VERIFIED behavior; revenue/oscillation impact UNTESTED.** | Separate unavailable/filtered/no-competition states; evaluate guarded recovery by historical replay. |
| R7 / P2 UX/provenance | “Active” status is not operational monitoring; history mixes own item price and competitor landed price; sampled ownership may include simulation and requires 80% coverage. UI/chart/ownership functions. **VERIFIED.** | Label source/basis/coverage, simulation vs confirmed status, freshness and real worker health. |
| R8 / P2 concurrency/authorization consistency | Workspace-wide PPC changes invalidate approvals; own ASIN/fee/input provenance not fully version-bound; offer read lacks developer flag check. Engine revision and live routes. **VERIFIED.** | Listing-level decision versions plus strict tenant authorization; harmonize read capability policy without weakening write gates. |
| R9 / P2 inventory/demand | Stock has no observation age; shipped-history completeness unknown; legacy velocity UTC/currency differs from core. `reprice`, `velocityAt`, product contracts. **VERIFIED; strategy benefit UNTESTED.** | Fresh inventory and coverage-aware demand inputs; hold invalid evidence and backtest calendar semantics. |

No authentication bypass or cross-tenant read was demonstrated in the inspected path. This is not a claim that the entire application has no vulnerabilities.

## 12. Recommended algorithm improvements

Recommendations only; none implemented during this audit. Value estimates below are **INFERRED**, with no promised sales/win uplift.

| Priority / improvement | Business value | Financial risk reduction | Complexity / dependencies | Supporting evidence |
|---|---|---|---|---|
| 1. Complete, versioned contribution model | High: decisions can be trusted | Very high | High; fee source/category/fulfillment/tax contract, cost ownership | R1/R7 loss probes; existing sound linear math offers a foundation. |
| 2. Identity/freshness-aware observations | High: correct listing and market inputs | Very high | Medium; immutable listing identity, timestamps, source/schema versions | R2/R5, current own-price and freshness gates already work. |
| 3. Featured Offer eligibility and richer signals | Potentially high | High: avoid blind price cuts when ineligible | High; approved Pricing roles, summary/FOEP/health notifications, fulfillment/delivery context | Missing eligibility and current heuristic winner following; official interfaces above. |
| 4. Recovery with hysteresis and evidence thresholds | Potentially high | High: bounded tests rather than repeated cuts | Medium; reliable competitor disappearance/demand coverage, confirmed-change history | Core shrinking tests/deadband exist; legacy no-eligible gap and noisy signals remain. |
| 5. Expected contribution objective | Potentially high, unproven | Medium/high with safety envelope | High; sufficient demand/price observations, causal/confounding controls, experiment approval | Current Maximize profit never estimates expected units or total contribution. |
| 6. Inventory-sensitive policy selection | Medium/high | Medium | Medium/high; fresh sellable stock, inbound/lead times, target service level | Existing deadline liquidation is a useful narrow implementation, not full inventory optimization. |
| 7. Replay/backtesting and strategy comparison | High: quantify decisions before live risk | High | Medium/high; ordered immutable snapshots, fee versions, representative scenarios | Unit fixtures cannot establish sales benefit or long-run oscillation. |
| 8. Structured explanations and audit dashboard | High operational confidence | High | Medium; input IDs, binding bounds, excluded competitor reasons, confirmed execution model | Existing free-text reasons/bound diagnostics are useful but incomplete provenance. |

Optional AI can summarize deterministic reasons or assist configuration later. It should not calculate authoritative monetary bounds or silently choose live prices; no AI dependency is needed for this roadmap.

## 13. Prioritized development roadmap

1. **Input integrity:** define identity-bound observation/cost/inventory contracts, component completeness and effective dates. Add mismatch/unknown/tier-boundary hold tests. Preserve all existing accounting regressions. Exit: independent cost-review fixtures prove applicable contribution floors and reject missing essentials.
2. **Scalable read-only monitoring:** operation-scoped shared throttles, token cache, approved notification ingestion, event dedupe/coalescing, indexed snapshots and bounded per-tenant work. Exit: representative 5,000-SKU history load within an agreed hardware/memory budget, bounded queue and explicit freshness coverage; no writes enabled.
3. **Decision replay:** versioned inputs, recovery hysteresis, eligibility-aware holds and opt-in inventory policies; compare current strategies against proposed behavior. Exit: deterministic replay and reviewed business results, including downside and unavailable signals. No fabricated causal uplift.
4. **Execution infrastructure behind disabled gates:** immutable intents, per-listing lease/version, approval expiry, pre-send rechecks, non-replayable uncertain write handling, process-restart recovery, Amazon acknowledgment/processing/observed-price separation, append-only audit. Exit: transport fault injection and concurrent-worker tests demonstrate one intended effect/reconciliation, without live writes.
5. **Separately authorized live qualification:** verify actual Amazon registration/roles, seller authorization and market-specific payloads. Start with approved controlled listings only after criteria below and new explicit authorization. Nothing in this audit authorizes this stage.

Do not begin by changing “Maximize profit” into an unvalidated model or routing the current Automatic button to PATCH. Proven inputs, reliable confirmation and operational budgets are prerequisites for useful pricing intelligence.

## 14. Proposed acceptance criteria for future live operation

These are proposed gates, not completed acceptance claims:

- Developer approval, seller authorization, target marketplace, granted roles and production redirect/config ownership verified independently; gates default off and cannot be enabled through client data.
- Every intent binds tenant, seller account, SKU, ASIN, marketplace, currency, fulfillment, own item/shipping basis and source versions. Wrong or stale identities and unknown eligibility fail closed.
- Required economic components explicitly complete and current. Price-band/fee discontinuities, tax treatment, discounts/customer shipping, return and advertising assumptions reviewed; prove minimum contribution/margin across rounding and fee-tier boundaries.
- Freshness budgets and shipped-order/inventory coverage are measured, not assumed. Missing signals hold with a clear reason. Competitor removal is not inferred solely from a lowest-offers subset.
- Durable states distinguish proposed, approved, send-intent, acknowledged, pending, confirmed, rejected and unknown outcome. After a timeout/restart, reconcile observed marketplace state before deciding whether another submission is safe. HTTP success never becomes confirmed price on its own.
- Per-listing serialization and idempotency survive duplicate/out-of-order notifications, multi-process workers and configuration updates. Approval versions/TTL are rechecked immediately before dispatch, along with protection, enrollment, stop and manual-price conflicts.
- Confirmed and unknown effects count toward movement/frequency/exposure limits. Emergency stop blocks undispatched work; in-flight effects are surfaced and reconciled. Rollback is a newly validated action, not a blind inverse replay.
- Operation/seller/marketplace rate budgets, bounded queues, fair tenant scheduling, Retry-After, outage/backoff and circuit-breaker behavior tested. Backpressure cannot exhaust request memory or silently exceed staleness limits.
- Representative 10/100/500/1,000/5,000 workloads include retained histories and realistic observations. Agree and measure latency percentiles, peak memory, query counts, projection amplification and API budgets; the current synthetic benchmark alone is insufficient.
- Two independently authenticated sellers cannot access or execute each other's data through browser APIs, direct database calls or queue payloads. Test viewer/disabled/unverified roles and leaked/forged IDs in an isolated environment; keep service credentials server-only.
- Audit dashboard distinguishes fixture, dry run, accepted and Amazon-confirmed prices, reports shipping basis and input versions, and alerts on unconfirmed effects, provider errors, stale cost data and missed monitoring coverage.
- All existing regressions remain green; focused fault/replay/financial tests pass. Any live canary requires new explicit authorization, narrowly bounded exposure, an observed outcome and documented stop/recovery procedure.

### Final assessment

SellerPiece today is a capable local configuration, safety-bound recommendation and simulation system with one read-only offer adapter. It determines prices using assigned deterministic rules, landed competitor comparisons, declared costs and intersected bounds, then records a proposal. It changes fixture prices only; live application is rejected and no Amazon-confirmed repricing lifecycle exists.

The strongest foundations are explicit enrollment, conservative configured-model arithmetic, protection/approval checks and tenant-scoped persistence. The largest gaps are complete current economics, identity-bound competitive signals, scalable event processing and reliable marketplace execution/confirmation. Closing those gaps, then measuring recovery and contribution strategies through replay and controlled evidence, is the credible path to a competitive Amazon repricer. Additional strategy complexity alone would not make the current system production-ready.
