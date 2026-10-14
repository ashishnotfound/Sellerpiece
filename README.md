# Ledgerboard

An independent Amazon seller analytics application modeled on Sellerboard's public dashboard and documented workflows. **Usable local implementation; full feature parity and production acceptance remain incomplete.** No SellerPlus code, Sellerboard branding or proprietary assets are used.

## Run locally

Requirements: Node.js 26 (the version tested here) and npm.

```powershell
npm ci
npm run server
```

In a second terminal:

```powershell
npm run dev
```

Open http://127.0.0.1:5173. The current working session already has both processes running.

Fixture mode works without Supabase or Amazon credentials. It contains independent example products/orders in INR and USD, spanning July–October 2026. It persists edits in `data/fixture-workspace.json`; this is explicitly a fixture file, not a production database. Filter dates, marketplaces, currencies and products; switch dashboard views; inspect orders; edit period costs; add recurring/product-specific/amortized expenses; plan/receive purchase orders; inspect campaigns and download CSV reports. Fixture endpoints are disabled in live mode and limited to loopback connections.

## Local Supabase setup

Per the user's choice, no connected cloud project was modified. Docker and psql were not installed on this host, so the full Supabase stack has not been started. The migration itself is executed by the PostgreSQL test harness.

1. Install and start Docker Desktop.
2. Start the local stack with `npx supabase start` and inspect its local status. Use a pinned CLI version for repeatable deployment; this project's initial config/migration were generated with the available current CLI.
3. On a fresh local database, apply the checked-in migration. `npx supabase db reset --local` rebuilds the **local** database and destroys its existing data; use only for disposable development data. Do not run with `--linked` or against a production database.
4. Copy `.env.example` to `.env` and fill the local URL, publishable key and server-only service-role key shown by the CLI.
5. Generate a 32-byte encryption key using `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and place it in `TOKEN_ENCRYPTION_KEY`.
6. Create a test user in local Supabase Studio's Authentication panel. In the local SQL editor, insert a tenant and owner membership for that user's UUID:

```sql
begin;
insert into public.tenants(id,name)
values ('11111111-1111-4111-8111-111111111111','My seller workspace');
insert into public.memberships(tenant_id,user_id,role)
values ('11111111-1111-4111-8111-111111111111','REPLACE_WITH_AUTH_USER_UUID','owner');
insert into public.preferences(tenant_id,data)
values ('11111111-1111-4111-8111-111111111111',
        '{"businessName":"My seller workspace","timezone":"Asia/Calcutta","lowStockDays":30}');
commit;
```

7. Set `APP_MODE=live`, restart the API and sign in through the app. This mode contains no fixtures. Owners/admins can edit; viewers have read access. One workspace per user is the current UI assumption; multiple memberships require `X-Tenant-ID` in API clients until a tenant chooser is implemented.

Live sessions use encrypted HttpOnly cookies (SameSite=Lax, Secure when `APP_URL` is HTTPS). Session verification and refresh occur server-side. Amazon refresh tokens live only in the private schema, encrypted separately; the service-role key never reaches the browser.

## Amazon setup and validation

Register and approve the Selling Partner and Advertising applications with the official platforms. Add the exact callback URL, `AMAZON_REDIRECT_URI`, to each registered application. Configure the application IDs, LWA client ID/secret and separate Ads client ID/secret server-side. Development callback permissions depend on Amazon's registered application configuration; never bypass HTTPS or verification requirements.

In Settings → Connections, authorize the desired marketplace/provider, then synchronize a selected historical range. Advertising requires an authorized numeric profile ID. View job status and last completion time with Refresh status. Large Orders imports respect conservative rate delays and can take many minutes. Jobs currently run in the API process; persistent worker leasing, automatic scheduling and interrupted-job recovery are still required for production.

The adapter uses Orders `2026-01-01`, Finances `2024-06-19`, Listings `2021-08-01`, FBA Inventory `v1`, LWA and separate Ads profile/report endpoints. It stores raw imports, deduplicates natural keys and refuses conflicting actual events. Ads attributed sales never become extra ledger revenue. Unknown charges, missing costs and totals that do not reconcile are flagged; imported summaries must not be treated as complete profit or tax-ready accounts.

No seller credentials or authorization were available during implementation, so **no live order, finance, inventory, listing or advertising synchronization has been verified**. India GST/TCS/TDS, actual COD/Easy Ship settlement behavior and comprehensive fee mapping remain open.

Official implementation references: [SP-API authorization](https://developer-docs.amazon.com/sp-api/docs/authorizing-selling-partner-api-applications), [current Orders API](https://developer-docs.amazon.com/sp-api/docs/orders-api), [connection headers](https://developer-docs.amazon.com/sp-api/docs/connecting-to-the-selling-partner-api), [Finances transactions](https://developer-docs.amazon.com/sp-api/reference/listtransactions), [Ads authorization](https://advertising.amazon.com/API/docs/en-us/guides/account-management/authorization/authorization-grants), [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Verification

```powershell
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Unit/API/database tests use isolated fixtures and embedded PostgreSQL. Browser tests launch dedicated ports 5174/3002 and `.testdata/e2e-workspace.json`, leaving the app's fixture file alone. Local screenshot baselines are Windows/Chromium; the CI file uses Windows. The workflow file is supplied, but it has not run on GitHub.

Visual reference comparison:

```powershell
npm run visual:capture
npm run visual:compare -- artifacts/reference-comparison/reference-tiles.png artifacts/reference-comparison/local-tiles.png artifacts/reference-comparison/diff
```

Download the three public analysis-only images listed in `DESIGN_SYSTEM.md` to `docs/reference` first if the workspace has no local copies. Baselines in `tests/e2e` are the local app's regression checks, not proof of Sellerboard visual parity. See `TEST_RESULTS.md` for actual runs and limits.

## Deployment and recovery

`npm run build` creates static assets. `npm start` serves them with the API on port 3001. A Dockerfile is provided but was not built here because Docker is absent. Use TLS and `APP_URL=https://…` in production, configure live mode, server secrets and a dedicated Supabase project. `HOST=0.0.0.0` is for a controlled deployment; leave the local fixture mode bound to loopback.

Keep development, staging and production databases, keys and environment files separate. Configure backups/PITR on the chosen database, retain encrypted-key backups independently, and perform a restore drill in staging before accepting production traffic. Structured API and sync errors are logged without token values. Monitor failed jobs, oldest successful sync time, unresolved financial components and missing costs.

Recovery: stop affected imports, preserve raw imports and job records, restore a verified backup to an isolated environment, replay source events using their natural keys, check unmatched amounts, and only then promote recovered data. Do not alter actual events to force totals to match. Encryption-key rotation requires decrypting and re-encrypting credentials with both keys securely available; losing the key requires fresh seller authorization.

Full outstanding scope is recorded in `FEATURE_PARITY_MATRIX.md` and `tasks/todo.md`. In particular FIFO/batches, shipping profiles, full PPC automation, autoresponder, cashflow/LTV/search terms, supplier/shipment workflows, reimbursement cases, full tax/settlement reconciliation and exact private-screen reconstruction remain unimplemented.
## Cashflow and reporting

Open **Cashflow** to enter receipts/payments, edit or remove manual entries, inspect balances, add expected settlements and record the amount actually received. Received settlement records are final; use an Adjustment cash entry for corrections. These cash operations do not alter profit. The forecast only includes pending entered settlements in the next 90 days.

Open **Reports** for twelve report types, including repricing and PPC audits, CSV/Excel/PDF format selection, and saved report definitions. Loading a saved report restores its fixed dates, filters and product columns; downloads use current records. Excel/PDF include context. PDF currently supports Latin text and up to 10,000 rows. Scheduling/delivery remains unimplemented.

Apply all checked-in migrations for live mode. Local fixture files created before these features remain compatible through optional fields; no synthetic bank payouts are inferred from sales.

## Repricer and PPC simulations

Open **Repricer → Profiles → Create profile** to choose a strategy, fixed/formula limits and minimum unit profit. Advanced Settings preserves the additional controls. Assigning selected products saves them paused and does not enroll new listings. Use **Add Products to Repricer** to search and explicitly enroll specific SKUs; they start paused. In **Products**, use **Edit pricing** to set per-SKU min/max overrides and review the effective safe range, estimated profits and guarded suggestion. Resume a listing explicitly, configure the global engine under Settings/Safety controls, select exact products and run a preview. Bulk enable/disable and unassignment remain available. Manual approval changes only fixture listing metadata. Protection, emergency stop, configured limits and freshness checks remain mandatory. Actual Amazon prices stay unavailable until synchronized; simulated observations are separately labeled. See [REPRICER_PROFILE_EXPERIENCE.md](REPRICER_PROFILE_EXPERIENCE.md) for the workflow, screenshots and limitations.

**PPC Manager** creates paused simulation campaigns, ad groups and targets. **PPC Automation** configures profit-aware bid/budget rules, thresholds, approvals and stop limits. Existing advertising performance drives the chart and metrics; changing simulated bids never fabricates results or books new spend. Repricing/PPC audit reports are available in Reports. See AUTOMATION_SAFETY.md for mode behavior and live-execution prerequisites.
