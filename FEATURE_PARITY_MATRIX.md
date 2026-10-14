# Feature parity matrix

Status as of 13 October 2026. **The full replica acceptance criteria are not met.** “Local” means functioning with explicitly labeled fixtures. “Adapter” means server implementation exists but live authorization/import validation has not occurred. No private screen is claimed verified.

| Capability | Reference evidence | Implementation status | Remaining work |
|---|---|---|---|
| Shell / navigation | Public dashboard crops and help categories | Local; independent sidebar | Verify exact expanded sidebar and private account shell |
| Five period tiles / detail disclosure | Profit dashboard screenshot/article | Local | Per-tile custom periods, forecast tile and exact visual parity |
| Custom periods / product search / marketplaces | Profit dashboard article | Local | Marketplace multiselect; FX conversion intentionally absent |
| Profit chart / KPI / comparison / accessible data table | Chart screenshot/article | Local; daily/weekly/monthly/yearly grouping tested | Metric multiselect, calendar comparison semantics and exact tooltip verification |
| P&L / period comparison | P&L screenshot/article | Local; 3 calendar months + selected/previous | Flexible period columns and nested fee expansion |
| Geographic map | Profit dashboard article | Partial: country totals table | Actual geographic map and US state data |
| Product trends | Profit dashboard article | Local: numeric comparison | Sparkline and periodicity parity |
| Sales, discounts, costs, refunds, profit, margin, ROI | Public profit documentation | Local integer ledger, tested | Settlement reconciliation and full tax/fee mapping |
| Event deduplication / actual replaces estimate | Amazon integration requirements | Local/domain + database tests | Live duplicate/correction replay validation |
| Products, SKU/ASIN, tags, groups, drilldown | Products article | Local | Bulk imports, visibility, variations, per-unit fee estimates |
| Date-effective COGS | Products article | Local; atomic live period persistence + audit adapter tested | Validate on actual Supabase and imported orders |
| FIFO / weighted average / cost batches | Products article | Not implemented | Batch receipt/consumption, return recovery, method configuration |
| Orders / search / status / details / pagination | Orders help and task | Local; Orders 2026 API adapter | Multi-item order aggregation, true refund-state attribution |
| COD / Easy Ship | Task + current Orders model | Local examples / basic imported classification | India payment execution and settlement reconciliation |
| Shipping profiles / tiered pick-and-pack | Shipping/settings articles | Not implemented | Profiles, zones, package/unit allocation and order imports |
| One-time / recurring expenses | Indirect expenses article | Local / live CRUD adapter | Editing and bulk import |
| Expense amortization / product assignment | Indirect expenses article | Local; integer daily allocation tested | Recurring amortization beyond one-time allocation |
| VAT/GST non-recoverable expenses | Task and settings article | Manual ledger kind supported | Jurisdiction/effective-date rules, recoverability and India settlement tests |
| Inventory stock / velocity / days / reorder | Inventory planner article | Local 30-day method; live FBA adapter | Weighted velocity, out-of-stock exclusion, prep/AWD and channel splits |
| Purchase orders | Purchase order article | Local Draft → Ordered → Received; atomic receipt SQL | Supplier links, partial deliveries, shipment/closed statuses, labels |
| FBA shipments / suppliers / reseller workflow | Knowledge base categories | Not implemented | Complete workflows and official FBA inbound integration |
| Campaign metrics / ACOS / TACOS / ROAS | PPC documentation | Local; Sponsored Products daily report adapter | All campaign types, keyword/ad-group/search-term hierarchy |
| Product-level ad attribution | PPC documentation | Fixture attribution; live spend unallocated | SKU-level ad reports and profit allocation |
| PPC recommendation / bid automation / logs | Knowledge base articles | Simulation: profit-aware rules, preview, bid/budget limits, approval and audit history | Authorized provider mutations, continuous scheduling and live outcome reconciliation |
| Repricer / protected listings | Official September Repricer articles; REPRICER_REFERENCE_AUDIT.md; REPRICER_PROFILE_EXPERIENCE.md | Three core strategies; simple/advanced profile editor, formula limits, CRUD/pause, assigned/enrolled counts, explicit paused SKU enrollment, searchable selector, compact Products table, atomic per-SKU pricing editor and financial preview, protected limits, approvals/history/stops tested locally | Exact private screens/algorithm, live price execution/reconciliation, continuous scheduling, official fees, imported reference/BSR signals and source product photographs |
| PPC management / targeting | Current user requirements | Paused SP simulation campaigns/ad groups/keyword/product/negative targets; bid/budget/state proposals, bulk controls and grouped charts | Authorized Ads management/import; group editing, product-ad creation, placement data, SB/SD and full targeting expressions |
| PPC optimization / safety | Current user requirements | Profit-aware ACOS, bounded bid/budget recommendations, evidence thresholds, suggestions, modes, approvals, cap checks and rollback requests | Durable scheduled operation, real-time spend containment, provider rollback and live validation |
| Return tracking | Dashboard/returns docs | Local refund order list and ledger credits | Actual return reasons, status, unsellable salvage valuation |
| Reimbursement detection / gap / support reports | Reimbursements articles | Reimbursement ledger kind only | Case detection, FBA fee changes, claim windows and workflows |
| Alerts | Alerts articles | Local inventory forecast/dismissal | Listing/Buy Box/fee signals, recurring resolution and delivery |
| Custom reports / exports | Reports article + task | Local ten report types; saved filters/columns; CSV/XLSX/PDF | Scheduled/background jobs, email delivery, PDF multilingual/accessibility support |
| Cashflow | Cashflow article | Local independent cash ledger, daily/monthly chart, balance, manual settlements/receipts and 90-day scheduled forecast | Payout-period timeline, imports and historical-pattern forecast |
| Settlements / received cash | Task + cashflow article | Manual expected-versus-observed reconciliation; atomic/idempotent receipt SQL, discrepancy history | Automatic Amazon report import, bank verification, transaction-level reconciliation |
| Search terms / LTV | Knowledge base articles | Not implemented | Required source data, analyses and workflows |
| Review requests / autoresponder | Autoresponder articles | Not implemented | Eligible-order triggers, templates and authorized messaging |
| Settings | Settings article | Local business/time zone/stock threshold; connection status UI | Tax/pick-pack/retention/account/user management parity |
| Seller auth / tenant isolation | Task + Supabase docs | RLS tested for 20 sellers; encrypted server cookie session code | Real Supabase auth/refresh/signout E2E and multi-tenant chooser |
| Official Amazon OAuth / encrypted tokens | Official authorization docs | Adapter; state replay/expiry/encryption tested | Registered application and authorized seller validation |
| Orders / finances / listings / inventory import | Official current API models | Adapter with pagination, rate headers, retries and job history | Live schema behavior, full catalog, fixtures for every request and failed-import recovery |
| Historical / incremental imports | Task | Date-range adapters use updated-after Orders and posted-after Finances | Persistent checkpoint scheduler, overlap policy and durable resumable worker |
| Freshness / reconciliation | Amazon docs and task | Actual job completion timestamps, unknown-component/missing-cost flags | Full financial reconciliation; never describe known components as complete actual profit |
| Production operations | Task | Build, CI file, Dockerfile, headers, logging, rate limits, migrations | Real deployment, backups/restore drill, monitoring, distributed limits/workers and load tests |
| Visual regression | Task | Local Windows dashboard tile/chart baselines and screenshot diff tool | Full reference screen coverage; remaining visual mismatches |

Largest external prerequisites: Docker/local Supabase runtime is not installed here, Amazon developer application and seller/Ads authorizations are absent, and demo access is gated. These do not imply that unimplemented modules are complete or only credential-blocked.
