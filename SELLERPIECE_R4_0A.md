# R4.0A owner access and read-only Amazon integration

**Inventory acceptance correction:** [FBM/Easy Ship and FBA source separation](SELLERPIECE_R4_0A_INVENTORY.md) supersedes the original shared-stock import behavior below. FBA is not complete inventory coverage. Latest correction delivery/qualification is in `reports/r40a-inventory-verification.json`; prior R4.0A receipts remain historical and unchanged. Live seller acceptance is still pending.

Implementation and qualification, 29 October 2026. Baseline: c8058b3fe718651863dd44d94685701768d141f9. Branch: `codex/r4-0a-owner-amazon`.

**Acceptance remains blocked.** This report separates implemented engineering from real owner inbox/browser and authorized Amazon evidence. Do not call R4.0A accepted or start R4.0B. See [owner instructions](docs/R40A_OWNER_AND_AMAZON_GUIDE.md) and the final machine evidence in `reports/r40a-verification.json`.

## Implemented

| Area | Current behavior |
| --- | --- |
| Email confirmation | Verification links automatically POST the code/token hash once, establish an encrypted HttpOnly server session and follow the server-selected onboarding/dashboard destination. URL credentials are scrubbed. Expired/reused links fail safely. Resends now generate and seal PKCE verifiers instead of issuing an incompatible implicit flow. |
| Returning users | Completed account onboarding redirects to the app. New onboarding continues to optional Amazon setup with Skip. Refresh and later login do not repeat account onboarding. |
| Staging entry | Vercel SSO is disabled only for existing `sellerpiece-staging` in the owner-authorized team. `/signup` is accessible directly; SellerPiece and database admission, confirmed Auth, live sessions, membership, RLS, API authorization and same-origin checks remain. |
| Private Amazon connection | Explicit Dev B-only configuration binds the authenticated owner user, owner role and workspace to a self-authorized private app. LWA exchange plus exact seller/marketplace Listings GET must succeed before encrypted token storage. Public-app approval and write gates stay off. |
| Serverless import | One bounded GET page per authorized request; private persisted cursor, 45-second lease, stale-writer fencing, atomic records+cursor commits, cancellation, five-attempt transient retry budget, operation rate floors/backoff, 31-day range and 500-page run bounds. No fire-and-forget Vercel worker. |
| Datasets | Listings, FBA Inventory, Orders v2026-01-01 and Finances v2024-06-19 use fixed GET endpoints. Denied scopes remain unavailable and yield explicit partial receipts. Financial conflicts, unsupported money/currency and invalid payloads stop a page; earlier committed pages remain. |
| Existing modules | Read-only catalog observations in Listing Manager/Products; source inventory in Inventory; orders in Orders; known financial components in Reports → Financial ledger. Provenance includes endpoint, marketplace, observation time, provider request ID and import version, including finance-only imports. |
| Data quality | Missing amounts are excluded from sales, not invented. Payment/fulfillment can be Unknown. Import never substitutes Amazon data for configured COGS or overwrites manual tags/group/protection. Historical orders cannot overwrite current catalog prices. Profitability, attribution and forecasts remain unavailable until reconciliation and source completeness are qualified. |

## Qualification and external blockers

The machine evidence records final selected runs and exact source/evidence hashes. **534 automated tests /79 files and72 browser tests pass**; TypeScript/lint/build pass and audit0. Initial failing attempts are retained separately, including a concurrent history-test timeout and a corrected null-flow-ID test harness. Focused protocol/browser tests reproduce and cover automatic code/token confirmation, resend PKCE, returning-user routing, Skip/refresh, missing inventory and source-quality suppression. Database checks cover independent owners, active-job uniqueness, lost/expired leases, atomic page failure, configured protection preservation, cancellation/drained rollback and private RPC grants. No existing financial, PPC, listing, Auth, timeout or screenshot assertion was weakened; the earlier manual-confirmation expectation changed to match the owner's explicit automatic-transition requirement.

Managed PostgreSQL 17.11 in **Dev B only** applied additive migration `20261029081046_r40a_resumable_amazon_reads.sql`. The file version matches the actual managed ledger. The isolated synthetic SQL qualification passed, then rolled back all synthetic users, workspace data and temporary admission entries. A separate read verified zero retained qualification users/runs, RLS enabled, no browser SELECT on the private run table and no browser EXECUTE on the service-only RPC. This is SQL qualification, not real signup or SP-API evidence.

The owner attested that the original signup email arrived, the link did not complete the expected transition, and manual login allowed entry. Dev B had a confirmed, onboarded owner profile; those rows do not prove the fixed path. **Fresh new-account inbox → automatic session → onboarding → Skip/connect → dashboard acceptance, actual owner refresh/persistence/expiry and independent populated hosted-tenant qualification remain pending.** The existing owner account was not deleted or reset. The second admitted email is still needed for a genuine fresh-account test.

Default-template signup and resend now persist fresh PKCE verifiers, encrypted on the server, before the SDK can dispatch email. A random 256-bit flow reference in the redirect addresses a hash-keyed, service-only Dev B capsule. Atomic consumption, one-hour expiry, confirmed-email matching and recovery rejection precede the account session. Namespaced SDK verifiers and their legacy alias are retained; recovery keeps its existing browser cookie binding. A failed exchange burns the capsule: request a fresh email or log in. Local installed-SDK tests cover another browser without the initiating cookie, concurrent replay, mismatched code/identity, recovery rejection and storage failure before dispatch. Managed SQL qualification covers admission, expiry, replay and private grants with zero retained synthetic capsules. Actual inbox/cross-browser acceptance is still pending.

The optional token-hash email template remains prepared. Supabase rejected its managed update because the free default sender forbids customization; no upgrade was purchased or confirmation policy disabled. The server-backed signup path avoids requiring that template change. Default-sender team-address restrictions and general customer delivery limitations remain; use an existing custom SMTP provider in Dev B for broader delivery. See [Supabase's SMTP restrictions](https://supabase.com/docs/guides/auth/auth-smtp).

**No live Amazon qualification:** private credentials are absent, no real LWA/SP-API request or seller import succeeded, and roles/self-authorization/seller binding remain unverified. Synthetic provider responses demonstrate code behavior only. The separate public app remains pending approval. Credential input stays local/server-only in `.testdata/r40a-secrets/amazon-private.env`; never in chat. No private-read flag is enabled merely to make a green report.

Security advisors still report leaked-password protection disabled. The new private table intentionally has RLS with no browser policies, with service-only access. Historical R3.4 advisor counts belong to their recorded snapshot, not this latest result. Distributed rate limiting, longer hosted/pooled/multi-instance load, operational supervision, production backup/canary and performance acceptance remain unqualified. The repeated 5,000-product first-screen regression (664→747 ms; reverse order 816→855 ms) remains unresolved and was not rebenchmarked in R4.0A. Historical image-timeout cause remains unconfirmed.

## Delivery

Use https://sellerpiece-r34-private-reyostore9.vercel.app. Runtime commit **`9bfd26592f9dec8f84e3b99807e943ff1d7c0f9e`** is pushed and READY in deployment `dpl_9rgcS3Dwg2FVc6CQ5SJHhxhGtjcY`, actual URL https://sellerpiece-staging-jdnidix6z-reyostore9-9227s-projects.vercel.app. Both hosts pass exact frontend-asset/backend health/configuration and denied-access checks, including the deployed service-only missing-capsule RPC. Fresh signed-out hosted Chromium passes signup/reload and protected onboarding/connect/app denial with no uncaught page errors. The native in-app browser tool was unavailable; Playwright provided the browser check. These do not qualify an owner account. The following evidence-only commit records delivery without changing runtime; its Git HEAD therefore differs from the deployed source SHA.

Private GitHub publication, exact deployed SHA, actual deployment URL, READY build and safe hosted checks are recorded separately in `reports/r40a-deployment.json` and `reports/r40a-verification.json`. The unchanged project is `prj_hsOvmCBoFrjjlsCWCSpuWwrtQvGz`, team `team_iNcQ5N0Y2shi0LXRT5QH9lB9`. Explicit non-production REST target `staging` runs Preview; automatic Git deployments stay disabled. No promotion or new project.

Core and prior lab experiments remain untouched. Amazon writes/publishing, PPC spending, paid AI, R3/R33/resident/bulk workers and dispatcher stay disabled. Drain imports before `supabase/rollback/r40a_resumable_amazon_reads.sql`; it removes only new run machinery and retains imported application records/receipts. Restore the earlier code deployment if needed, keeping admission intact. R4.0B remains out of scope.

## Scope and trust boundaries

Use the existing private GitHub repository and Vercel `sellerpiece-staging` project in `reyostore9-9227s-projects`, explicit Preview only, backed by isolated Dev B `cmveqcqjfhwlpcgwqhks`. Core production and earlier experiments remain untouched. The owner authorizes removing the Vercel login gate; server and database email admission, confirmed SellerPiece Auth, live session checks, membership and RLS remain mandatory.

The owner reports receiving the confirmation email and reaching the app only after manually logging in. Dev B records confirm a registered, confirmed, onboarded owner; these rows do not prove the corrected journey. New-account inbox acceptance and hosted browser evidence must be recorded separately.

Amazon private-app credentials are not configured in staging; the owner is retrieving them. No live sync claim until an authorized SP-API read succeeds. Public-app approval remains pending. Never send credentials through chat, browser forms, URLs or logs. Bind private server configuration to the authenticated owner user and workspace, with no caller-supplied identity overrides. Requests must be read-only, bounded and resumable across serverless invocations, with database-authoritative cursor/lease state and atomic imports. Partial or denied datasets must be explicit.

## Original implementation sequence

1. Reproduce and fix automatic email confirmation/session transition, cross-browser confirmation and completed-onboarding routing; verify browser and protocol tests.
2. Verify API admission controls, remove only this staging project's Vercel login gate, and verify signed-out data denial.
3. Add owner-only private-app connection configuration and bounded read-only sync with provenance, pagination, throttling, replay and authorization tests.
4. Connect existing modules and optional Amazon onboarding; no platform redesign.
5. Run regressions, security/secret checks, deploy exact pushed commit to existing staging, and record real owner acceptance or precise external blockers.

## Continuing restrictions

Amazon writes, PPC spending, paid AI, R3/R33/resident/bulk workers and dispatcher remain disabled. Preserve integer money, currencies, COGS dates, financial model validation, protected listings, emergency stop and manual approvals. Preserve the R3.4 leaked-password protection warning, hosted load/operations gaps, unresolved 5,000-product first-screen regression and historical image-timeout uncertainty. R4.0B is out of scope.
