# SellerPiece Phase 2 — bulk listing workflow

15 October 2026. Extends E:/sellerboard; the existing application shell and financial, inventory, repricer, PPC, reports and authentication contracts are preserved. Open **Listings → Bulk Jobs**. Live Amazon writes and developer authorization remain disabled.

## Seller workflow

1. Import a single-sheet XLSX, comma-delimited UTF-8 CSV or SellerPiece listing JSON export. Choose India or US explicitly. Maximum 8 MiB, 5,000 product rows, 200 columns and 20,000 characters per cell. The 1,000-row flow is covered by an actual browser test.
2. Open Mapping. Confirm metadata mappings and select a previously retrieved, workspace-owned Amazon Product Type Definition for attribute mappings. Obtain actual definitions through the Phase 1 Create Listing workflow; this requires authorized seller credentials. Without them, imports and edits work but Amazon readiness remains unresolved.
3. Map scalar values to schema-derived paths, or use JSON for complete/complex/repeatable attributes. Array paths expose the first item; use complete JSON arrays for repeated attributes. Suggestions are deterministic column-name matches, unconfirmed by default. Saved templates also require review before reuse. No AI suggestions or invented compliance facts are supplied.
4. Edit Rows. The server returns 50 rows per page. Search/filter/sort, select across pages, show/hide columns, paste tab-separated metadata values, save grid edits and inspect row issues/provenance. Unsaved edits disable page/tab changes and prompt before leaving the page. Undo/redo retains five complete edit checkpoints. Optimistic revisions reject concurrent stale saves.
5. Autofill applies explicit values to all rows when no selection exists, or the selected rows otherwise. Fill empty fields only, explicitly confirm overwrite, replace text, or fill down from the first selected row. Save/load attribute presets or copy attributes from an owned Listing Manager draft. All attribute destinations must exist in each row’s schema; values remain subject to full validation.
6. Select a parent and children and open Variations. Enter the parent SKU, exact schema-supported theme and actual dimension paths. Assembly only works when the retrieved schema exposes the relationship fields. Parentage/theme/parent SKU must agree with the payload; children must have filled, distinct dimension values. Orphans, duplicate parents/SKUs, mismatched markets/types and invalid themes fail validation. Manually mapped families require dimension selection through this review step.
7. Validate in Review. Current PTDs, metadata, mappings, conditional requirements, UTF-8 limits, duplicate SKUs, family semantics and canonical protected-listing checks run on the server. Missing definitions never produce a ready result. Schema validation is cached per actual definition object, without coercing or inventing facts.
8. Download the source worksheet, SellerPiece draft JSON, current row error CSV, valid-row CSV or JSON feed preview. CSV exports neutralize spreadsheet formula prefixes. Feed generation requires every row to pass validation, one seller identity and the official Amazon feed envelope schema. Existing imported listings cannot be exported as new-SKU replacement feeds. Exports never send a feed to Amazon.
9. Submit only after independent Amazon authorization, server permission gates and explicit **SUBMIT NEW SKUS** confirmation. The installed configuration keeps this unavailable. Jobs shows progress, original file, processing reports, supported resume/reconciliation, cancellation and failed-only review copies.

## Storage, permissions and migrations

Existing project: **reyo-image-host / owrztiubkhgfnsyiczzi**. The additive migrations are:

| Migration | Purpose |
| --- | --- |
| `20261015083503_bulk_listing_jobs` | Four bulk tables, job/file atomic save, templates, CAS revisions, audit events and SKU reservations |
| `20261015085812_bulk_job_actor_history` | Keep the historical actor attached to the account while allowing workspace membership removal; actor index |

`listing_bulk_jobs` stores bounded rows, source values, mapping, provenance, edit checkpoints, worker state, report and generated list summary. `listing_bulk_files` stores original bytes as base64, filename and SHA-256 checksum, outside browser-served paths. `listing_bulk_templates` stores reviewed workspace mappings/presets. `listing_bulk_claims` reserves tenant/market/SKU identities across overlapping submissions. Job JSON is limited to 15 MB at the application boundary/16 MB in Postgres; split complex workbooks if facts plus edit history exceed this bound. Source uploads remain immutable and retained with their job. There is currently no automated retention purge or self-service job deletion; establish a retention policy before general availability. Full source bytes are never returned in list/row pages.

All four tables have RLS with workspace membership reads, explicit grants and no browser writes. Service-only RPCs reuse `private.listing_writer` to verify the current actor’s account, verified email and writer membership on every save/worker claim. Removing membership revokes reads and writes while preserving history. Tenant and actor identities come from existing verified sessions. Original files and templates inherit the same isolation. File parsing runs only after authentication, writer permission and same-origin checks. The public live demo stays read-only. Existing Vite private-file deny rules remain intact.

Production uses Supabase as durable storage. Loopback fixture mode uses an atomic serialized file, with a shared per-path queue inside one process; multi-process fixture writes are unsupported. No new package dependencies were added.

## API

All routes are beneath `/api/bulk-listings`. Mutations require writer permission and expected `revision` except import/template creation. UUIDs, selections, fields, lengths, JSON complexity, marketplace and schema scope are validated.

| Method/path | Behavior |
| --- | --- |
| `POST /import?filename=…&marketplace=IN` | Authenticated binary `application/octet-stream`; parse and retain original atomically; five imports/minute/IP |
| `GET /?page=1` | 25 database-projected job summaries, total count |
| `GET /:id?page=1&q=…&filter=all&sort=row` | One summary, at most 50 rows, filtered count, history reasons/report |
| `GET /definitions` | Latest 100 owned PTDs and actual schema destinations |
| `GET /templates`, `POST /templates` | Workspace mapping and attribute presets; reads capped at 100 |
| `GET /:id/original` | Authenticated original download |
| `POST /:id/mapping` | Confirmed mapping and definition assignment to selected/all rows |
| `POST /:id/edit` | Scoped value edit, replacement or source-row fill-down; overwrite confirmation |
| `POST /:id/paste` | Up to 50 full row edits per request, preserving job marketplace |
| `POST /:id/autofill` | Explicit defaults, approved preset or owned draft attributes with provenance |
| `POST /:id/family` | Reviewed parent/child assembly using supported fields/theme/dimensions |
| `POST /:id/history` | Undo/redo as a new job revision |
| `POST /:id/validate`, `POST /:id/run` | Queue and execute durable validation; polling observes the job |
| `POST /:id/cancel`, `POST /:id/resume` | Cancel unsubmitted work; resume validation or known-feed reads |
| `POST /:id/submit` | Idempotent confirmed new-SKU request; permission/runtime gates enforced |
| `POST /:id/retry-failed` | New reviewable job containing only reconciled failed independent items |
| `GET /:id/export?kind=csv\|json\|errors\|validated\|feed` | Neutralized worksheet/errors/valid rows, draft JSON or validated feed |
| `POST /:id/to-draft` | Copy one row into an independent Phase 1 draft, using existing duplicate-SKU guards |

The general 256 KB JSON mutation limit is unchanged; only the authenticated binary importer accepts 8 MiB. Template, file, data and error responses use no-store headers. No credentials or signed document URLs enter job records, browser responses or logs.

## Workers, submission and recovery

The existing server starts a 15-second polling worker. It processes at most five candidate jobs serially per tick. Multiple production server processes coordinate using optimistic database revisions and lease tokens. Validation gets three attempts after crashes. A 30-minute lease bounds a processing attempt; expired external work goes to `requires_reconciliation`. Leases are checked before durable external intent and final results. Cancellation changes the job revision/token so a stale worker cannot commit.

Queue scans rotate through pages and isolate per-job permission failures so revoked originators do not starve other workspaces. A current writer can explicitly run supported queued work in Jobs. Waiting-for-authorization or preflight-failed requests with no durable submission intent can return to an editable draft through Resume; a new submission then requires fresh confirmation. Any persisted submission intent without a known feed ID remains locked for manual reconciliation.

States: `draft`, `queued`, `processing`, `waiting_authorization`, `completed`, `partially_completed`, `failed`, `cancelled`, `requires_reconciliation`. Completed validation is not publication: submitted/processed counters remain zero until actual provider observations exist. The worker persists across restarts through database state, not an in-memory task queue. A continuously running server is required; this is not a serverless scheduler. Failures remain reviewable, and the dashboard’s manual run/resume routes can service supported recovery.

Before a live new-SKU feed, the worker revalidates current seller-specific PTDs, current writer permissions, seller/market identity, every family and protected SKU/ASIN/enrollment/group/category relationship. Catalog/protection lookups are batched and tenant-scoped. It performs actual nonpersistent Listings validation previews and rejects existing Amazon SKUs. Final protections are fetched again before submission. These preflights can be slow for large batches; the lease fails closed rather than publishing after expiry. Amazon has no atomic create-only feed operation: another external actor could create a SKU after the existence check. Independent live acceptance and a reviewed production rollout are required before enabling any write gates.

The adapter creates a feed document, uploads only to an Amazon-provided HTTPS AWS URL with no redirects, reserves SKUs and commits submission intent **before** the non-idempotent `createFeed` call. That call has no automatic retry. Known feed IDs allow read-only polling and bounded report download/GZIP expansion. Report header seller/feed identity, optional message SKU, message IDs and summary counts must agree. Errors map back to original spreadsheet row numbers, including blank-row gaps. Missing/inconsistent results require reconciliation.

Accepted feeds are not completed feeds; processed messages are not confirmed live/buyable listings. Ambiguous creation responses are never blindly resent. An uncertain job without a feed ID requires operator-assisted reconciliation; automatic discovery/adoption of an unknown feed is not implemented. Failed independent items can be copied into a corrected job. SKU reservations transfer only after a prior actual report marks that SKU failed. Partially accepted variation families require manual family review and are deliberately excluded from automatic retry.

Supported API/schema sources, retrieved 15 October 2026:

- https://developer-docs.amazon/sp-api/docs/submit-a-feed
- https://github.com/amzn/selling-partner-api-models/blob/main/schemas/feeds/listings-feed-schema-v2.json
- https://github.com/amzn/selling-partner-api-models/blob/main/schemas/feeds/listings-feed-processing-report-schema-v2.json
- https://supabase.com/docs/guides/database/postgres/row-level-security

The two official feed schemas are vendored in `docs/reference/`; the original Amazon model repository supplies them under its applicable license. Runtime validation never downloads arbitrary remote references. JSON_LISTINGS_FEED is used; legacy listing XML/flat-file feeds are not generated.

## Boundaries and remaining work

- Live retrieval, feeds, processing reports and confirmed listing availability remain unverified because developer/seller authorization is not independently approved. Both runtime write gates are false. No production Amazon account was contacted or modified by these tests.
- Existing-SKU PATCH/update/replace, deletion and automatic retry of partially accepted families require separate explicit workflows. This phase only prepares guarded new-SKU feeds; it does not expose an unsafe replacement shortcut.
- Original files must contain one plain header row; arbitrary Amazon multi-sheet/instruction-heavy templates, macro workbooks, formatted numeric SKUs, XLS/ODS and regional CSV dialects are unsupported. Normalize compatible Amazon templates or upload one plain worksheet. Format SKUs as text to preserve leading zeros.
- Complex/nested attributes use JSON or schema paths; no universal price/quantity/size mapping is assumed. Media upload/hosting remains Phase 1’s documented limitation.
- AI generation has typed provider/request/job contracts for batching, token/cost limits, cancellation and review. No provider is configured, no generation runs and no cost/success values are invented. Full AI remains Phase 6.
- Validation is offline against cached actual PTDs, with a 24-hour freshness policy. Synthetic tests establish contracts, not Amazon policy acceptance or marketplace-wide schema compatibility.
- Security advisor retains the pre-existing leaked-password protection warning and two informational private deny-by-default notices; no Auth setting was changed. Guidance: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection . Foreign-key indexing issues introduced during development were fixed; unused-index notices do not justify removing safeguards without traffic evidence.

## Verification

The Phase 1 baseline was independently rerun: 168 automated checks and the existing 28 browser tests. Phase 2 extends it with importer, mappings, families, official feed envelopes, report identity/partial failures, source row numbers, crash recovery, concurrency, tenant isolation and membership revocation checks. Browser tests use isolated local synthetic schemas/facts only. A rollback-only cloud test persisted a 1,000-row job through the real service-only RPC and exercised owned-file access, cross-tenant denial, forged writes and denied direct client writes. Every temporary database record was rolled back; no Auth users were created or deleted.

See `reports/listing-phase2-verification.json` and `reports/listing-phase2-performance.json` for measured results. The 100/500/1,000-row benchmark records parse, mapping and validation times plus sampled process RSS/heap and deltas; it is not a peak-memory or production-SLA claim. Browser evidence covers 1,000-row import/mapping/edit/autofill/family/validation/reload/feed/error export, page response, desktop/mobile containment and WCAG AA checks. Original snapshot thresholds and financial calculations remain unchanged.


## Phase 2.5 Local Bulk Builder

A separate Local Bulk Builder keeps import/mapping/editing/families/preliminary checks in a browser worker/RAM with scoped IndexedDB restore/export/delete. Cloud backup and mandatory final validation are explicit; the existing Bulk Jobs flow stays compatible. Bounded validation dispatch checkpoints the durable cursor and retains the same lease/idempotency safeguards. See SELLERPIECE_PHASE25.md for actual 1,000-row measurements and SERVERLESS_READINESS.md for payload/runtime limits. No local result bypasses server protection/schema checks or enables Amazon writes.
