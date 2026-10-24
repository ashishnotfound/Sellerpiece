# SellerPiece R3.1 / R3.2 development integration

24 October 2026. Continues `53859cc` / dormant foundation `9b27797`. **R3 remains disabled by default. No Core migration, tenant activation, cloud mutation, Amazon call/write, PPC spend operation or paid AI call was performed.** Final verification status and source hashes belong in `reports/r31-verification.json`; October 23 manifests remain historical evidence.

## Implemented application path

`loadLiveWorkspace` resolves tenant authority before reading automation state. An unactivated tenant uses the existing legacy path. A missing R3 relation is accepted only while the flag is disabled; other authority failures reject. An active normalized tenant with disabled application support fails closed until explicit current-state rollback. Its canonical archive is never treated as current.

Current normalized hydration returns configuration, current records, listing/configuration versions, latest observations and a 50-record decision preview. Retained histories use the existing indexed cursor RPC, exposed through authenticated read endpoints. Financial history, observations, decisions and older recommendations are accessible in the existing UI. Individual inspection uses a server calculation over exact selected evidence. The client does not calculate an actionable suggestion from a truncated history preview.

The existing save flow selects normalized transport from server-issued workspace metadata. Assignment, pause and price-limit changes reuse the original bounded repository. Other actions use the normalized decision repository. Successful compact receipts merge into current state without a catalog reload. Old replays are ignored; intervening unseen generations trigger authoritative recovery. A committed save whose refresh fails is reported as saved and blocks further edits pending reload. Read epochs prevent a late period load from overwriting a newer save. Recovery reads the latest selected period, bypasses pre-mutation pending reads, and follows subsequent range changes. Both response orderings have browser regressions.

Selections are atomic and limited to 100 listings. Requests are never silently divided. Transport retries retain the original envelope and event ID; ambiguous failures retain that envelope in memory for the same operation. This is not a durable browser outbox across reloads. Server receipts survive retries and processes.

## Critical persistence and safeguards

`server/automation-v3-actions.ts` builds a bounded context, invokes the existing R1/PPC engine and emits only changed records/configuration. It supports financial reviews and their immutable prior models, legacy PPC estimates, observations from the existing authorized adapter, recommendation generation, approve/reject/rollback requests, protection, controls, stop, profiles and PPC-compatible actions. Existing live-operation refusals remain effective.

Contexts include complete selected model/observation/decision histories, selected cost periods and qualifying orders, global PPC entities, selected campaigns’ supported 90-day metrics, all campaigns’ current UTC-day spend and exact same-day successful execution evidence. Authoritative campaign metric changes invalidate the global configuration/generation through an added input trigger. They reject above 100 listings, 10,000 records/orders/cost rows or 4 MiB. They never silently truncate safety evidence. Configuration-only controls/protection/stop avoid catalog histories. Profile deletion checks references outside the selected listings.

Decision commits take the existing tenant advisory lock before the header lock, verify the evaluated generation and then use the existing transactional record/listing/configuration CAS and receipt/audit commit. This preserves global counters across concurrent decisions. Independent bounded listing edits retain per-listing concurrency. Proposal revisions deliberately retain R1's conservative global invalidation; an unrelated generation change can require regeneration. Per-listing proposal provenance was not substituted for that safety check.

Approval re-runs the existing identity, financial, strategy, observation, protection, contribution-floor, ceiling, cooldown, daily/movement and emergency-stop checks. It does not submit marketplace writes. Provider-shaped observation persistence has isolated tests; no live provider request was made.

Financial revisions continue across a legacy PPC model review. `reviewedRevision` and prior financial history prevent a new review from restarting at revision 1. Hydration supplies the prior revision for older legacy models without rewriting historical bodies. The separate PPC estimate's confirmation is invalidated by a reviewed tier model, as before.

## Migration and rollback

- Pending additive migration: `supabase/migrations/20261024075758_automation_v3_application.sql`.
- Rollback: `supabase/rollback/automation_v3_application.sql`.
- New service-only, security-invoker snapshot/context/decision-commit functions. Explicit client/public revokes; existing RLS remains.
- The commit function is redefined with the original guards intact, distinguishing explicit global configuration audit events from SKU price decisions. A price event still requires listing versions even if a product is named `all`.
- One additive campaign-input trigger extends the existing invalidation function; rollback restores its previous definition. No new marketplace writer, background worker, activation routine, table rewrite or distributed database route.
- Schema rollback refuses active tenants. Deactivate through the existing current-state materialization first; neither rollback resurrects the original archive. Native qualification verifies both state and schema rollback.

## Verification scope and retained failures

The fresh pre-edit baseline passed 366 automated checks in 52 files. Final automated regression passed 403 checks in 59 files (100.72 s); final browser regression passed all 57 checks (322.15 s), zero unexpected/flaky/skipped. TypeScript, lint and build pass with the existing bundle-size advisory. The worker-free built-asset fixture smoke checks six pages with zero browser errors; final audit reports zero known vulnerabilities. New coverage includes compact receipt merging, ambiguous response retries, authority/flag behavior, actual workspace loader hydration, production action routing backed by migrated SQL, seven actionable strategy differential comparisons, PPC parity, financial revision continuity, approval revalidation, observations, populated two-tenant role/RLS checks, interrupted transactions and rollback.

The browser path uses the real UI and normalized repositories with an isolated migrated PostgreSQL-compatible database and synthetic identity. It verifies compact saves, lost-response replay, persisted reload, stale conflict recovery without losing a newer bound, selected inspection, cursor pagination and new-panel/dialog accessibility. It does not establish managed Supabase Auth or PostgREST parity.

Native PostgreSQL 17.11 qualification uses a newly initialized loopback cluster. The helper requires the existing PostgreSQL binaries at `.testdata/r3-pg-runtime/pgsql/bin` (binaries are not committed); it verifies the created data directory and loopback port before qualification. Competing decision commits produce one success and one stale rejection; independent listing edits both commit. A terminated uncommitted backend leaves inspected control/records/receipts/audit state unchanged; fresh-process retry records one receipt. This tests connection/transaction interruption, not power-loss durability or R3.3 worker recovery. The cluster is stopped after verification.

Retained findings:

- The first full browser run passed 54 checks and failed the old financial revision-1 assertion. Its replacement verifies the monotonic next revision plus the retained earlier model; no tolerance or timeout was relaxed. `reports/r31-browser-initial.json` retains the failure.

- Initial exploratory benchmark failed at 5,000 SKUs with `ECONNRESET`; its cause is unconfirmed. Numeric results were not saved before failure and are not claimed. Follow-up uses fresh HTTP connections and incremental evidence writes. See `reports/r31-application-benchmark-initial.json`.
- Native launch initially waited for inherited Windows pipe handles; that isolated cluster was stopped, the launcher corrected, and the failure retained in `reports/r31-native-initial.json`.
- An initial broad accessibility scan flagged pre-existing off-screen sidebar hash-route links. New history panels are checked separately. The new listing dialog exposed duplicate keys and repeated table landmark names; those were corrected without changing existing screenshot tolerances or timeouts.
- The fresh dependency audit found `body-parser` 2.3.0 and `fast-uri` 3.1.8 advisories. Compatible updates to 2.4.0 / 3.1.9 and transitive `qs` 6.16.1 are locked. Historical zero-vulnerability results were not rewritten. Advisory references: [body-parser](https://github.com/advisories/GHSA-27r3-jxmh-p828), [fast-uri](https://github.com/advisories/GHSA-w74x-v6f9-j3xg).
- Independent review found missing authoritative PPC metrics/global spend, duplicate campaign-to-listing selection counts and two save/date-range response races. Each was reproduced with a regression, fixed and re-reviewed.
- The initial smoke helper incorrectly expected a navigation response for same-document hash changes; corrected its assertion and retained the actual built-page checks. An initial browser test used an incorrect button name before the intended race was reproduced.
- The older intermittent image timeout still has no established permanent fix. Any current recurrence is recorded separately in final verification.

## Query and write patterns

The snapshot reads current normalized collections, version maps and bounded recent previews; selected decision contexts read tenant-scoped normalized records plus qualifying orders/costs/campaign evidence. Existing tenant/kind/sequence and tenant/kind/entity/sequence indexes support history cursors and selected records. Orders retain tenant/date and tenant/product/date indexes; costs retain tenant/product/effective-date; campaign metrics use the tenant/id primary key and JSON daily-array filtering. The context predicates can still scan tenant histories or metric arrays before returning a capped result: bounded payload is not proof of bounded database work. No new index or database repartitioning is claimed as a performance improvement.

A single listing edit writes its changed assignment, listing version, tenant header, stable receipt and audit transaction; critical actions add only changed records/configuration plus those guards. Tenant-level generation changes serialize critical decisions. Campaign inputs now add a trigger/control invalidation on each changed row, including the existing authorization check and locks; inactive-tenant overhead is unmeasured. Canonical automation JSON is not rewritten for active normalized edits.

## Measurements and limits

`scripts/benchmark-r31-application.ts` measures isolated Express action HTTP → real repositories → embedded PostgreSQL at 100/500/1,000/5,000 SKUs, clean and five retained historical decisions per listing. Samples include hydration bytes/time, request/response bytes, repository RPC calls/bytes, changed records, CPU and sampled RSS. RPC calls are not internal SQL query counts; sampled RSS is not peak memory. One sequential observation per operation/size is exploratory evidence, not a median, capacity result or comparative speedup.

Final sequential local observations (milliseconds; single samples):

| SKUs | History | Hydration MB | Hydration ms | Limit edit HTTP ms | Recommendation HTTP ms |
|---:|---|---:|---:|---:|---:|
| 100 | clean | 0.42 | 49 | 94.7 | 64.7 |
| 100 | 5 retained/listing | 0.44 | 44 | 9.6 | 16.8 |
| 500 | clean | 2.11 | 205 | 71.3 | 41.6 |
| 500 | 5 retained/listing | 2.12 | 217 | 27.0 | 37.9 |
| 1000 | clean | 4.22 | 428 | 54.2 | 28.0 |
| 1000 | 5 retained/listing | 4.23 | 422 | 15.3 | 23.3 |
| 5000 | clean | 21.13 | 2349 | 34.3 | 24.8 |
| 5000 | 5 retained/listing | 21.15 | 2005 | 28.0 | 56.2 |

Hydration is the direct snapshot RPC plus fixture-workspace assembly, with JSON size computed afterward; it is not an HTTP or managed workspace-load timing. Action timings include local Express HTTP, JSON response read and real repositories. Every measured action used three repository RPC calls, a 208/213-byte request, and one/two changed records respectively; header/version/receipt/audit writes are additional transactional work.

The recorded 5,000-SKU workload returns a 350-byte price-limit receipt and a 2,245-byte recommendation receipt. Initial current-state hydration remains approximately 21 MB (decimal), taking seconds locally. Snapshot limits are 10,000 records per current collection/listing map and 32 MiB total. It intentionally excludes retained history, but is not a paginated catalog architecture. Large histories can reach the scoped decision cap and safely require a narrower selection.

These measurements exclude managed Auth, PostgREST, cloud network, full `createApp` middleware, production data, Amazon throttling and repricing throughput. Native lock checks do not establish production concurrency capacity. Installed inactive-tenant trigger overhead remains unqualified. Complete application/cloud performance and exact managed-version qualification remain outstanding.

## Changed implementation files

- Contracts and financial engine: `src/domain/automation-v3.ts`, `src/domain/types.ts`, `src/domain/automation-types.ts`, `server/automation-engine.ts`.
- Authority, APIs and persistence: `server/automation-authority.ts`, `server/automation-v3-actions.ts`, `server/supabase.ts`, `server/live.ts`, `server/listing-protection.ts` plus the migration/rollback above.
- UI: `src/api.ts`, `src/context.tsx`, `src/useAutomationHistory.ts`, `src/pages/AutomationWorkspace.tsx`, existing RepricerFinancialReview/RepricerProducts/Shared, and new AutomationHistory/NormalizedListingInspection/ObservationHistory components.
- New automation authority/actions/application/client/hydration/safety/transport suites, application fixture and normalized browser suite; strengthened R1 browser assertions. Existing regression suites retained.
- Portable native/benchmark/built-smoke helpers, machine reports, handoff/test-results/engineering guide, and compatible dependency security patches in `package-lock.json`.

## Acceptance and next boundary

**Overall acceptance is partial.** Local application and critical-action functionality is implemented and passes the stated isolated checks. Managed-session/PostgREST qualification, normalized full-application/cloud performance and inactive-input-trigger overhead have not been established. No production acceptance is claimed. The absence of those measurements is not a deployment permission request.

The implementation is a local development integration, not production acceptance or all of R3. Final acceptance must distinguish locally verified functionality from the managed-Auth/full-application/cloud qualifications above. Do not advance to R3.3 or enable R3 as a consequence of this report alone. R3.3 durable recommendation jobs, leases, fencing, retries, checkpoints, dead letters and cancellation remain unimplemented. Production activation still needs separate authorization, current recoverable backup/restore, exact-version compatibility and rollout/rollback review.

## Implementation commits

- `489b0c9` — financial revision continuity.
- `3bb513c` — normalized critical persistence, safety context and migration.
- `cde9fcc` — authority-aware hydration/protection and APIs.
- `725f353` — compact UI saves, cursor histories and conflict recovery.
- `a00ac82` — dependency security patches.

The subsequent evidence commit contains the portable qualification sources, final reports and handoff. Resolve its hash from Git history; it cannot embed its own hash.
