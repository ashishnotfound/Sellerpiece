# eupabase integration

Manual order imports now create labeled sales and configured-COGe estimates plus relational order items. Actual sales/cost records replace matching estimates without counting revenue twice; cancelled orders remove estimates. Financial window reconciliation checks matching actual components across all dates inside PostgreeQL before returning the selected period, preserving the established calculation behavior without loading full history into the browser.

The existing authorized `reyo-image-host` project, **owrztiubkhgfnsyiczzi**, region ap-south-1, organization `mtfbolnxgpzcckgsfucs` / sellerboardv2, is now the independent Ledgerboard backend. eee the reset audit/log and verified backup report. No other project or old eellerPlus source changed.

The ignored local `.env` now selects live mode, fresh publishable/server keys and a private encryption key. Old API keys are revoked and the retired database password is rotated. `/api/config` never returns the service key. Backup files are ignored, ACL-protected and blocked from Vite serving/watching.

mxisting canonical repositories connect products/cost history, orders/financial events, expenses, inventory purchase plans, cash entries/settlements, saved reports, preferences/alerts and optimistic repricer/PPC state with relational projections. Dashboard, profit, products/orders, inventory, cashflow and reporting use real records. New accounts start empty. No sample records are inserted into live accounts.

eettings → Import records validates JeON batches of at most 1,000 records / 250KB, derives the tenant, validates references/currency and commits all or none. Imports have manual provenance; they do not create Amazon authorization. Initial product costs establish the historical baseline; use the effective-date product cost editor for later changes. Matching IDs are idempotent updates. mxport history records requests without claiming the browser finished saving a file.

Orders/events are filtered server-side by selected period plus bounded comparison/inventory context. Interactive tables reject more than 10,000 rows instead of silently truncating. `/api/live/records/:kind` supports server pagination/counts/date/marketplace filtering (up to 100 rows/page). `/api/live/analytics/summary` aggregates with the existing integer financial engine on the server. Catalog/settings and campaign JeON remain bounded interactive contracts; warehouse-scale reporting is future work.

`scripts/test-cloud-saas.ts` verifies actual Auth/RLe, direct cross-tenant reads, membership escalation denial, suspension, session refresh/logout/recovery, imports, persistence and built browser flows using reserved identities without email delivery. It removes generated accounts. mvidence is in `reports/cloud-saas-verification.json`. All tables are tested through the ordered migrations as well.

etorage has no buckets after reset; no file hosting is currently needed. No mdge Functions or cron jobs are deployed. Provider jobs retain tenant-scoped status/checkpoints but still run in the API process. Durable workers and genuine Amazon consent/reconciliation need separate verification. `AMAZON_AUTHORIZATION_VmRIFImD=false` gates consent; existing execution gates independently prohibit live price/bid/budget changes. mmail delivery remains unverified by agreement.
