# SellerPiece private first test

Open [private staging](https://sellerpiece-r34-private-reyostore9.vercel.app). This is an isolated development application, not production. The historical Ledgerboard name is still visible in parts of the existing interface.

## Sign up

1. Pass Vercel Authentication with the owner account `reyostore9-9227` (GitHub connection `ashishnotfound`). A Vercel login page is the expected protection gate.
2. Open `/signup`. Register with the approved email `sellerlayer@gmail.com` and a password you choose, at least 12 characters. Do not share it in chat.
3. Open the confirmation email in the same browser used to register. Complete the confirmation action, then onboarding. The browser holds a protected verification cookie; changing browsers may require a fresh verification request.
4. If delivery fails, check spam and the email address, then use the resend button after its cooldown. Do not share the email link or token. Report the displayed error and the approximate time instead.
5. Set your business name, country, currency and timezone. A new account has its own empty workspace; the qualification accounts' synthetic records must not appear.

**Owner acceptance is pending:** the owner said they would check later. Automated synthetic-account success is not proof of inbox delivery or owner access. See [readiness report](../SELLERPIECE_R3_4_FIRST_TESTER_READINESS.md).

## Record the result

After testing, report the approximate time and timezone, browser/device, and a separate pass/fail for: Vercel access, signup submission, email arrival, confirmation in the same browser, onboarding, your own workspace opening, reload, and logout followed by login. If a step fails, give its displayed error and stop short of calling the whole flow passed. Do not include passwords, email links, tokens, or account cookies. `reports/r34-owner-acceptance.template.json` records the required checks; its null fields mean untested. An engineer must correlate the owner report with the staging account/confirmation/onboarding evidence before changing Gate 4. A pre-created user or database profile alone cannot satisfy this gate.

## Suggested first session

- Check Dashboard, Products, Orders, Inventory and Reports. An empty account is expected; synthetic qualification records belong to separate tenants.
- Use manual/local workflows and only synthetic product, financial and listing data during this controlled test. Record marketplace and currency explicitly; keep INR and USD separate.
- Save a listing draft, reload and reopen it. Try Local Bulk Builder with a small local file, review its mapping and save a draft. No server worker processes or Amazon publishing run here.
- Add a small synthetic cash entry and save a report; reload and verify persistence. These are development records, not accounting evidence.
- Open Repricer and review the financial-model requirements. Missing binding, fees, COGS, freshness or authorization should produce a HOLD. Recommendations and approvals do not execute Amazon changes.
- Log out, reload, then log in again. To report a bug, provide the page, non-secret steps, expected/actual result and approximate time. Avoid screenshots containing email links, tokens or personal seller data.

## Available and limited behavior

Core account/onboarding, tenant switching authorization, persistent product configuration, cash/report saves and listing draft save/reload were exercised through the actual hosted backend. Chromium navigated Products, Inventory, Reports, Cashflow, Listing Manager, Local Bulk Builder and Repricer against managed services. This navigation test does not certify every control or full import/export workload in each module.

Background recommendation processing, resident workers, the bulk dispatcher and background bulk execution are unavailable. R3/R33 activation remains off. Platform administration is blocked. Amazon connection authorization, listing writes, repricing writes, PPC spending and paid AI are disabled/unconfigured. Licensed research and Amazon provider-backed acceptance remain outside this test.

Leave real Amazon credentials and production seller/financial records out of this environment. It uses Dev B, not Core, and is not a production replica or failover.

## Expectations

Local five-size profiles cover 100–7,500 synthetic products. The repeated 5,000-product first-screen regression remains disclosed; there is no production throughput promise. Hosted 100-product tests measured a 479 ms median workspace HTTP load and 1.33 s median dashboard first screen after login (five samples, one discarded warmup). These use a different workload from the local retained-history benchmark. Free-tier cold starts, SMTP delivery limits and per-instance rate limiting remain relevant. A Vercel protection gate and an application login are separate checks.

No production readiness follows from this test. Current details and evidence are in the readiness report and `reports/r34-verification.json`.
