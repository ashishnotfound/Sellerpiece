# SellerPiece engineering remediation

**Branch** `codex/engineering-remediation`
**Scope** Local application integration, synthetic qualification, and preparation for separately approved infrastructure work.

## Source decision

The common ancestor of R5 `4ed8fcb44ca651aaa65fc2ae72c2e76b415374b4` and Founder `f45e9fa0ba2aabd02114de1b99d13c9c21ce1094` is `be5ce1dd5855de53df7758ecb516c975ab3cbb9f`. The two tips differ across 91 files. Founder is the integration base because it carries the two pending SQL migrations, FIN-01 cost and report behavior, bounded Amazon pagination, bulk worker actor checks, private media work, logout repair and recovery documentation. An isolated Git worktree preserves both original branches and their untracked files.

| R5 delta after the common ancestor | Resolution |
| --- | --- |
| Paused R4 Amazon read discovery after unrelated job records | Carried over the private endpoint, caller and HTTP/browser/SQL coverage from `4ed8fcb`. The Founder database test conflict was resolved by keeping both the import rediscovery test and the Storage policy test. |
| Product analytics single-ledger calculation | Integrated `eeeaa65` while retaining Founder’s missing COGS and reviewed-zero semantics. Product rows and summary now share FIN-01 completeness calculation. |
| ESLint dependency remediation | Integrated `3e2ddd6` package and lock changes. |
| Bulk repricer controls during saves | Integrated the input guard and regression from `0f986a8`. |
| Precision branding, styling, dashboard layout and amended visual baselines | Left on the existing R5 branch per the separate UI prototype workstream. Founder’s appearance and baseline snapshots stay in use. R5’s report-export race was closed as unconfirmed and supplied no runtime patch. |

## Repairs

| Item | Root cause and implementation | Qualification boundary |
| --- | --- | --- |
| Workspace cap | Every full page was treated as proof of overflow. `server/supabase.ts` now uses at most 10 full pages plus a one-row probe, returning 10,000 rows and rejecting a real 10,001st. Each query is tenant-scoped and uses the existing deterministic tie-breaks. | Supabase JavaScript request regression at 9,999, 10,000 and 10,001, including repeated financial IDs across a page boundary. The broad workspace still refuses datasets above its explicit interactive cap. |
| Records cursors | Offset endpoints repeatedly requested an exact total and navigated by row position. `server/records-pagination.ts` and `server/live.ts` support opt-in `?cursor=&limit=50`, then follow `nextCursor`. The cursor is scoped to the authenticated tenant, table, market and date filters. PK order and one-row lookahead keep pages deterministic without requesting an exact count. Coordinate values are quoted using PostgREST’s filter grammar. | HTTP regressions cover cursor and original numbered modes, scope rejection, escaping and request shape. The endpoint represents a moving dataset under concurrent inserts or deletes. Existing numbered clients retain the old contract. [PostgREST filter grammar](https://docs.postgrest.org/en/stable/references/api/url_grammar.html) |
| Workspace hydration | `/analytics/summary` previously loaded reports, credentials, campaigns, dismissals and other data that calculations do not use. `loadFinancialWorkspace` reads only products, orders, the financial-window RPC, expenses and relevant cost columns. It uses the exact requested period. The full workspace retains its comparison window and shares that loader, projecting application payloads and selecting only raw-import provenance and unmapped fields. | Scoped tenant query regression requires exactly the five data sources and preserves reviewed zero. The complete authenticated workspace remains a compatibility response. Migrating the current dashboard and order screens to larger-scale scoped contracts remains open. |
| Profit preparation | Product analytics repeated ledger preparation, and Founder FIN-01 scanned cost history and sale events repeatedly in hot loops. `src/domain/finance.ts` partitions a prepared ledger, indexes sales and effective-date costs, and calculates missing-cost chart days in one order pass. Unreviewed newer zero remains unknown even when an older positive cost exists. | Product parity, FIN-01, chart/report, refund, cashflow and synthetic workload checks. No real seller’s financials were read. |
| Legacy startup | A failed queued-to-running transition sat outside the worker’s failure path. The claim in `server/sync.ts` now compares the exact tenant, ID and queued state, requires returned ownership, and can release only a still-queued row on startup failure. Subsequent updates apply only to running jobs. | Three regressions cover release/retry after pre-claim failure, a late claimant, and a committed claim with a lost response. Legacy jobs interrupted after entering running still need operator reconciliation. Those jobs can contain partial marketplace imports. The code does not retry them on a timer or mark them complete. R4 private reads continue to use their existing durable lease/cursor system. |
| Private listing media | The pending policy migration previously wrote managed Storage metadata directly. The policy now verifies a private bucket created through the Storage API before it installs the existing least-privilege reads. The setup helper requires an exact known origin and an explicit `--dev-b` switch for Dev B. | Synthetic DB tests exercise missing prerequisite, browser role isolation, revoked session, and absence of signing/list rights. The managed Storage HTTP service was not called. |

## Approval-gated infrastructure procedure

1. Recover the exact hosted build and verify its target, deployed migration history and role grants. Export the identified Dev B database to an encrypted, separately restorable archive, and preserve Auth customizations, settings, and actual Storage bytes with their own recovery procedures. Rehearse against an independent local test database before using any hosted environment.
2. After approval, use the environment-scoped service credential already held by the operator and run `npx tsx scripts/setup-listing-media.ts --dev-b` against the exact Dev B origin. Verify the bucket is private with PNG/JPEG restrictions and a 5 MiB cap. Apply only the reviewed local `20261119182700_listing_media_bucket.sql` policy after this precondition. Verify synthetic uploads/downloads, unauthorized list/sign denial, member revocation and cleanup. For access rollback, revert the application feature and remove the named policy if the preflight snapshot confirms it was absent. Keep bucket and bytes for data recovery.
3. Qualify `20261120130000_fin01_cost_provenance.sql` against the same restored version. Record pre/post effective date counts, reviewed-zero fields and revision history, cross-tenant/role grants, actual-vs-estimate matching and the R4 SQL importer’s zero behavior. Apply it before enabling reviewed-zero writes. Older schemas remain readable with unknown-zero semantics. Roll back the application first and retain the additive columns and audit records. Use a separately approved point-in-time or isolated backup reconciliation only if a database reversal is necessary.
4. Generate public schema types from the isolated migrated Supabase stack with a pinned supported CLI using `supabase gen types typescript --local --schema public`. Review the output against the RPC signatures and selected fields before typing callers. Keep management-only schema types server-side and validate JSON domain values at ingress. Automatic type generation from a wire-compatible managed Supabase stack remains unverified in this worktree. [Supabase type generation](https://supabase.com/docs/guides/api/rest/generating-types)
5. Keep provider-write and background dispatch gates disabled pending qualification. For a persistent legacy job already in `running`, confirm the original executor stopped, inventory partial writes by tenant/provider/window and reconcile stable source keys before authorizing a new import. The durable worker rollout must demonstrate bounded leases, renewal, atomic checkpoint/write fencing, idempotent retries and a termination/restart drill. Do not replace this with a global expiry of running jobs.
6. Before any rollout, establish visibility for route latency and 413/429/5xx counts, stalled jobs by age and state, record-page response size, missing-cost warnings, and provider retry rate. Use aggregate counts, durations and status codes in operational logs. Confirm existing app telemetry delivery and owner/admission denial on the exact Preview alias.

The former SellerPiece project `gzzqfjcjizygacccevta` remains open pending owner-visible project, service and backup information or authorized access. No new historical search or cloud operation was performed for this remediation. [Infrastructure audit](SUPABASE_INFRASTRUCTURE_AUDIT.md)

## Local scalability evidence

Medians in milliseconds from five warmed serial samples, with 100 rows per page. Direct SQL used PGlite, an embedded PostgreSQL 18.6 engine. HTTP exercised SellerPiece’s Express records route over localhost with a synthetic Auth/PostgREST adapter backed by PGlite. The SQL cursor column measures an index tuple seek. HTTP cursor timings include the route’s filter and response handling. Managed database plans, network, concurrency and browser rendering require separate qualification.

| Synthetic order rows | Exact SQL count | Deep SQL offset / tuple seek | First HTTP offset / cursor | Deep HTTP offset / cursor | Shared finance computation |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 1.05 | 3.53 / 2.51 | 24.38 / 16.53 | 18.17 / 17.12 | 6.54 |
| 10,000 | 2.39 | 5.58 / 2.57 | 19.73 / 15.02 | 19.76 / 18.27 | 70.51 |
| 50,000 | 9.64 | 50.05 / 2.37 | 36.39 / 17.57 | 80.27 / 19.06 | 314.58 |
| 100,000 | 15.40 | 94.43 / 2.01 | 49.81 / 12.38 | 118.77 / 12.13 | 656.49 |
| 1,000,000 | 175.26 | 1,163.08 / 2.44 | 436.37 / 10.60 | 1,331.31 / 12.37 | Outside this computation run |

At one million rows, the deep cursor response contained 24,037 bytes. Maximum sampled RSS was 1,186 MiB for the process including the embedded database and synthetic data. Finance uses two ledger events per synthetic order and up to 10,000 products. The initial trial encountered a localhost Windows connection reset at one million rows. The completed run closed HTTP connections between measurements. [Harness](../benchmarks/engineering-scale.ts) · [Recorded measurements](../reports/engineering-scale.json)

## Native migration check

The ordered SQL ledger also ran against a dedicated loopback PostgreSQL 17.12 cluster with synthetic Auth and Storage table fixtures. It preserved an older unreviewed zero, recorded a reviewed-zero update and its prior value, denied authenticated reads of revision history, and installed the listing-media policy after synthetic bucket provisioning. The check rolled back its test rows. The managed service, hosted roles and any production data were outside this local qualification.

## Resumed frontend and recovery work

- The new authenticated workspace bootstrap returns only membership and identity context. Independent cursor collections supply order and ledger details, catalog and inventory, expenses, and settlements. The typed finance endpoints return reconciled totals, daily trends and scoped product results. Existing UI boot and API consumers retain their prior contracts. [Frontend contract](FRONTEND_INTEGRATION_CONTRACT.md)
- The scoped product route now paginates the catalog first and restricts the four dependent reads by selected product IDs. Report totals hide profit when lines lack a verified cost. Older cost-history schemas remain readable and leave unreviewed zeros unknown. The embedded PostgREST adapter now translates the actual raw-import aliases and verifies that only provenance and unmapped data reach hydration.
- The pending `20261207090000_reconcile_legacy_sync_job.sql` migration provides a service-role-only terminalization for a specific halted and reconciled legacy job. It requires an approved active writer, an explicit operator attestation and the exact original start time. The update compares state and tenant, excludes durable imports, and writes an audit record atomically. Replaying the request returns false. No operator command calls Amazon, resubmits the job, or changes provider gates.
- The dependency audit now reports zero critical and high entries. Six moderate package entries remain under the ExcelJS glob path. [Dependency review](DEPENDENCY_SECURITY.md)

### Updated scale run

The updated benchmark includes full synthetic order fields and the new typed response. At one million orders, authenticated bootstrap took **4.72 ms** median and returned **148 bytes**. A deep 100-row frontend order page took **9.96 ms** and returned **13,984 bytes**. The existing cursor on the same dataset took **10.10 ms** and returned **33,137 bytes**. The legacy offset page took **1,494.69 ms**. Direct SQL tuple seek took **1.94 ms** and SQL offset took **1,310.92 ms**. Five warmed serial samples used the real Express routes and an embedded PostgreSQL gateway adapter. The all-in sampled RSS reached 1,588.2 MiB. The browser, managed network, production planner, concurrent tenancy, and million-row financial aggregation are separate qualification steps. [Both benchmark runs](../reports/engineering-scale.json)

### Legacy job operating procedure

Verify the original legacy process is stopped, preserve the historical job and enumerate potentially committed outputs before releasing the active-job slot. Reconcile imports by stable source identity and currency. A separately approved operator may then call the pending RPC with the verified tenant, exact job ID and original `started_at`, authorized actor ID and disposition `confirmed_stopped_and_reconciled`. A false receipt requires reading the latest state again. Use the existing R4 checkpoint workflow for resumable imports. A future automated worker must own each committed page under a durable fence.

PGlite qualification covered mismatched timestamps, invalid actors, browser grant denial, resumable-job protection, one-time release, and transaction rollback when audit insertion fails. Two concurrent service-role calls on isolated PostgreSQL 17.12 returned one true and one false. The job ended in `failed` with `legacy_sync_reconciled` and exactly one audit entry. The local instance was stopped.

If an approved deployment needs to withdraw this capability, revoke the service-role execute grant for `public.reconcile_legacy_sync_job(uuid,uuid,timestamptz,uuid,text)`. Preserve terminal job rows and audit entries. Returning a job to `running` would recreate the blocked state without establishing an owner for it.
