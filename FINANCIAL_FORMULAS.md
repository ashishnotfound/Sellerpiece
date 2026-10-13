# Financial recognition and formulas

Amounts are safe integer minor units with an explicit currency. Component totals are validated; derived arithmetic uses BigInt before conversion back to a validated safe integer. No cross-currency addition or invented exchange rates.

- Sales: recognized sale credits, excluding collected tax.
- Net sales = sales − discounts − refunded principal.
- Gross profit = net sales − Amazon fees − COGS − shipping − non-recoverable tax expense + reimbursements.
- Net profit = gross profit − advertising − indirect expenses.
- Margin = net profit / net sales × 100.
- ROI = net profit / COGS × 100.
- TACOS = ad spend / net sales × 100.
- ACOS = ad spend / attributed ad sales × 100.
- ROAS = attributed ad sales / ad spend.
- Estimated payout indicator = net sales − recorded Amazon fees − recorded shipping − recorded non-recoverable tax expense + reimbursements. This is a cash-availability approximation, not a settlement balance: reserves, deductions, tax collection and unreconciled components may alter payout.

Zero denominators produce an unavailable ratio, not infinity. Costs have positive expense magnitudes; explicit credits have negative cost values. A refund does not automatically restore COGS. Only recorded sellable-return credits reverse cost. Salvage/reimbursement claims need source evidence. COD collections and settlement transfers are not new sales.

Event identity includes tenant, marketplace, source and source event id. Exact replays count once; conflicting records fail. Actual components replace estimates across the entire available ledger BEFORE period filtering, preventing estimates and later actuals from appearing as revenue in two periods. Multiple genuine actual fee events remain additive. Actual imported events are recognized on their posted date; order estimates use the order date, so periods can change when actuals arrive.

Date-effective COGS applies the latest configured period on or before an order date. Credits retain the cost of the original order. FIFO/weighted average are not implemented. Unknown imported costs are flagged rather than represented as verified zero costs.

Monthly expenses post on their configured day, capped at month end. One-time amortization allocates floor(amount/days) to each day and one extra minor unit to the first remainder days, preserving the total. Product-specific costs are included in product profit; account-level expenses remain unallocated and are included only in account totals. Monthly amortization is not currently supported.

Stock velocity = shipped/refunded units in the trailing 30-day window / 30. Days of stock = floor(available/velocity). Recommended reorder = max(0, ceil(velocity × (lead days + safety days) − available − inbound)). This is a simplified independent forecast, not Sellerboard's weighted/in-stock-days method.

Amazon financial normalization uses leaf breakdowns, never parent + child totals together. Unknown charge/tax semantics and differences between leaf sums and transaction totals are retained for review. Imported known-component summaries remain **unreconciled**, not tax-ready actual profit. India GST, TCS/TDS, COD settlements, Easy Ship fee schedules, pending/deferred refunds and Amazon fee variations still require real source-backed reconciliation tests.
