# SellerPiece R3.4 — first-tester readiness

**28 October 2026 — NOT YET READY — BLOCKERS REMAIN.** Engineering qualification and private hosting succeeded within the scope below. Genuine owner signup, inbox delivery, email confirmation and first-use acceptance remain pending. The owner deferred that check; neither synthetic users nor a provisioned profile substitutes for it.

Open [protected SellerPiece staging](https://sellerpiece-r34-private-reyostore9.vercel.app). Follow [the first-tester guide](docs/FIRST_TESTER_GUIDE.md) and record the individual outcomes in `reports/r34-owner-acceptance.template.json`. A Vercel login page is the expected outer access gate, not evidence of an application signup failure.

## Publication and deployment

Private [ashishnotfound/Sellerpiece](https://github.com/ashishnotfound/Sellerpiece), branch `staging/r3.4`. The baseline was `a83821ae405928c84a6710d848eb67afc4438610`; the previously pushed and hosted runtime commit was `51f6237b2e18b091c362688c6f941938133d44c7`. Interrupted qualification helpers are finalized in `5e5885f9a834b33b4701b763290d31784784d49f`. The following evidence commit includes this report and is deliberately excluded from its own source SHA/hashes. The final pushed/deployed commit is verified against GitHub and Vercel metadata after that commit, rather than inventing a self-referential hash here.

The existing Vercel project is `sellerpiece-staging` (`prj_hsOvmCBoFrjjlsCWCSpuWwrtQvGz`), in the owner-selected `reyostore9-9227s-projects` team (`team_iNcQ5N0Y2shi0LXRT5QH9lB9`). Node 24 runs a worker-free Express entry in a Preview. Standard Protection remains enabled. Authenticated probes return frontend/API 200; requests without Vercel authentication redirect to Vercel login; requests passing Vercel but lacking an application session receive 401 for account/workspace data. Platform administration and foreign admission receive 403. API responses use `no-store`.

The first implicit CLI attempt selected production and failed before becoming ready; this is retained as a failed attempt, not described as a successful Preview. All subsequent attempts explicitly selected Preview. Git deployments are disabled. Git production-branch metadata currently names `staging/r3.4`; it is not authorization to deploy production. No successful production deployment or promotion occurred. See [deployment procedure and recovery](docs/VERCEL_STAGING_DEPLOYMENT.md).

Initial connector permissions, Git connection/commit-author admission, strict helper typings, deployment payload exclusions and Node ESM resolution were resolved. Failed results remain retained. The final entry bundles internal imports into `dist-server/staging.mjs`; `api/index.mjs` exports the application without starting `server/index.ts` or a daemon.

Finalization delivery of the evidence commit was verified through the existing GitHub source connection after a clean CLI upload was blocked on author admission. The API uses its documented legacy non-production `staging` target; actual healthy startup requires `VERCEL_ENV=preview`. Local OIDC probing of this target receives `TRUSTED_SOURCES_ENVIRONMENT_MISMATCH`; authenticated Vercel CLI HTTP checks pass without a Trusted Sources/protection change. This automation limitation remains recorded rather than silently declaring the OIDC probe passed. `reports/r34-finalization-delivery.json` records the verified commit before its own delivery-receipt commit; final HEAD is checked again externally after that commit.

## Engineering evidence

| Verification | Result and practical boundary |
| --- | --- |
| Automated regression | 509 tests / 74 files passed; 0 failed/pending. R3.4 added provisioning/admission/dispatcher checks. |
| Browser regression | 67 passed; 0 unexpected/flaky/skipped. Existing tolerances and timeouts remain. Historical image-timeout cause remains unconfirmed. |
| Static/build/audit | TypeScript, lint, frontend/serverless build pass; retained audit reports 0 vulnerabilities. Finalization repeats typecheck/lint and validates evidence rather than claiming the full suites were rerun. |
| Managed Auth/REST | 6 groups: actual signup trigger, idempotent service fallback without managed Auth grants, independently populated tenants, direct REST isolation, current-email/allowlist revocation, refresh and logout. Synthetic admin-created Auth users do not prove public email delivery. |
| Complete managed application | 5 groups through local worker-free HTTP/built Chromium and then through the actual protected Preview. Login/onboarding, product COGS/effective-date/stock edits, cash idempotency, currency rejection, saved reports, listing draft persistence and guarded execution passed. |
| Hosted browser | Products, Inventory, Reports, Cashflow, Listing Manager, Local Bulk Builder and Repricer navigation/reload passed without browser runtime errors. This is not exhaustive acceptance of every control or import size. |
| Actual JWT expiry | A temporary 60-second Dev B token was tested using real elapsed time. Past PostgREST's documented 30-second skew allowance, the old bearer received 401; the hosted encrypted cookie refreshed successfully (200, Secure/HttpOnly). The original 3,600-second lifetime was explicitly restored before waiting and verified on the refreshed token. |
| Backup/recovery | Actual repeatable-read application snapshot restored into disposable native PostgreSQL 17.11: 81 tables / 145 rows; exact canonical row multisets; 93 FK checks, 0 violations. An injected missing Auth reference was detected and removed. Eight concurrent fallback calls produced one workspace/audit. Invalid-user rollback and R3.4 rollback retained data. |

The backup includes minimal referenced Auth identity/confirmation metadata and actual catalog definitions; schema restoration uses versioned migrations. It excludes managed Auth secrets/sessions, Storage objects, infrastructure recovery and qualified sequence/activated-R3 recovery. The local private backup's recorded SHA-256 was rechecked during finalization. It is not a production backup. Prior named Dev B experiments were preserved, not claimed as covered by this application backup.

Public/private staging schemas reside only in authorized Dev B `cmveqcqjfhwlpcgwqhks`, organization `qqtqilrwtopzovnsgock`. Real Auth signup now creates an application account via the managed trigger. Advisory locking replaces the service fallback's unauthorized `auth.users` row lock; FKs still reject nonexistent users. Private admission is checked at signup, server entry points and direct active-session/RLS reads. Two synthetic qualification accounts were removed from admission after testing; their isolated data was retained. The final Preview environment is narrowed to `sellerlayer@gmail.com` too. No owner acceptance is inferred from this configuration.

No financial formulas were changed. Integer minor units, currencies, reviewed-model prerequisites, binding/freshness checks, approvals, protection and emergency-stop boundaries remain. Shared financial/repricer/PPC/listing/Auth regressions are retained. Legacy PPC estimates are not promoted into verified repricer models.

## Performance and remaining limits

Five fresh browser contexts per size, one discarded warmup, retained histories and an independently populated tenant were used for the local asset comparison. Both sides used the current synthetic SDK/embedded SQL/application backend; this does not isolate a backend code regression or measure cloud capacity.

| Products | R3.3.5 assets → R3.4 assets, first-screen median | Identity bytes |
| --- | --- | --- |
| 100 | 367 → 369 ms | 78,106 |
| 500 | 435 → 428 ms | 263,706 |
| 1,000 | 637 → 454 ms | 495,706 |
| 5,000 | 664 → 747 ms | 2,372,286 |
| 7,500 | 967 → 926 ms | 3,544,786 |

Reverse-order follow-up: 100 products 401 → 392 ms; 5,000 products **816 → 855 ms**. The repeated 5,000-product slowdown remains unresolved; no permanent cause/fix or savings claim is made. The 2.37 MB initial identity transfer and sampled SQL/render timings remain inspectable in raw reports. Client protocol calls are not internal query counts; sampled RSS is not peak memory.

Actual protected hosted 100-product qualification used five measured samples and one discarded warmup: workspace HTTP median **479 ms**, dashboard first screen after login **1.33 s**. Temporary synthetic catalog rows were removed. This legacy/inactive-R3 workload differs from the local retained-history comparison. Large hosted/pooled loads, longer soak, multi-instance rate limiting, supervised worker operations and infrastructure disaster recovery remain unqualified.

Background recommendation/resident workers, background bulk execution and dispatcher are disabled/unavailable. Client-driven local bulk creation and listing draft saves remain; navigation alone is not full bulk acceptance. R3/R33 activation is off. Amazon integration, listing/repricing writes and PPC spend are unavailable; paid AI and licensed research acceptance remain outside scope. No Core data/configuration access, Dev A change, new Supabase project or production promotion occurred.

Security advisors retain **1 warning** for [disabled leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) and 54 informational [RLS-enabled/no-policy findings](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), covering intentional service-only/deny-all tables and earlier experiments. Policies were not broadened to hide these findings. Built-in SMTP delivery limits, per-instance rate limits and cold starts remain relevant. No paid upgrade is authorized.

Pinned Gitleaks history/staged scans and exact-value scans cover reviewed source, evidence and frontend/server bundles. Five historical findings were exact SHA-256 artifact-map false positives with individual fingerprints; no broad exclusion or history rewrite was used. Credentials and private backups stay outside Git and reports. Unrelated `.agents/` and `skills-lock.json` remain preserved/untracked.

## Acceptance gates

| Gate | Status |
| --- | --- |
| 1 — correctness | Passed within the recorded engineering scope; performance/operational limits remain disclosed. |
| 2 — GitHub publication | Verified private branch; final evidence commit pushed without force and SHA checked. |
| 3 — protected full-stack hosting | Verified Preview frontend/backend and protection; final commit verified after publication. |
| 4 — owner first use | **Pending** genuine owner signup, inbox delivery, confirmation, onboarding and account access. |
| 5 — hosted qualification | Bounded synthetic application, sessions and 100-product measurements pass; larger/longer operational qualification remains partial. |
| 6 — production | Separate, unqualified and not authorized. |

Machine evidence: `reports/r34-verification.json`. **Do not declare READY FOR CONTROLLED FIRST TEST until the actual owner acceptance conditions pass and are correlated with staging evidence.**
