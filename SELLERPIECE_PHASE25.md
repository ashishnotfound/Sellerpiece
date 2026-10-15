# SellerPiece Phase 2.5 — implemented and verified scope

15 October 2026. Existing project: `reyo-image-host` (`owrztiubkhgfnsyiczzi`). No database reset, user deletion, deployment, production schedule, inference charge or live Amazon write occurred.

## Local-first bulk workflow

Open **Local Bulk Builder**. CSV/XLSX/JSON import runs in a dedicated browser worker, with archive expansion, formula, cell, row and file limits. Confirm mapping before applying it. Editing, selection, filtering, sorting, fill-down, value presets, family drafting, preliminary validation and bounded undo/redo stay in browser memory. IndexedDB autosaves are keyed by the server-verified user/workspace; session changes clear the visible editor and trigger verification. Restore, delete, export and origin-storage estimates are available. Local drafts may be evicted by the browser: export important work. Local storage errors preserve an exportable in-memory draft.

Cloud backup is explicit, limited to a 3 MiB snapshot, and strips browser history and remote submission state. Final validation sends that snapshot to the existing authorized server path. The backend regenerates identity/state, checks owned definitions and writer membership, revalidates official schemas and protections, then uses the existing durable workflow. Local validation never authorizes publication. The existing **Bulk Jobs** server workflow remains supported.

Local draft isolation is an application boundary, not encryption against someone with access to the same operating-system/browser profile. IndexedDB snapshots and five-step history still use bounded whole-document copies; larger or numerous drafts need further profiling. Worker parsing increases the downloadable worker bundle (about 1.16 MB uncompressed). The current maximum is 5,000 rows; the measured browser acceptance workload is 1,000 rows.

## Measured resource evidence

One local Chromium run against isolated fixture services:

| Measurement | Result |
| --- | --- |
| Local workbook rows | 1,000 |
| Local import to ready status | 979 ms |
| Cell edit to observed local-save state | 1,066 ms |
| Bulk-edit mutation HTTP requests across import/mapping/edit/undo/redo/reload/export | 0 |
| Renderer heap before / after editing | 13,593,104 / 48,035,172 bytes |
| Renderer task duration before / after | 0.000308 / 1.629856 seconds |
| Serialized IndexedDB draft document | 1,269,260 bytes |
| Browser-reported origin usage | 163,840 bytes |
| Compatibility cloud workflow import / final validation | 2,032 / 2,988 ms |
| Compatibility cloud editing mutation requests before validation | 5 |

These are observations, not a throughput guarantee or an equal-workload speedup claim. The cloud test additionally performs autofill and family creation. At least its import, mapping and cell save require server mutations; the corresponding local actions make none. The cloud request recorder observed 972 bytes of JSON editing bodies, **excluding multipart upload data** unavailable through that recorder. Do not interpret 972 bytes as total traffic. Browser origin usage can be compressed/estimated and differs from serialized document size. Renderer CDP heap/task metrics exclude the worker and do not measure peak total memory. No production database CPU or exact SQL-row-write reduction was measured. Authentication/context and operational telemetry can still create backend requests/writes; the zero applies to bulk editing mutations only.

Evidence: `reports/listing-phase25-performance.json`; reproducible tests `tests/e2e/local-bulk.spec.ts` and `tests/e2e/bulk-listings.spec.ts`. Draft restore after refresh, undo/redo, storage failure/export and workspace switching passed. No synthetic test product was sent to Amazon.

## Serverless and admin capabilities

See [SERVERLESS_READINESS.md](SERVERLESS_READINESS.md) for authenticated bounded dispatch, durable validation cursors, crash/lease recovery, undeployed Vercel/Edge/Cron configuration, catalog watermarks, supported payload sizes and daemon-only work. Concurrent identical workspace reads coalesce while in flight; no cross-tenant result cache is introduced. Broad financial history aggregation and long financial/Ads sync remain scaling work; financial calculations were preserved.

See [PLATFORM_ADMIN.md](PLATFORM_ADMIN.md) for `/admin`, verified UUID ownership, active-session checks, mandatory Supabase MFA, private metadata APIs, provider encryption, consent controls, actual operational metrics, paginated directories/logs, reports/audits and retention previews. The requested owner is bound. Real owner authenticator enrollment is still required before privileged use. Visitor analytics stays disabled. No AI provider credentials, billing integration or real provider connection test is claimed.

## Applied additive migrations

| Migration | Purpose |
| --- | --- |
| 20261015124032_platform_operations_foundation | Private dispatcher health and service-only eligible-job/heartbeat RPCs |
| 20261015124706_catalog_sync_watermarks | Tenant-isolated seller/market synchronization cursors |
| 20261015125158_platform_admin_control_center | Seven private admin/telemetry/configuration/audit/export tables and service-only RPCs |

All 21 ordered migrations passed the embedded PostgreSQL suite. Actual cloud admin datasets and retention preview were queried successfully without returning seller payloads into the handoff. Direct authenticated reporting and anonymous provider-secret function grants are absent. Existing seller RLS regressions passed. The pre-existing Supabase advisor warning remains: [leaked-password protection disabled](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Two informational private-table/no-policy notices concern existing credentials/oauth_states tables, which intentionally deny browser access; the seven new private tables have service-only policies.

## Validation and remaining acceptance

208 unit/API/database checks in 34 files passed. The full 34-browser-test run passed, followed by the additional admin operational-view browser test. Build, lint, type checking and built-asset smoke passed. The smoke checks anonymous listing, bulk, local-context and admin denial; optional visitor collection is disabled. Existing financial error-boundary testing deliberately emits a console error for invalid data; its recovery test passed. Snapshot tolerances were not changed. Tests use isolated fixtures or rollback-safe/metadata-only cloud probes, not live Amazon execution.

Real MFA enrollment, production hosting, scheduled dispatch, long-running resumable sync, live Amazon authorization/acceptance, provider credentials/usage, full worker memory peaks and automatic retention execution remain unverified or intentionally inactive. The Node daemon must remain available for feed submission and long financial/Ads synchronization. This is serverless preparation, not certification that every existing operation can run on Edge.

## Commits and next priorities

- `35986f9`: local-first editor, shared validation, scoped IndexedDB, explicit cloud snapshot.
- `1625f23`: bounded dispatcher/checkpoints, hosting preparation and catalog read optimization.
- `041ef74`: UUID/MFA-protected administration, private telemetry/provider configuration/reports.
- The following verification/documentation commit records final Phase 2.5 evidence.

Before Phase 3, enroll the owner's authenticator and independently verify any deployment/scheduler. Then implement licensed research contracts with provenance/freshness, resumable background sync and paginated financial aggregates while preserving the canonical financial engine. Obtain Amazon developer/seller authorization before live PTD/preview/feed acceptance. Implement AI routing and quota enforcement only as part of the separately scoped full inference engine. Keep V2 visual redesign deferred.
