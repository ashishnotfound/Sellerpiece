# Security review and production boundaries

Reviewed 13 October 2026 using the code-review-and-quality and security-and-hardening workflows.

## Implemented and checked
- Loopback-only fixture endpoints; fixture routes unavailable in live mode; cross-origin fixture reads rejected.
- Verified Supabase users before tenant access; membership-based RLS; owner/admin mutation checks; viewer write and cross-tenant tests.
- Encrypted HttpOnly session cookies, SameSite=Lax and HTTPS Secure setting. No browser authentication token storage. Server refresh and signout code is present; real auth lifecycle requires Supabase runtime validation.
- Random, hashed, expiring, one-use OAuth state bound to tenant/user/provider. Callback rechecks membership before saving authorization.
- AES-256-GCM credential encryption, key validation and tamper tests. Private tables and service-only RPC execution tests.
- Input schemas, React escaping, parameterized Supabase queries, safe CSV text, Helmet headers and request rate limits.
- Actual-event conflict detection, unique ingestion keys, raw-source retention and explicit unresolved-data indicators.
- Fixed Amazon API hosts/path checks; ad report URL host allowlist and decompression bounds.
- Runtime validation of Orders/listings/inventory/Ads data and LWA/financial payloads; redirects rejected and downloads bounded during streaming.
- Atomic live product configuration, cost-history and audit RPC, including rollback testing.
- `npm audit` reported zero known vulnerabilities at the checked lockfile versions.

## Remaining required before production
- Validate every current API schema against authorized sandbox/live responses; documented model assumptions may still differ from real account data. Report host policy permits official Amazon/AWS subdomains and should be reviewed against returned source hosts.
- Replace in-memory rate limiting and in-process sync execution for multiple instances. Implement job leasing, checkpoints and recovery after a crash.
- Extend atomic audit coverage to all remaining mutations. Product cost and purchase-order transitions are already atomic.
- Define and enforce raw-import/audit/OAuth-state retention and tenant export/deletion procedures. No buyer or recipient datasets are requested in Orders calls.
- Complete actual authentication/refresh/signout E2E, external endpoint sandbox tests, migration/advisor checks on real Supabase, backup restoration and operational monitoring.
- Do not use fixture mode for shared deployments. Docker defaults to live mode.

No production security certification is claimed. Existing unrelated cloud projects were not changed.
