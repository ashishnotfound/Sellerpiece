# SellerPiece frontend read API

The prototype can boot with one workspace identity request, then load each visible panel independently. The new routes do not call the whole-workspace loader. Existing UI, numbered records, authentication, and write contracts remain compatible.

## Common contract

Base path is `/api/live/frontend/v1`. All routes here use GET and require the existing confirmed, approved SellerPiece session and a membership in the selected workspace. Send same-origin cookies, optionally `X-Tenant-ID` for a particular membership and `X-Expected-Actor` to reject a changed sign-in. The server resolves the tenant and applies RLS. The tenant cannot be selected in query parameters. Supabase credentials and provider checkpoints remain server-side.

Success is `{ data: T, meta: { asOf: string, source: "live", nextCursor?: string | null } }`. The API emits `Cache-Control: no-store`. `asOf` is response time in ISO 8601, independent of upstream freshness. Loading belongs to the client, so keep independent loading, empty and error states for each panel. Successful empty lists return `[]`. After workspace, actor or filter changes, discard outstanding responses and cursors from the prior scope.

Errors use `{ error: { code: string, message: string } }`. Supported outcomes include `400 INVALID_REQUEST`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 WORKSPACE_CHANGED`, `413 RANGE_TOO_LARGE`, `429 RATE_LIMITED` and `500 INTERNAL_ERROR` or `503 UNAVAILABLE`. On rate limit, honor `Retry-After` when present. Read retries are safe with the same scope and cursor. They can see newly committed data.

### Startup and operations

| GET | Parameters | Response data |
| --- | --- | --- |
| `/bootstrap` | None | `{tenantId, role, mode:"live"}`. Role derives from the selected membership and is `owner`, `admin` or `viewer`. No catalog, finance, order or job loading. |
| `/status` | None | `{jobs, asOfLastSuccess}`. Up to 20 recent jobs, newest created first with an ID tie-break. A job contains `id, provider, status, createdAt, startedAt, finishedAt, execution, recovery`. Timestamps can be null where a transition has yet to occur. `execution` is `legacy` or `resumable`. `recovery` is `checkpointed`, `operator_review_if_interrupted` or null. `asOfLastSuccess` is the latest successful Selling Partner job finish independently of the 20-row window. It does not prove completeness or freshness for any individual dataset. |
| `/recommendations` | None | `{enabled, jobs}`. When enabled, returns up to 20 authorized R3/R33 recommendation job summaries, each with `id, state, total, processed, recommended, held, createdAt, updatedAt`. When disabled the result is `{enabled:false,jobs:[]}`. Existing gated `GET /api/live/automation/v3/jobs/:id/results?checkpoint=0` retrieves the actual batch receipt for a visible job. It retains its existing response contract. |

### Inventory, ledger and order pages

Use `GET /records/:kind` with `limit` between 1 and 100 (default 50), optional `currency=INR|USD` and `marketplace=IN|US`, and optional inclusive ISO calendar dates `start` and `end` where supported. Omit `cursor` or send an empty one on the first page. Forward `meta.nextCursor` unmodified, and stop at null. There is no exact count. Cursors are scoped to collection, tenant and filters. They follow the database key order and do not represent a fixed snapshot across concurrent writes.

`GET /inventory/health?currency=INR&marketplace=IN` returns counts across the entire authorized filter scope as `{total, healthy, low, out, unknown, lowThreshold, risks}`. The threshold is five recorded units. Zero, one to five, and above five count separately. Missing stock flags and invalid negative quantities count as unknown. The `risks` array contains up to four known out-of-stock or low-stock records, ordered by quantity with an ID tie-break. These values describe the stored catalog stock field. Separate Amazon fulfillment-channel quantities and freshness are available on the underlying inventory records. The read returns `413` past 10,000 matching records with no partial totals.

| Kind | Date basis | Projected row |
| --- | --- | --- |
| `products` | None | Catalog ID, SKU, ASIN, name, currency, marketplace, price. |
| `inventory` | None | Catalog fields, stored stock and inbound, optional Amazon missing flags, observations and timestamps. A missing channel observation means unavailable, even if a stored stock value is zero. |
| `orders` | Order date | Order ID, product ID, date, dimensions, units, sales, status, and optional fulfillment, payment class and Amazon order ID. No raw order payload or buyer fields. |
| `ledger`, `fees`, `refunds`, `reimbursements` | Event date | ID, date, dimensions, kind, signed amount, actual/estimated status, source and optional product/order links. These are recorded ledger views. Use `/finance` for reconciled totals so actuals and estimates are not counted twice. |
| `expenses` | Original expense date | ID, name, amount, dimensions, date, recurrence, category, optional end date and product link. |
| `settlements` | Expected payout date | ID, reference, dimensions, covered period, expected payout date and amount, status, optional received date and amount. |

### Financial dashboard and product profitability

| GET | Parameters | Response data |
| --- | --- | --- |
| `/finance` | Inclusive `start`, `end`, required `currency`, optional `marketplace`. Up to 366 calendar days. | `{start,end,currency,marketplace,orderCount,units,sourceCoverage,totals,daily,expenseBreakdown}`. Daily rows contain `date`, `units` and the same financial metrics as totals. Missing dates within the requested range are represented by a no-activity row. Expense breakdown is `[{category,amount}]` after recurrence allocation. |
| `/finance/product-leaders` | Same date and scope filters as `/finance`. | `{activeProducts,leaders}`. The shared financial engine ranks all scoped products with activity by signed net sales, breaking ties by product ID. Returns up to five leaders with catalog identity, net sales, unit count, nullable net profit and completeness. The 10,000-row limit per finance input relation applies to the entire requested scope. |
| `/finance/products` | Same date and currency filters, plus `cursor` and `limit`. | A page of `{product,orderCount,units,...metrics}` in product ID order. The server selects the catalog page before loading orders, events, costs and expenses for its product IDs. Unallocated expenses and fees appear in overall totals but are excluded from product totals. |

Money is integer minor units in the requested currency. The metrics are `sales, netSales, discounts, refunds, amazonFees, reimbursement, expenses, advertising, shipping, taxes, cogs, payout, netProfit, completeness, missingCostLines`. Under FIN-01, an unreviewed zero is unknown. `netProfit` is null for `missing_cost` and `no_activity`. `estimated` means at least one effective estimate remains. `complete` means the available rows have the required cost inputs and no remaining estimates. It does not establish that Amazon imported every source record. `sourceCoverage:"not_verified"` explicitly preserves that distinction.

The finance routes retain the 10,000-row safety bound per input relation **after** SQL filtering. On 413, present a narrower date range or market, or load a bounded detail page. The bootstrap and records routes work independently of that bound. Avoid reconstructing aggregate totals by adding independently rounded display numbers or by summing raw ledger pages. Full unsolicited background retries for legacy imports are unsupported.

## Synthetic examples

`GET /api/live/frontend/v1/bootstrap`

```json
{"data":{"tenantId":"11111111-1111-4111-8111-111111111111","role":"viewer","mode":"live"},"meta":{"asOf":"2026-12-07T10:00:00.000Z","source":"live"}}
```

`GET /api/live/frontend/v1/records/orders?currency=INR&marketplace=IN&limit=50`

```json
{"data":[{"id":"synthetic-order-01","productId":"synthetic-product-01","date":"2026-12-06","marketplace":"IN","currency":"INR","units":2,"sales":299800,"status":"Shipped"}],"meta":{"asOf":"2026-12-07T10:00:00.000Z","source":"live","nextCursor":null}}
```

`GET /api/live/frontend/v1/finance?start=2026-12-06&end=2026-12-06&currency=INR`, synthetic totals excerpt

```json
{"sales":299800,"netSales":299800,"discounts":0,"refunds":0,"amazonFees":23000,"reimbursement":0,"expenses":0,"advertising":0,"shipping":0,"taxes":0,"cogs":0,"payout":276800,"netProfit":null,"completeness":"missing_cost","missingCostLines":1}
```

The runtime record schemas and API envelope types are in [frontend-contract.ts](../src/domain/frontend-contract.ts). [Release gates](RELEASE_READINESS.md)

## SellerPiece UI consumption

The authenticated `/app` shell waits for the existing account, approval and onboarding checks, then confirms its selected workspace through `/bootstrap`. Scoped reads send `X-Tenant-ID` and `X-Expected-Actor` with the same-origin session. Switching workspaces remounts the application. Changes to the signed-in session stop reads and remove previously rendered workspace data.

| View                                                               | Request and presentation                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview, Revenue                                                  | `/finance` for the inclusive date range and optionally the immediately preceding equal-length period. Weekly and Monthly use rolling seven- and thirty-day periods. Yearly uses the calendar year to date, with one bar per month. Other ranges use up to twelve buckets. |
| Overview, Calendar                                                 | `/finance` with both dates set to the selected day. The card shows net sales, units, and net profit when available. Changing the month selects its first day.                                                                                                             |
| Overview, Spending                                                 | `/finance` for a dedicated period with the shared market and currency filters. The ring displays positive charges across fees, manufacturing costs, advertising, shipping and operating expenses. Net spend includes credits.                                             |
| Overview, Business insights                                        | `/status` for successful SP synchronization and recent job state. `/recommendations` for real job summaries. Existing Alerts and Repricer links open verified workflows.                                                                                                  |
| Overview, Settlements                                              | `/records/settlements?limit=3` with the selected dimensions. The summary covers only the displayed rows. The settlement index orders by ID, so the preview conveys no latest-first claim.                                                                                 |
| Profit & loss                                                      | `/finance` for selected dates, marketplace and currency. The view shows signed financial metrics, completeness and the operating-expense category breakdown.                                                                                                              |
| Product profitability                                              | `/finance/products` with dates, dimensions and the opaque page cursor.                                                                                                                                                                                                    |
| Sales history, Catalog, Stock                                      | `/records/orders`, `/records/products`, and `/records/inventory` respectively. Stock keeps source-specific observations and observation timestamps distinct.                                                                                                              |
| Amazon fees, Refunds, Reimbursements, Expense history, Settlements | `/records/fees`, `/records/refunds`, `/records/reimbursements`, `/records/expenses` and `/records/settlements`. These views accept date and dimension filters.                                                                                                            |

Dashboard cards render independently after bootstrap. Exact in-flight duplicates for the same workspace and actor are shared. Each subscriber ignores obsolete results, and the request is aborted when its last subscriber leaves. Completed responses are retained only in the component displaying them. Collection pages request 50 rows, forward the cursor untouched and discard page cursors when filters change. The frontend exposes the finance aggregation limit and keeps prior-scope results out of the new view during loading.

Original editing, reporting/export and approval workflows continue through the existing contracts. They are loaded only when a user follows a corresponding tool link. Historical `/#<tool>` links and the explicit public fixture demonstration continue on the existing compatibility surface. No fixture data is substituted for failed or empty reads in `/app`.

## Secondary-page refinement

Financial activity groups Refunds and Reimbursements under Returns & refunds. Each view uses its own scoped ledger collection and filters. The existing Returns workspace remains available from the contextual action for reconciliation.

Collection search and header sorting apply to the downloaded cursor page. The API supplies the full collection filters and canonical cursor ordering. Sorting or searching the visible rows leaves the server cursor unchanged.

## Secondary reconstruction APIs

- `GET /records/orders?q=…` searches Amazon order identifiers across the filtered collection. `GET /records/products?q=…` searches product name, SKU and ASIN. The optional search value allows letters, numbers, spaces and hyphens, up to 80 characters. Cursors are bound to the search value, tenant and other filters. Column-header sorting is still page-local.
- `GET /settlements/summary?start=…&end=…&currency=…&marketplace=…` aggregates matching settlements in bounded server-side cursor batches, using expected date for filters and chart grouping. It reports known receipt amounts, expected and outstanding payouts, pending and received counts, discrepancy count, and missing receipt count. Dates with unverified receipts have a null received chart value. A window over 10,000 rows returns the existing range error.
- Bulk Operations uses the existing authorized Bulk Jobs APIs after lightweight workspace bootstrap. The temporary preview uses an isolated synthetic adapter. Existing Orders export and Cashflow reconciliation remain available through the original workflows.

## Order collection date sorting

`GET /records/orders?sort=date-desc` returns newest order dates first. Use `sort=date-asc` for oldest first. Both sort directions use ascending marketplace and ID to break ties. Requests without `sort` retain the earlier ordering. Cursors are tied to the direction and existing tenant, search and filter scope. Changing sort resets cursor navigation. Other collections reject this parameter. Column-header sorting still applies to the visible page. Sales History can export visible order records as CSV and labels amounts in currency minor units.

## Command Center refinement

- `/finance?summary=1` uses the same authorized scope, reconciliation, date window and per-relation bounds as `/finance`. It returns the same totals, order counts and units. The daily and expense breakdown arrays are empty for summary reads.
- `/finance/product-leaders` retains `leaders` in net-sales order. `rankings` lists up to five product IDs per metric. Resolve them against `leaders` and `rankedProducts`, with the latter taking precedence when it supplies comparison detail. Margin uses reconciled net profit divided by positive net sales. Rankings omit unavailable values. The optional `growth=1` loads the immediately preceding equal-length period and excludes products without positive baseline net sales. `attention` lists the lowest known net-profit results below zero, up to five. Estimated figures carry their completeness classification.
- `/inventory/health` includes up to four compact product samples per recorded stock category in `samples`. The existing `risks` array, threshold and aggregate behavior retain their contracts.
- `/settlements/summary?counts=1` retains all recorded amounts, counts and discrepancy semantics and returns empty `timeline` and `upcoming` arrays. The same authorization, date and row bounds apply.
