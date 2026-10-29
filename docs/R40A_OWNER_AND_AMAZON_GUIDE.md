# R4.0A owner access and private Amazon reads

Use the existing staging entrypoint: https://sellerpiece-r34-private-reyostore9.vercel.app/signup. Vercel account authentication is no longer required. SellerPiece email admission, confirmed Auth, workspace membership, live sessions and RLS remain required. Only admitted emails can register or access this isolated staging backend. This is not a production launch.

## Owner acceptance — still pending

The owner confirmed real email delivery, but the original verification link did not continue automatically; manual login was required. The corrected flow needs a fresh end-to-end acceptance test. The existing owner account is already confirmed and onboarded; do not delete/reset it to manufacture a new-user test.

1. Arrange an explicitly admitted second email in both the server allowlist and Dev B's database admission table. The default Supabase sender only delivers to organization team addresses. Otherwise configure an existing SMTP provider in **Dev B** Authentication → Email → SMTP. Never change Core's settings or paste SMTP credentials into chat.
2. In a fresh browser context, open the staging signup URL, choose your own password, and submit. Open the new email link; verification must finish automatically, establish the encrypted HttpOnly server session and open authenticated onboarding without another login. Test a separate browser too: new signup/resend links use server-held encrypted PKCE state and do not require the initiating cookie.
3. Complete business/country/currency/timezone setup. The next step offers Amazon connection or **Skip for now — open dashboard**. Refresh, revisit `/app`, then log out and log back in. Completed onboarding must not repeat. Save a benign manual record/report and verify it after refresh.
4. New signup/resend flow references expire after one hour and are consumed once. An exchange failure also consumes the reference: request another email or log in if already confirmed. Old cookie-bound/implicit links can require a fresh resend. Password recovery still requires its initiating browser. The optional token-hash template is not required for the new cross-browser signup path; its attempted update was rejected by the default sender, so it was not installed. Do not claim cross-browser acceptance before a real new email succeeds.
5. Record the UTC timestamp, deployed SHA, browser, signup/email/automatic transition/onboarding/Skip/dashboard/refresh/persistence/logout results, and the observed failure if any. Share only a textual outcome or a redacted screenshot. Never include passwords, session cookies or confirmation links/tokens. A database profile row, admin-created user, generated link or mocked browser test is not inbox acceptance.

Actual owner session-expiry/refresh and independent populated hosted-tenant checks also remain pending for this release. R3.4's retained elapsed synthetic JWT evidence is historical, not a fresh owner test.

## Private SP-API configuration

Self-authorize the existing **private** application for the intended seller account in Amazon's Solution Provider Portal/Seller Central. Confirm its LWA credentials, seller ID, marketplace and authorized roles. A private app can self-authorize while in draft; the separate public SellerPiece application's approval remains pending. See [Amazon's self-authorization guide](https://developer-docs.amazon/sp-api/docs/self-authorization).

Store the following locally in the ignored `.testdata/r40a-secrets/amazon-private.env` file, or directly in the existing Vercel project's **Preview** server environment:

| Field | Meaning |
| --- | --- |
| `AMAZON_LWA_CLIENT_ID` | Private app LWA client ID |
| `AMAZON_LWA_CLIENT_SECRET` | Private app LWA secret, server-only |
| `AMAZON_SP_REFRESH_TOKEN` | Self-authorized refresh token, server-only |
| `AMAZON_PRIVATE_SELLER_ID` | Exact seller account ID |
| `AMAZON_PRIVATE_MARKETPLACE` | `IN` or `US`; other marketplaces unsupported in this stage |

The operator also configures `AMAZON_PRIVATE_OWNER_USER_ID` and `AMAZON_PRIVATE_TENANT_ID` from the verified Dev B owner account and workspace, then explicitly sets `AMAZON_PRIVATE_READ_ENABLED=true`. Never accept these bindings from a browser form or user-editable Auth metadata. Do not use `VITE_` variables. Keep `AMAZON_AUTHORIZATION_VERIFIED=false` (public workflow), `AMAZON_LISTINGS_WRITE_ENABLED=false`, all R3/R33/resident/worker flags off and the dispatch secret absent. Private reads are rejected outside isolated Dev B staging.

Redeploy the existing project explicitly to Preview. In Amazon onboarding or **Settings → Connections**, choose **Verify private connection**. Success requires an actual LWA exchange and an exact seller/marketplace Listings GET; token exchange alone is insufficient. The refresh token is encrypted before database storage. Credentials and access tokens never enter the UI, reports or Git. Failed/revoked/rotated configurations require re-verification. Dataset permissions can differ: Listings success does not qualify Inventory, Orders or Finances.

## Import and inspect

Choose a completed range of at most 31 days. **Start read-only import**, then **Continue import** saves one page per request. Progress and rate eligibility persist in Dev B; reopening Connections recovers the latest receipt. A stopped/reloaded browser does not lose committed pages. It does pause further work: there is no daemon or automatic background continuation. Respect the displayed wait time; Orders can require three minutes between requests. **Stop import** prevents a leased request from committing afterward.

Stages are Listings → FBA Inventory → Orders → Finances. A denied dataset is recorded as unavailable; final status is explicitly partial. Five transient attempts exhaust the retry budget. The total run is capped at 500 pages. Larger ranges/catalogs need another explicitly scoped import; no completeness claim follows from reaching a bound. Do not silently change source bindings or restart a completed run with stale cursors.

For this owner's merchant-fulfilled/Easy Ship business, qualify **FBM available** from Listings Items `fulfillmentAvailability.DEFAULT`. It is distinct from **FBA fulfillable** and **FBA inbound**, with separate observation timestamps and sources. DEFAULT alone does not identify Easy Ship enrollment. Unknown/denied/missing source quantities stay unavailable or retain earlier timestamped observations; they never become zero. No combined warehouse total is calculated. Generic saved stock/inbound remains separate unclassified manual/legacy data; new imports do not overwrite it. A fresh import is required for these new source fields. Compare known merchant SKUs against Seller Central before acceptance; check FBA separately only where available. See [the inventory correction](../SELLERPIECE_R4_0A_INVENTORY.md).

Imported catalog observations appear in Listing Manager and Products; source inventory appears in Inventory; imported orders in Orders; known financial components in Reports → Financial ledger. Provenance includes endpoint, marketplace, observation time and provider request ID. Missing order monetary amounts are excluded from sales totals, unknown payment/fulfillment stays Unknown, and effective configured COGS is required for cost events. Actual financial conflicts stop the page for reconciliation. Unsupported profitability, attribution and forecasts remain unavailable; they are not reconstructed from zeros or estimates. This stage does not implement a financial reconciliation acceptance workflow or complete reporting-period backfill. FBA stock is not a combined warehouse total. Orders are imported by their last-updated window and retain their original sale date.

## Release limits

No authorized live Amazon read has succeeded for R4.0A while credentials are absent. Do not label the connection or sync live-qualified until the real requests succeed and their sanitized results are retained. No Amazon writes, publishing, PPC spending, paid AI, production promotion or Core changes are authorized. Leaked-password protection remains disabled; distributed rate limiting, longer hosted load/operations checks and the previously measured 5,000-product regression remain unresolved. R4.0B must not start while R4.0A acceptance is incomplete.
