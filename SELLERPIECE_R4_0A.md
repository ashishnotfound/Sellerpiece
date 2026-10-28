# R4.0A owner access and read-only Amazon integration

Work in progress, 28 October 2026. Baseline: c8058b3fe718651863dd44d94685701768d141f9.

## Scope and trust boundaries

Use the existing private GitHub repository and Vercel `sellerpiece-staging` project in `reyostore9-9227s-projects`, explicit Preview only, backed by isolated Dev B `cmveqcqjfhwlpcgwqhks`. Core production and earlier experiments remain untouched. The owner authorizes removing the Vercel login gate; server and database email admission, confirmed SellerPiece Auth, live session checks, membership and RLS remain mandatory.

The owner reports receiving the confirmation email and reaching the app only after manually logging in. Dev B records confirm a registered, confirmed, onboarded owner; these rows do not prove the corrected journey. New-account inbox acceptance and hosted browser evidence must be recorded separately.

Amazon private-app credentials are not configured in staging; the owner is retrieving them. No live sync claim until an authorized SP-API read succeeds. Public-app approval remains pending. Never send credentials through chat, browser forms, URLs or logs. Bind private server configuration to the authenticated owner user and workspace, with no caller-supplied identity overrides. Requests must be read-only, bounded and resumable across serverless invocations, with database-authoritative cursor/lease state and atomic imports. Partial or denied datasets must be explicit.

## Implementation sequence

1. Reproduce and fix automatic email confirmation/session transition, cross-browser confirmation and completed-onboarding routing; verify browser and protocol tests.
2. Verify API admission controls, remove only this staging project's Vercel login gate, and verify signed-out data denial.
3. Add owner-only private-app connection configuration and bounded read-only sync with provenance, pagination, throttling, replay and authorization tests.
4. Connect existing modules and optional Amazon onboarding; no platform redesign.
5. Run regressions, security/secret checks, deploy exact pushed commit to existing staging, and record real owner acceptance or precise external blockers.

## Continuing restrictions

Amazon writes, PPC spending, paid AI, R3/R33/resident/bulk workers and dispatcher remain disabled. Preserve integer money, currencies, COGS dates, financial model validation, protected listings, emergency stop and manual approvals. Preserve the R3.4 leaked-password protection warning, hosted load/operations gaps, unresolved 5,000-product first-screen regression and historical image-timeout uncertainty. R4.0B is out of scope.
