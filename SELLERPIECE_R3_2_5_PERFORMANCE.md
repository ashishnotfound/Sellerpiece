# SellerPiece R3.2.5 — performance and reliability qualification

26 October 2026. **This file retains historical implementation checkpoints and experiments.** Final local/available lab SQL work is complete, with partial acceptance for the documented managed Auth/PostgREST/cloud gaps. Read [the final optimization report](SELLERPIECE_R3_2_5_OPTIMIZATION.md), `reports/r325-verification.json` and the current handoff/test results for final status, samples and commits. The unfinished-work statements below describe their checkpoint dates, not current outstanding local work. Default-off and provider gates remain; Core production is untouched.

## Durable operation recovery checkpoint

The recovery migration stores the exact validated request on the server, bound to the authenticated actor, tenant and existing intent hash. The browser retains only a random event identifier, action digest, creation time and operation flag in scoped local storage. A scope-wide Web Lock coordinates preparation and recovery across tabs; secure storage/coordination failure blocks ordinary edits. Reload discovery also reads server pending identifiers. Resume executes the existing repository/engine with original versions and current input validation; it never constructs a replacement intent from stale browser data.

Completion purges the stored body in the same transaction as the existing immutable receipt. Cancellation and 24-hour expiry fence late writers through a receipt trigger, so the whole mutation rolls back. Unknown-event cancellation shares the existing control-header lock with bounded writers. Metadata remains as a fence; no automatic historical deletion policy is introduced. Ordinary pending requests are limited to 50 per actor/tenant. Emergency stop is exempt from this queue cap and has an independently usable authenticated route using fresh server context and the existing engine. Stop remains available during recovery/storage failures and invalidates older decision inputs. No provider worker or price-write capability was enabled.

Recovery failures pause ordinary editing and expose Retry recovery / Cancel pending. A failed or partially completed reconciliation requires a fresh workspace before retry can unlock editing. API responses contain no stored request body. Session/tenant headers are pinned to original authority; the server rejects an expected-actor mismatch while deriving identity from its verified session. The old volatile transport remains only for historical full-snapshot fixtures lacking actor metadata; real lazy bootstrap supplies the actor.

The API rollback refuses unexpired pending work and removes recovery entry points after it is resolved. It deliberately retains the operation table and receipt guard: dropping cancellation fences would allow delayed old requests to commit. Roll back the application together with its API. No production activation or deployment is implied.

A later stalled-network regression found that the global loading screen hid the stop button while recovery was checking. The loading screen now exposes the same independent stop action on automation pages. The new test failed before the fix and all six recovery browser checks pass afterward (37.9 s); see `reports/r325-stop-loading-regression.json`.

Checkpoint verification: **424 automated checks / 63 files passed**, TypeScript passed, five focused recovery browser checks passed (before/after-commit loss, two tabs, generation-gap refresh failure, emergency stop with unreadable metadata). The native PostgreSQL 17.11 synthetic cluster passed cancellation-before-legacy, legacy-before-cancellation, concurrent receipt replay and connection termination before commit, then stopped. Its discovered migration list includes the empty SQL-optimization placeholder present at that time; it does not qualify that later migration. Independent read-only review found and resolved cancellation, cross-tab preparation, partial reconciliation and emergency-stop issues. These are local controlled-identity results, not managed Auth/cloud acceptance. See `reports/r325-recovery-tests.json`, `reports/r325-recovery-native.json` and `reports/r325-recovery-checkpoint.json`.

## Baseline and measured bottleneck

Fresh pre-edit regression: 403 automated tests in 59 files passed (108.79 s). Historical R3.1 browser results were not treated as a new baseline. The unchanged built application and original full-snapshot RPC were profiled with synthetic migrated PGlite data and loopback Express HTTP. The first profiler run has three samples; the matched comparison has five HTTP samples after one discarded warmup and five fresh Chromium contexts per size. Browser metrics include cumulative CDP task/script durations, sampled JS heap/DOM nodes, and actual resource body bytes. Server samples include serialization, CPU and sampled RSS. None is peak memory or cloud latency.

At 5,000 listings, reviewed financial models contribute 14,671,671 bytes and observations 4,120,561 bytes of the roughly 21.13 MB response (about 89%). Retained histories were already separately paginated; shipping every current detailed model and offer body was the dominant loading cost. Products also ran the complete R1 calculation for every listing and discarded normalized suggestions afterward.

## Implemented loading path

The new additive loading migration provides service-only bootstrap and selected-detail functions, preserving existing authorization, active-tenant checks and header locks. Bootstrap retains shared controls/rules/assignments and only exact legacy flat cost estimates linked to PPC campaigns. Financial and observation bodies load on demand for the displayed table page or financial/pricing dialog. Details reject invalid, duplicate, unavailable or more than 100 IDs and responses above 4 MiB. The UI preserves its existing ten displayed rows. Histories and the complete server decision context are unchanged.

A lightweight full product/assignment index remains in the workspace. This preserves complete-catalog search, sorting, profile selection, reporting and inventory calculations; the table does not misrepresent a partial catalog as the full catalog. This is a measured safe alternative to a broader financial-dashboard/aggregate rewrite. The existing 10,000-record interactive limit remains; this is not an unbounded catalog architecture. Financial/observation-derived cards identify the loaded-page scope, while recent action counts identify their bounded preview.

Pending detail reads are coalesced only while in flight, keyed by tenant, authenticated actor, account binding, generation/configuration and selected listing versions. No cross-account persistent data cache is added. Late responses are discarded; authority/version mismatches reject. Receipts invalidate lazy detail bodies instead of accumulating all models/history in workspace memory. Pricing previews in normalized mode defer actionable suggestions to authoritative inspection/recommendations.

The initial date effect skips a duplicate workspace download only when the freshly loaded initial snapshot already covers the selected reporting period and its comparison window. Later period changes still refresh, retaining both R3.1 save/date-response race protections.

## Retained measurements and experiments

| Listings | Before response MB | Lazy response MB | Before HTTP median ms | Lazy HTTP median ms | Before Products ms | Lazy Products ms |
|---:|---:|---:|---:|---:|---:|---:|
|100|0.42|0.05|48|11|211|399|
|500|2.11|0.23|211|30|485|401|
|1,000|4.22|0.47|404|56|826|426|
|5,000|21.13|2.34|2,144|298|3,409|689|

These are the retained prefetch-disabled ten-row measurements in `reports/r325-optimized10-loading.json` and the matched original in `reports/r325-matched-baseline-loading.json`. Products timings include the on-demand detail response; first-screen and subsequent-page timings are separate. At 100 listings, the extra detail round trip made Products slower despite a faster first screen and lower transfer. This regression is explicit; reduced bytes alone do not establish faster interaction everywhere. Final broad qualification and any later optimization require new separately recorded measurements.

The profiler uses actual uncompressed/identity HTTP transfer. Offline gzip size is recorded separately and is **not** claimed as observed compressed transfer. No production compression/CDN behavior is inferred. Single-node local harnesses omit managed Auth, PostgREST and complete live createApp middleware; workload histories and concurrent-tenant qualification are later stages.

- A 50-row display increased DOM nodes and small-catalog rendering cost; it was removed and the existing ten-row display retained. `reports/r325-optimized-loading.json` preserves that trial.
- Small-catalog prefetch added complexity without improving measured Products latency; it was removed. The retained `reports/r325-optimized-final-loading.json` filename describes that trial, not the accepted implementation. The review found a tombstone edge case in the trial; it was reproduced and fixed before the whole ineffective prefetch path was removed. Regression still checks deleted-version tombstones and an empty catalog.
- A profiler timeout after introducing prefetch was a harness waiting for a detail request that correctly no longer occurred; `reports/r325-profile-harness-failure.json` records the correction. No application or image timeout fix is claimed.
- An initial new accessibility test selected an explicit role attribute instead of the existing native dialog element; corrected to inspect the dialog, preserving accessibility assertions.

## Verification and current boundaries

### SQL optimization checkpoint

The bulk product UPDATE trigger is now a statement trigger for stable tenant/product keys. It acquires the existing activation/advisory/header locks and checks the same membership/session authorization once per tenant, then advances each affected SKU once. Inserts, deletes, cost/order/account/preferences input guards and moved-key row invalidation retain their original behavior. Rare key moves are captured in owner-only transactional scratch so overlapping keys cannot be mistaken for stable rows; successful statements empty it and failures roll it back. Nine regressions cover no-op/zero-row updates, upserts, moved keys/chains, both disjoint modifying-CTE orders, populated independent tenants, RLS/session expiration and rollback. Native PostgreSQL confirms both CTE orders and dormant-writer/activation serialization.

Matched native PostgreSQL 17.11 runs used 1,000 products, original → batched → restored-original triggers in one fresh cluster, five recorded samples after a discarded shared-buffer warmup, and VACUUM/CHECKPOINT before each. Every sample opens a fresh psql backend; function compilation is therefore included, rather than claiming warmed pooled-connection performance. These are server EXPLAIN timings and pg_stat_statements nested calls, not application HTTP, database CPU or production capacity.

| Bulk update | Original median ms | Batched median ms | Restored original ms | Nested calls before → after |
|---|---:|---:|---:|---:|
|Tenant dormant|90.314|29.345|96.178|4,000 → 5|
|Tenant activated|116.415|38.764|130.538|5,000 → 6|

The safeguard still has a measurable dormant cost versus bare pre-R3 (12.641 ms); the application feature flag does not disable database triggers. Single-product updates did not demonstrate a meaningful gain (active 17.474 → 16.600 → 17.097 ms). Inserts are unchanged and show no demonstrated gain (active 123.534 → 136.544 → 136.624 ms). Parent-statement WAL remained about 1.20 MB dormant / 1.67 MB active per 1,000-row update; batching reduces control/query work, not the required version writes. Do not sum parent and nested WAL statistics, which double-count. The five-sample ranges are retained; they do not support a production p95 claim.

The existing indexes served the tested 10,000 retained-observation workload; no speculative index was added. Plans and initial trials are retained in `reports/r325-sql-baseline.json`, `reports/r325-sql-optimized.json`, `reports/r325-sql-matched.json` and the accepted `reports/r325-sql-matched-final.json`. Earlier batching trials predate the overlapping-key fix; their timings are historical, not acceptance of that code. `reports/r325-final-native.json` records final native safety checks and a stopped cluster. Recovery API rollback retains fences; input-trigger rollback restores the original row guard and leaves all listing versions intact.

Focused SQL checks cover compact hydration, selected details/limits/foreign-reader denial, exact PPC flat projection, explicit function grants, additive rollback/reapplication, deleted products and an empty catalog. Client checks cover lazy receipt invalidation and retained versions. Real UI checks cover whole-catalog paging, sorting/search, current financial review, dialog accessibility, and the redundant first-load regression. Existing R3.1/date-race/R1 browser checks passed. Current loading regression: 409 passed and one process-recovery test failed during Windows account lookup (uv_os_get_passwd ENOMEM) under the restricted sandbox. That unchanged recovery test passed in an isolated rerun outside the sandbox. Lint initially failed with EPERM while scanning a backup folder, then passed outside the sandbox. TypeScript passes. The five focused R3.1/R3.2.5/R1 browser checks pass on 26 October. A later clean full run is still required for final phase acceptance. These environmental failures remain recorded; no permanent runtime fix is claimed.

Independent read-only review found no required issue in the main loading path. Its follow-up found the trial tombstone bug; final follow-up was unavailable because the reviewer hit its usage limit. The regression and subsequent removal are recorded without claiming independent re-review.

Both authorized development projects were reidentified as healthy PostgreSQL 17.11 labs under organization `qqtqilrwtopzovnsgock`. Each now has a dedicated `sellerpiece_r325_20261026` schema and private companion, preserving existing experiments. In each lab, two synthetic populated tenants (100 listings each) passed SQL bootstrap/detail scoping, direct authenticated-role RLS with synthetic claims, foreign-write denial, service-only RPC grants, batched invalidation, exact receipt replay, body purge, cancellation/expiry and two-page history checks with 1,000 retained observations. Both still have zero public application tables and zero managed Auth users. No fourth project, Core change or public/Auth schema mutation occurred.

The portable generator/seed/qualification sources are in `scripts/prepare-r325-stage.ts` and `benchmarks/r325/`; they passed a local dry run before remote application. Initial preparation errors (legacy seed CAS and a PL/pgSQL variable ambiguity) were corrected locally before cloud execution. Cloud SQL timing samples are server function elapsed times and JSONB text sizes, not complete workspace HTTP, wire compression or application latency. See `reports/r325-cloud-sql.json`.

Managed Auth and PostgREST positive qualification remains unverified: the lab CLI API-key lookup returns **HTTP 403, account lacks endpoint privileges**; exposed connector tools do not provide a usable service/admin credential. No secret was printed, requested in chat, minted through SQL or placed in a browser. The lab role/claim fixture explicitly substitutes its session function and is not proof of managed session behavior. Full application cloud performance, real session expiry/concurrent authenticated users and provider integrations are therefore unqualified.

## Remaining assignment

Retained-history/concurrent-tenant/application scale comparisons and final regression/evidence/handoff remain in progress. Managed Auth/PostgREST and full cloud application qualification remain blocked as described above; local/SQL results cannot substitute for them. R3.3 workers remain out of scope. No production activation, migration, reset, Amazon call/write, listing publishing, PPC spend or paid application AI call is authorized or performed.
