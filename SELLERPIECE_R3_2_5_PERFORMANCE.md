# SellerPiece R3.2.5 — performance and reliability qualification

26 October 2026. Continuation of the assignment started 24 October, based on `b05ba5f1db1b7013457b5ef3305be4a7a04f7868`. **Work is ongoing: loading and recovery checkpoints are implemented; SQL optimization/cloud/scale qualification remains in progress.** Default-off/provider gates remain. No production operation or remote mutation has occurred at these checkpoints.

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

Focused SQL checks cover compact hydration, selected details/limits/foreign-reader denial, exact PPC flat projection, explicit function grants, additive rollback/reapplication, deleted products and an empty catalog. Client checks cover lazy receipt invalidation and retained versions. Real UI checks cover whole-catalog paging, sorting/search, current financial review, dialog accessibility, and the redundant first-load regression. Existing R3.1/date-race/R1 browser checks passed. Current loading regression: 409 passed and one process-recovery test failed during Windows account lookup (uv_os_get_passwd ENOMEM) under the restricted sandbox. That unchanged recovery test passed in an isolated rerun outside the sandbox. Lint initially failed with EPERM while scanning a backup folder, then passed outside the sandbox. TypeScript passes. The five focused R3.1/R3.2.5/R1 browser checks pass on 26 October. A later clean full run is still required for final phase acceptance. These environmental failures remain recorded; no permanent runtime fix is claimed.

Independent read-only review found no required issue in the main loading path. Its follow-up found the trial tombstone bug; final follow-up was unavailable because the reviewer hit its usage limit. The regression and subsequent removal are recorded without claiming independent re-review.

Both authorized development projects were independently identified as healthy PostgreSQL 17.11 labs with no public application tables or Auth users, and retained private experiment schemas. Read-only inventory preserved those experiments. Secure CLI project-key access was unavailable (exit 1, no key values logged). Managed Auth/PostgREST positive qualification remains unverified; no credentials are requested in chat. Cloud SQL qualification is still pending in a new dedicated lab schema.

## Remaining assignment

Reload-persistent operation recovery, trigger/query-plan measurements and justified SQL optimization, isolated development-cloud qualification, retained-history/concurrent-tenant scale comparisons, final regression/evidence/handoff and final acceptance are not complete. R3.3 workers remain out of scope. No production activation, migration, reset, Amazon call/write, listing publishing, PPC spend or paid application AI call is authorized or performed.
