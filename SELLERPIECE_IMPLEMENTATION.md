# SellerPiece research and listings progress

## Phase 3B core workflows — 22 October 2026

Shared-information batches, synchronized grid/detail editing, scoped local image blobs, portable recovery, explicit Mass Submit, per-row durable acceptance and private media are implemented on the existing systems. Optional AI assistance is consented and does not retain unsubmitted draft results in Research/cache. Real controlled 10/50/100/500 browser submissions and server restart/replay tests verify persistence and image association. Live Amazon category/seller cloud acceptance remains a separate unverified milestone. [Phase 3B guide](SELLERPIECE_PHASE3B.md) records working features, limits and evidence.

## Phase 3A delivered — 15 October 2026

Research now supplies reviewed AI keywords/visible observations, persistent tenant libraries, groups/tags/history/export and approved keyword reuse in single/local/cloud drafts. Multi-provider inference uses existing encrypted keys, verified pricing and atomic budgets. Real Groq text/vision diagnostics passed within $0.01; NVIDIA remains blocked on pricing. Regression: 236 automated checks and 37 browser tests passed plus build/lint/built smoke. This completes the requested Phase 3A slice, not the broader licensed marketplace research/processor/launchpad roadmap. See [Phase 3A guide](SELLERPIECE_PHASE3A.md) for explicit allowance requirements and limitations.

## Phase 2 update — 15 October 2026

The bulk listing workflow is now implemented in the existing **Listings → Bulk Jobs** section. It includes secure XLSX/CSV/JSON imports, retained originals, schema-confirmed mapping, paged editing/paste, autofill/presets, undo/redo, variation assembly/validation, persistent leased jobs, guarded JSON feed generation/provider contracts, report identity/error reconciliation and failed-item review. See [SELLERPIECE_BULK_LISTINGS.md](SELLERPIECE_BULK_LISTINGS.md) for API, migration, security, worker and limitation details. The older Phase 1 sections below describe that milestone; Phase 2 supersedes their bulk-workflow/worker/family infrastructure gaps, while the individual Phase 1 publisher retains its conservative family gate.

Two additive migrations installed four RLS tables on the existing project: **48 public application tables / 18 migrations**. A real rollback-only service/RLS test persisted 1,000 rows, exercised owned/cross-workspace access and denied direct/forged writes. All test records were rolled back. No users were created/deleted, no database was reset and no live Amazon requests were sent. Existing-SKU update workflows and partially accepted family retries remain unavailable; authorization and both live write gates remain false.

Current verification: **195 automated checks in 30 files**, the complete **29 browser tests** including the preserved 28-test Phase 1 suite, build, lint and production smoke. Detailed measurements and evidence are in `reports/listing-phase2-verification.json` and `reports/listing-phase2-performance.json`. AI remains a disabled provider contract, with full implementation reserved for Phase 6. Phase 3 research/shared-library work remains next.

## Assessment and implementation sequence

The architecture assessment, feature-gap matrix, official API/data sources, database plan, six-phase roadmap, threat model and acceptance strategy are in [tasks/plan.md](tasks/plan.md). [tasks/todo.md](tasks/todo.md) records delivery and remaining milestones. This work extends the existing E:/sellerboard application; it does not rebrand its infrastructure or replace the financial system.

## Delivered: Phase 1 draft workflow

Open **Listings → Listing Manager** or **Create Listing** in the existing sidebar. A seller can create a draft, choose India or the US, record SKU/product type/ASIN/parent references, write factual copy, keep supplied keywords and provenance notes, organize image references, save, reload, duplicate, archive/restore, inspect history and export JSON. Search and pagination operate on persisted draft records; live reads are scoped and paginated on the server. Duplicate drafts clear the SKU to avoid accidental reuse. Stale saves fail rather than overwriting another editor's revision.

The editor offers Details, Copy, Attributes, Review and History. Manual copy tracks Unicode character and UTF-8 byte counts without claiming a universal Amazon limit. No AI facts, search volumes, ranks, sales estimates or opportunity scores are generated. The supplied keywords are unmeasured seller inputs. The reference image list supports main-image ordering and removal; it is not a claim that Amazon accepted an image.

When a verified seller connection exists, the backend requests the actual seller/market/product-type Product Type Definition. The downloaded schema must come from an HTTPS AWS endpoint supplied by Amazon, pass its MD5 checksum and remain within download/time limits. Signed download URLs are not persisted or returned. Definitions retain provider, marketplace, seller, version, checksum and collection time. A 24-hour freshness policy blocks reliance on stale requirements.

The Attributes view is generated from retrieved schema properties and shows unconditional requirements; optional and conditional fields are distinguished from unconditional ones. Advanced attribute values currently use JSON editors. Full conditional requirements are evaluated by the server, not guessed by the form. Ajv's JSON Schema 2019-09 engine includes Amazon's byte-length and selector-based uniqueness vocabulary. Unknown schema keywords/references fail closed; attributes are not coerced, defaulted or invented. Without an actual definition, validation clearly reports unavailable Amazon requirements and never marks the draft ready.

New-product and existing-ASIN offer requests have separate requirements modes. Offer attributes must agree with the selected ASIN. Parent/child families may be drafted, but variation publishing is explicitly blocked until Phase 2 implements family semantics. Seller-owned import uses a tenant-authorized Listings Items read into a draft; it does not change Amazon. Existing Amazon SKUs cannot be fully replaced through this Phase 1 publisher.

## Database and API

Applied to **reyo-image-host / owrztiubkhgfnsyiczzi**:

| Migration                                        | Purpose                                                                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| 20261015072721_listing_draft_infrastructure      | Four tenant-scoped listing tables, revisions, service-only save/submission RPCs and RLS  |
| 20261015075102_listing_submission_revision_guard | Unique persistent submission per immutable draft revision and definition-reference index |

The project now has **44 public application tables / 16 migrations**. `listing_drafts` stores independently revisioned JSON facts; `listing_revisions` preserves snapshots/actor/time; `listing_definitions` stores actual schema provenance; `listing_submissions` separates durable intent, accepted, rejected, uncertain and observed outcomes. Existing tenants/memberships/credentials/audit tables are reused. No old users, financial data or storage assets were deleted.

Authenticated members can read only their workspace's records. Writes use server-only RPCs that check the verified actor, active account and writer role. The private read-only authorization helper is a narrowly scoped SECURITY DEFINER with a fixed empty search path and execution restricted to service_role; the service role cannot directly read managed Auth users. Public save/submission functions remain SECURITY INVOKER and are not callable by browser roles. Direct client writes are denied.

| API                               | Behavior                                                       |
| --------------------------------- | -------------------------------------------------------------- |
| GET /api/listings/config          | Sanitized connection/capability state; no credentials          |
| GET /api/listings                 | Page/search/archive filtering, maximum 50 rows per page        |
| POST /api/listings                | Create a server-identified draft                               |
| GET /api/listings/:id             | One draft, definition and latest 20 revisions/submissions      |
| PATCH /api/listings/:id           | Optimistic save with expected revision                         |
| POST /api/listings/:id/duplicate  | Copy facts/history boundary into a new blank-SKU draft         |
| POST /api/listings/:id/validate   | Local validation against a current retrieved definition        |
| POST /api/listings/:id/definition | Retrieve and attach actual seller-specific Amazon requirements |
| POST /api/listings/:id/import     | Read seller-owned SKU attributes into the draft                |
| POST /api/listings/:id/preview    | Explicit nonpersistent Amazon VALIDATION_PREVIEW               |
| POST /api/listings/:id/publish    | Guarded, manually confirmed new-SKU request only               |
| POST /api/listings/:id/status     | Observe the submitted revision's seller/SKU status and issues  |

Bodies are strict and bounded, tenant/actor IDs derive from verified identity, image URLs reject embedded credentials, and unsafe JSON keys/depth/size are rejected. Local fixture persistence is loopback-only and separate from business state. The live public demo cannot mutate drafts. Application lint excludes separately installed .agents vendor examples; app source checks remain enabled. Those externally added skill assets are not included in this implementation's commits.

## Publishing safety and current blocker

`AMAZON_AUTHORIZATION_VERIFIED` remains false, and `AMAZON_LISTINGS_WRITE_ENABLED` defaults false. No Amazon listings, prices, stock, advertising bids or budgets have been changed. Live PTD retrieval, import, preview, actual submission and post-submission observations **cannot be accepted as tested** without approved Product Listing roles, seller consent and credentials for the selected marketplace.

The implemented write path rechecks actor ownership, seller/market definition scope, definition freshness, current revision, exact SKU confirmation, existing protected enrollment flags and global/SKU/ASIN/group/category/parent protections. It runs a fresh nonpersistent Amazon preview and rejects existing Amazon SKUs before a persistent request. Submission intent is saved first, request IDs and a unique draft-revision index prevent duplicates, and persistent PUTs do not automatically retry. An uncertain response requires reconciliation; it is not marked live. An accepted submission never proves buyability. Status observations remain separate and preserve the submitted revision's seller/market/SKU rather than a later edited draft.

Manual status reconciliation is implemented; automatic durable workers, leases and scheduling are future work. Publishing over existing listings, scoped patches, family publishing and feeds require the later workflows, not a flag bypass. Do not enable live writing merely to make a test pass.

## Verification and remaining work

Unit/integration checks cover conditional and UTF-8 validation, selector uniqueness, ASIN mismatch, blocked variation publishing, per-product/global/family protection, schema-download safety, preview method/body, persistent-write retry denial, draft CRUD/search/duplicates/history, stale saves, unsafe inputs, fixture capability honesty, RLS and submission replay/concurrency guards. Test provider responses are explicitly synthetic contract fixtures and are never shown as actual Amazon observations.

A live database transaction exercised the real service-role save RPC, verified own-workspace reads, forged workspace-write denial, cross-workspace read denial and direct client-write denial. **Every test change was rolled back**, including the temporary isolation tenant. No test Auth users were created/deleted and no sample Amazon statistics were inserted. Browser tests exercise the full draft flow, reload, restore, duplicate, archive, export, invalid JSON, 320px containment and accessibility. Existing financial and automation regression scenarios remain intact.

Supabase's security advisor currently reports **leaked-password protection disabled** in Auth. This change did not alter Auth settings. Review [Supabase's password-protection guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) and plan eligibility before enabling it; no paid upgrade is authorized. The two private deny-by-default no-policy notices remain informational.

Remaining phases are not complete: bulk workbooks/CSV/column mapping, 1,000-row processing, family validation, feeds/reports/retry jobs; real research providers and shared product/keyword libraries; launchpad; listing analyzer/live keyword optimizer/index tracker; A+ eligibility/editor/publishing; real audience panels; configured AI chat/copy actions; media upload/hosting and independent image validation; dark mode; keyboard shortcuts; off-by-default Autopilot and scheduled jobs. A licensed provider is required for unsupported research metrics. Source terms, marketplace coverage and freshness must be verified before claiming live functionality.

The development-server privacy regression test blocks both ordinary and /@fs/ access to .testdata and local data files using non-secret canaries. Private scratch/configuration files are excluded from Vite serving and watching; real credentials were not requested or printed during testing. This was reproduced before the deny-rule fix and now passes with HTTP 403.

Final verification: **168 automated checks / 28 browser tests**, build, lint, production smoke and 0 known production dependency vulnerabilities. See reports/listing-phase1-verification.json.


## Phase 2.5 extension

Local-first bulk editing, bounded serverless preparation and private operational administration extend the existing app. See SELLERPIECE_PHASE25.md for features, three additive migrations, measured resource evidence, test results and unverified external integrations. Existing listing/cloud workflows, tenant boundaries and financial/automation engines are preserved. Phase 3 licensed research remains the next product phase; live Amazon acceptance is still blocked.
