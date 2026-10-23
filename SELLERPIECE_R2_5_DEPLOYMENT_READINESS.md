# SellerPiece R2.5 — database deployment qualification

23 October 2026. Starting commit `fc4915b922d515d92f8a464364cac7afc1351bf7`.

## Assessment

The exact R2 function migration is **qualified within the tested isolated scope**. Production deployment remains **blocked pending separate explicit authorization, a current verified production backup and production-version staging preflight**. No core function, production user, business record or migration history was modified. This report does not authorize deployment.

## What R2 changed

`20261022121225_automation_projection_batching.sql` replaces only `save_automation_state`: set-based projection inserts, last-editable/first-historical duplicate semantics, and conditional updates avoiding unchanged heap rewrites. Canonical JSON, owner/admin authorization, service-only privilege, row lock, CAS, audit transaction and existing pruning trigger remain. Missing revisions reject explicitly. R2 does not normalize canonical state or reduce full-state API transfers.

Core migration history was independently read again: 24 deployed migrations, no R2 application migration. The working tree started at the requested baseline; unrelated untracked skill files were preserved.

## Compatibility and staging evidence

- `tests/r25-qualification.test.ts` installs all 24 existing migrations and the exact R2 migration in embedded PostgreSQL. It snapshots **every public table**, uses real synthetic R1 financial models, historical models, protection rules, profiles, assignments, competitor observations, approvals, populated products/orders and retained price/execution events. It exercises 5,000 assignments, stale CAS, malformed-write atomic rollback, viewer denial, admin success, rollback and reapplication.
- A pre-migration physical embedded-database backup is restored into a separate instance and its complete public-table snapshot compared before proceeding. This verifies an isolated backup, not a production backup.
- Actual development PostgreSQL in `cciccdynztlmujiudkcu`, private schema `sellerpiece_r25_v2`, uses schema-remapped copies of the three directly relevant migrations. Synthetic `users` replace managed Auth foreign keys; actual PostgreSQL roles and `auth.uid()` RLS predicates are exercised. No real user, credential or financial record was copied. The earlier v1 schema remains retained; final evidence uses v2 with populated histories.
- Two simultaneously dispatched cloud requests started from revision 2: one save committed and the other rejected its stale version; persisted revision 3 and audit count matched one effect. MCP dispatch does not prove overlapping transactions. Separately, the native PostgreSQL qualification records an actual competing writer waiting on a lock, then rejecting its stale version; see `reports/r3-native-qualification.json` and `scripts/verify-r3-native.ts`.
- Malformed projection validation requires the starting revision and the actual null-ID constraint error; it cannot pass merely by encountering stale CAS. Foreign writer and client-role privileged calls reject, and the complete snapshot remains unchanged after rejected writes.
- Two independent synthetic users each see exactly their own populated product row and cannot see the other seller's row. Anonymous/authenticated roles cannot execute the privileged save.
- After the 5,000-assignment save, persisted canonical assignments number 5,000 while historical legacy projection assignments number 5,002. This is existing retained-assignment behavior, not an unnoticed mismatch or a claim that every projection is an exact live subset.

Machine evidence: `reports/r25-cloud-qualification.json`, `reports/r25-backup-restore.json`; reproducible setup generator `scripts/prepare-r25-stage.ts`, cloud checks `benchmarks/r25/qualification.sql`.

## Backup and rollback verification

The pre-migration cloud staging export contains 32 independently inventoried tables / 20 rows, including nonempty products, orders, price history, repricing events, execution logs and approvals. Editable and immutable financial models/protections remain in canonical JSON. It is stored outside Supabase at `.testdata/r25-cloud-pre-migration.json` (ignored, synthetic only). Its checksum/size are recorded in the restore report; schema is reproducible from `benchmarks/r25/setup.generated.sql`.

`scripts/verify-r25-backup.ts` restores every exported table into a separate embedded database, compares against an independent schema inventory, and verifies exact rows with UTC timestamp representation. A deliberately removed table is rejected. This is not a backup of managed Supabase infrastructure, production Auth or Storage.

The remapped, otherwise unchanged rollback file was applied to actual development PostgreSQL. **All 32 table snapshots remained identical.** A subsequent original-function save succeeded; reapplying R2 and saving again succeeded. Final persisted revision 6, six audit entries and 5,002 assignment projections were inspected; the other 29 tables and all other canonical fields remained unchanged. Local all-migration tests additionally verify physical backup restoration and populated historical records throughout rollback/recovery.

Built-in adversarial review found empty-fixture, incomplete-inventory and malformed-error assertion gaps. These were strengthened before the final cloud repeat; the follow-up review found no remaining concrete issue within the declared isolation scope. No external CLI review or paid AI call was used.

## Deployment procedure — requires separate authorization

1. Confirm immutable core project `owrztiubkhgfnsyiczzi`, owner organization `mtfbolnxgpzcckgsfucs`, current PostgreSQL build, migration history and exact current function/trigger/grant definitions. Check for new migrations or R3 activation guards; do not overwrite a newer contract. Re-run staging against the production PostgreSQL major/build and current policy definitions when possible. Current cloud laboratory is 17.11; production was 17.6.
2. Capture a recoverable **current production** backup using supported Supabase/database tooling, securely outside the project. Include application/private schemas, data, function definitions, triggers, grants, RLS, migration history, and supported managed Auth/config/Storage exports as applicable. Record row counts, timestamps, checksums and known managed-infrastructure limitations without logging credentials. Verify restoration into an isolated authorized environment, including representative seller/profile/model/history/protection/audit records. Stop if export/restoration is incomplete.
3. Record baseline save latency/errors, database connections/locks, tenant revisions, representative canonical/projection/history checksums and healthy authentication/read-only module checks. Identify an operator, quiet rollout window and immediate rollback path. Drain competing synthetic qualification work; do not change Amazon permissions or start workers.
4. Apply only `supabase/migrations/20261022121225_automation_projection_batching.sql` through the approved migration mechanism after explicit production authorization. Set finite lock/statement timeouts in the deployment session. If lock acquisition times out, abort and reschedule; do not remove safeguards or retry indefinitely. No table reset, user deletion or data copy is required.
5. Inspect deployed function/grants and existing pruning trigger. Use an explicitly authorized synthetic tenant for a successful save, stale concurrent save, viewer/foreign rejection and malformed transaction rollback. Independently inspect canonical revisions, projections, immutable history and audit effects. Check authentication and read-only listing/PPC/financial pages without marketplace calls.
6. Monitor p50/p95/p99 save latency, conflict/error rates, locks, connection pressure, CPU/IO/WAL when available and historical consistency across representative workload sizes. Development medians are not production thresholds. Define concrete alert thresholds from the preflight production baseline; no production SLA is established by these experiments.
7. **Rollback triggers:** unexpected missing/changed historical rows, any cross-tenant exposure, wrong CAS/audit effects, authorization/grant changes, sustained latency/error/lock regression beyond the approved baseline window, or inconsistent projection/canonical data. Stop new automation mutations, retain evidence and restore only `supabase/rollback/automation_projection_batching.sql` after checking for later function/guard compatibility. It changes functions only and does not remove seller records.
8. After rollback, independently compare the same records/checkpoints and perform one authorized original-style save. Reconcile any uncertainty before reopening writes. Do not reset a project or restore over unrelated/new production records without a separate reviewed recovery plan.

## Remaining risks and limits

No production backup or deployment is claimed. Cloud stage mirrors relevant function/table constraints, not the complete production Auth/session platform or exact PostgreSQL build; all 24 application migrations were separately tested locally. Production traffic, cloud REST percentiles and regional outages remain unverified. Large canonical JSON transfers and retained histories remain R3's target. R2 rollback must be reevaluated if a later phase changes persistence ownership; never silently undo an activation guard.

Financial formulas, seven strategies, protected listings, emergency stop, manual approvals, tenant isolation and all Amazon write/publishing gates remain unchanged. AI remains optional and no paid operation occurred.


## Follow-up qualification evidence — 23 October 2026

`reports/r3-native-qualification.json` and `scripts/verify-r3-native.ts` now record real PostgreSQL lock waits for competing saves, an independent native pg_dump restore with every public table compared, exact function rollback/reapply and subsequent saves. This supplements the cloud CAS outcome; simultaneous MCP dispatch alone did not establish overlapping cloud transactions. Native managed Auth remains synthetic. The loopback runtime was stopped after testing.

`reports/r25-cloud-reproduction.json` retains 48 current actual development SQL samples across 100/500/1,000/5,000 listings, original/retained data and alternating modes. Each call rolls back to preserve lab records. At 5,000, unchanged SQL measured 1,547.498 → 698.300 ms (54.9%) for comparable-original and 3,858.590 → 2,547.379 ms (34.0%) for retained data. These do not exactly reproduce the historical 43–51% range; all samples are retained. They exclude commit durability, application HTTP and repricing calculations. Local HTTP reproduction and the new bounded-edit harness are distinct evidence.

The later full regression run passed 366 automated checks, 54 browser checks, build/TypeScript/lint, dependency audit (zero known vulnerabilities) and built-app smoke. This does not authorize core deployment or qualify incomplete R3 application activation. See TEST_RESULTS.md and reports/r3-verification.json.
