# Known limitations

The application is an expanding local beta. Full Sellerboard functional, behavioral, visual and production acceptance is **not achieved**.

## External validation

- User selected local Supabase setup. Docker/psql are absent; SQL is tested in embedded PostgreSQL, but Supabase Auth/PostgREST/refresh/advisors and real deployment are unverified.
- Authorized Amazon seller and Ads credentials are unavailable. API adapters have local tests but no live consent/import reconciliation. No automatic settlement report import or bank connection exists.
- Demo access is authentication-gated. Published images and help descriptions do not establish exact private screen or interaction parity.

## Missing functionality

FIFO/weighted inventory cost batches, variations/bulk catalog management, shipping profiles, LTV/search-term analytics, geographic maps, suppliers/FBA shipments/reseller workflow, reimbursement cases/claim windows, advanced PPC hierarchy/bid automation, configured alert history/delivery, review requests/autoresponder, tax recoverability rules, role-management UI, scheduled report generation/delivery and durable incremental import workers remain open. Review requests and reimbursement claims are not sent.

## Financial and operational limits

- Unknown financial components and missing costs make live profit incomplete; estimates are not final accounting results. India GST/TCS/TDS/COD/Easy Ship settlement accuracy is not validated.
- Manual settlements compare entered net payout with confirmed received amount. This is payout-to-cash reconciliation, not transaction-by-transaction settlement reconciliation. Receipt corrections use separate cash adjustments.
- Cash entries are separate from accrual expenses and profit. Opening cash comes from preceding entered cash movements; balances do not automatically match a bank account.
- Cash forecast only uses entered pending settlements due within 90 days. It cannot predict unrecorded expenses or payouts; historical-pattern and payout-period forecasts are missing.
- Inventory reports show current entered stock, not historical balances. Velocity uses a simple trailing 30-day method.
- Exports run in the browser against the loaded workspace. Excel libraries load on demand and have a substantial download size. PDF supports Latin text and at most 10,000 rows; multilingual and larger reports use Excel/CSV. PDF is not tagged for accessibility.
- Saved reports retain fixed dates/filters, not a snapshot or an automatic schedule. Existing dataset row limits and in-process sync recovery remain production scaling gaps.
- INR/USD remain isolated; no foreign-exchange conversion is implemented. No formal tax/accounting certification is claimed.

See VISUAL_PARITY_REPORT.md, BEHAVIORAL_PARITY_REPORT.md and TEST_RESULTS.md for evidence rather than inferred completion.
