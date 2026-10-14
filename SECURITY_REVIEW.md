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

## Repricer and PPC continuation

Automation actions have strict typed input validation and live owner/admin checks. Tenant state uses a row-locked revision comparison; configuration, observations, normalized projections and audit commit together. The service RPC separately verifies writer membership. Tests deny cross-tenant reads, direct client approval creation, forged RPC actors and stale revisions. Approval binds the entity, previous/new value and configuration revision, expires after 15 minutes and is rechecked against current protections and limits. Identical successful replay does not apply twice.

Fixture actions are serialized locally. Simulation changes do not add financial events or cash. Live automatic mode, advertising management mutations and applied price approvals remain blocked. The offer reader and non-persistent listing validation adapter use the server credential boundary; only mocked transport has been tested. Distributed workers, unknown provider outcomes, actual Auth/PostgREST and authorized integration tests remain prerequisites for live execution.

The dedicated Repricer refinement preserves those boundaries. Formula/override/profile actions are typed and writer-controlled; clients cannot forge the initial price or baseline velocity. Profile deletion requires explicit confirmation and fails while assigned products or pending recommendations remain. Every execution rechecks current effective bounds, protection, freshness, schedule, movement, provider suppression/pending flags when present and source/catalog consistency. The profile-pruning trigger is tenant-scoped and does not touch immutable histories. Optional feedback is accepted only when the provider returns it. Actual API authorization and concurrency under load remain unverified.
## Cash and report continuation

Cash/settlement server mutations require an authenticated owner/admin. RLS restricts reads, direct client cash writes are denied, and receipt SQL separately verifies current membership. Tenant/reference uniqueness, stable create request IDs, row locks, one-receipt constraints and immutable received-record triggers protect replay and history. Manual removal retains request tombstones. Receipt and audit commit together; other CRUD audit writes remain separate operations and need a broader transactional audit design.

Saved report definitions are tenant-isolated and writer-controlled. CSV formula-injection escaping remains active. Excel user strings remain literal cells; exports do not create formula objects from input. PDF generation uses text/table APIs and never HTML. No report is emailed or externally uploaded. New export libraries are pinned and lazy-loaded; the compatible UUID override resolves the installed advisory. Actual browser/DB workflow evidence does not replace live Supabase auth validation.

The Repricer presentation refinement retains strict writer boundaries and typed actions. Product IDs for profile creation, paused enrollment and bounds/profile changes are checked within the seller workspace and against profile currency. Assignment never enrolls new listings. Explicit unenrollment gates execution and approval validation independently of enabled state; contradictory flags are rejected. Enabling without an eligible currency profile remains rejected. Pricing boundaries and selected profile save atomically through existing serialized fixture/CAS live paths. Protections and captured references survive assignment, pause and removal. Simulated prices are not labeled as synchronized Amazon prices. Real provider mutations remain unavailable, and all prior security/runtime limitations still apply.
