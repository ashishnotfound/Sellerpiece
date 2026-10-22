# SellerPiece Phase 3B — listing creation and Mass Submit

Implementation and verification: 21–22 October 2026. Existing project: `reyo-image-host` (`owrztiubkhgfnsyiczzi`). This phase extends the existing listing, local draft, bulk repository, validator and AI systems. It does not reset the database, delete users, change financial formulas or enable Amazon publication.

## Working workflows

**Create Listing** retains the existing saved-draft/revision editor and adds common brand, manufacturer, packer, origin, HSN, exemption, offer and fulfillment fields plus editable category-specific JSON. Copy, descriptions, bullets, keywords, revisions, validation and the actual product-type schema editor remain available. The new Images tab accepts real PNG/JPEG files, previews one selected image, changes the primary image/order, replaces and removes files. Save draft uploads selected files privately and saves their ordered references. A failed upload leaves selected bytes and manual values available in the tab; completion is only shown after acknowledgement. Single-listing images selected before Save are in tab memory, not refresh-safe IndexedDB; use the bulk workflow for persistent local image drafts.

**Local Bulk Builder → Create product batch** opens the new Bulk Listing workspace:

1. Choose the marketplace before creating the batch. Enter shared product type, brand, manufacturer/packer, origin, HSN, defaults and any additional attributes once. Choose an owned product-type definition when available and confirm shared information.
2. Add one or many products, up to 500. Edit SKU/item name/title inline or open a complete detailed editor. Both edit the same `BulkJob` rows. Paste tab/newline-separated SKU, item name and title cells into the SKU column for multiple rows. Select products for shared-field overrides, restore inheritance, duplicate/delete/reorder rows and create parent-child families. Explicit overrides, including empty values, survive shared changes. Undo/redo retains five in-tab snapshots.
3. Add product-specific images in detailed mode. Images stay as separately scoped IndexedDB blobs, not decoded in every spreadsheet row. Copy a reviewed image sequence to explicitly selected products when appropriate. Preview/order/primary/replace/remove all operate on those references.
4. Review preliminary validation and navigate directly to a product's errors. **Confirm Mass Submit** is the explicit server handoff. The server independently validates each product and actual owned definitions, protections, image availability and SKU uniqueness. It saves accepted SellerPiece drafts and returns per-product errors. It does not publish to Amazon.
5. After interruption, restore the retained local draft and choose **Resume acknowledged submission**. Accepted rows are idempotent. Create a local correction batch from unaccepted products rather than resubmitting successful SKUs. Local metadata and files are not automatically cleared after acceptance.

Existing CSV/XLSX/JSON worker imports can be mapped locally and continued into the new creation workspace using **Continue in Bulk Listing creation**. The earlier explicitly cloud-backed Bulk Jobs import/snapshot APIs remain compatible; they are separate legacy workflows and do not have the new local-only preparation guarantee. Use the new creation path when product data must remain local before Mass Submit.

## Local persistence and recovery

IndexedDB `sellerpiece-local-drafts` upgrades from version 1 to version 2 without discarding old metadata. Drafts and blobs use the verified user/workspace namespace; blobs also use the draft ID and SHA-256 hash. No cross-workspace image lookup is allowed by the local store. This is application isolation, not encryption against someone with access to the same browser profile.

Autosave is debounced by 500 ms. Refresh/close warns while metadata is pending. Local library exit and ordinary in-app link navigation flush pending metadata before leaving; a storage failure leaves the editor available with an export warning. Export important work: browser data can be evicted or cleared, and abrupt process/OS failure before a save completes can lose the latest unsaved keystrokes. Undo history in the new editor is in-tab, not a cloud backup.

**Export batch with images** contains versioned metadata, ordered image IDs and actual base64 file contents; import validates the version, product structure, image hashes and decoded constraints and creates a new local identity without carrying server submission IDs. Empty/incomplete local configuration is recoverable. Missing or oversized recovery assets fail explicitly. Deleting a local draft removes its scoped image blobs; removing an image from a product retains the local blob until draft deletion so undo can restore it.

## Protocol and server integrity

The new paths live under `/api/bulk-listings/mass`:

| Operation | Behaviour |
| --- | --- |
| `POST /` | Explicit confirmation, UUID idempotency key, marketplace, product count and canonical manifest hash |
| `PUT /:id/rows` | Immutable retry-safe chunks, maximum 20 rows and bounded request size |
| `PUT /:id/images/:hash` | One content-validated image per request; durable byte reservation before storage |
| `POST /:id/seal` | Confirms complete metadata against its original hash and freezes the snapshot |
| `POST /:id/process` | Revalidates and processes at most 20 products; durable progress/results |
| `GET /:id` | Authorized recovery of actual server state |
| `POST /:id/abandon` | Stops remaining intake work, retaining accepted drafts |

The browser freezes its authorized workspace header and aborts its upload queue when the editor unmounts. Expired sessions, revoked roles and changed workspace permissions are rechecked by the existing server authentication on every request. A request failure never clears the local draft.

Production uses the existing tenant-isolated `listing_bulk_jobs` table and `BulkRepository`. Fixture mode partitions Mass Submit files from retained legacy workbook/history files, while using the same repository/processing contracts. Bounded processing is client-driven; closing the browser pauses further chunks. Durable rows survive API restarts and can be resumed; this is not a newly deployed autonomous scheduler.

`accept_mass_listing_row` creates a deterministic draft ID and an acceptance checkpoint in one PostgreSQL transaction. A retry returns the recorded draft without overwriting later seller edits. Existing active-SKU uniqueness rejects conflicts. Successful rows remain even if another product fails or the outer job checkpoint is interrupted. CAS rejects simultaneous conflicting job updates; reload/resume acknowledges already committed products. Family/schema errors are calculated across the complete intake.

Legacy bulk mutations reject Mass Submit intakes. Private image references and Mass Submit jobs cannot generate an Amazon feed through the old publishing path. The Bulk Jobs detail view distinguishes Mass Submit draft acceptance from marketplace processing and provides bounded resume/abandon controls in live mode. The fixture Mass Submit file partition is reviewed through the local editor, not the legacy fixture job list.

## Private images and cleanup

Added `listing_media` stores tenant-owned hash/dimensions/type/size/readiness metadata. Files are in private bucket `sellerpiece-listing-media`, under server-derived tenant/hash paths. No public bucket or browser upload policy was enabled. Authenticated `/api/listings/media/:hash` first performs a tenant-RLS metadata lookup before returning bytes. Content sniffing, decoded pixel limits, hash verification and `nosniff` protect the serving boundary. External image URLs are never fetched by this upload pipeline.

The server uses pinned `sharp@0.35.5` to decode actual content, not merely trust filename/MIME headers. Uploads reserve metadata before writing storage, so a crash can be retried or cleaned up. Readiness prevents acknowledgement/serving before storage completion. An existing object is only reused after checksum verification. Ordered `imageAssets` references are distinct from external HTTPS image URLs and are not represented as public Amazon image URLs.

Writers can abandon an intake, then use **Listing Manager → Clean up abandoned images** to remove at most 25 unreferenced assets older than 48 hours. Cleanup claims rows before deleting through the supported Storage API and records checkpoints/audit events. Saved revisions and active intakes retain their files. Draft save transactions lock referenced media against concurrent cleanup; incomplete/deleting media cannot be attached. No automatic retention schedule was enabled. Fixture cleanup reports zero; SQL tests verify the real claim/reference rules, and the cloud storage probe separately verified supported upload/read/remove.

## Optional AI and privacy

**Generate with AI** and **Suggest visible image attributes** require explicit consent and the existing owner/workspace/provider limits. The new `/api/listings/draft-assist` pathway reuses the Phase 3A router, encrypted key store, bounded adapters, exact models, reservations, usage accounting and safe failure handling.

Unsubmitted draft facts/images are transient request inputs. No Research session is created; the AI result field contains only `{discarded:true}`. Accounting retains token/cost/latency/status and a tenant-scoped content hash, not raw draft facts or image bytes. Same-request retries never resend a completed or uncertain operation. A genuinely new explicit request can use a fresh ID and must reserve its budget again. Provider-side retention remains governed by provider terms.

Suggested titles, bullets, descriptions, keyword ideas, backend terms and A+ text are reviewable, with partial acceptance. A+ text is retained as a labelled draft note, not published A+ content. Visible-image observations are individually reviewed notes, never automatic hidden specifications. Original values remain until approval; stale results cannot replace changed product data. AI failure preserves manual input. No live AI call or budget increase was performed in Phase 3B. Existing NVIDIA pricing and workspace-allowance gates remain in force.

## Database changes

Both additive migrations are applied to the existing project (24 migrations total):

- `20261021120242_mass_listing_intake.sql`: `listing_media`, `listing_mass_rows`, RLS/grants, media registration and transactional row acceptance. The existing bulk row-count constraint permits an empty *Mass Submit intake* during resumable upload; legacy jobs still require rows.
- `20261021145754_listing_media_lifecycle.sql`: readiness/deletion state, cleanup claims and stable writer wrappers that lock media and reject abandoned intakes.

No users/listings were deleted or overwritten. Privileged functions are service-only; browser roles cannot register media, accept rows or perform cleanup directly. Cloud metadata checks confirmed both new tables have RLS, browser media INSERT/row-accept execution and anonymous cleanup execution are denied, and the bucket is private with a 5 MiB limit.

The controlled cloud Storage probe uploaded 414 bytes, verified the exact downloaded bytes, observed anonymous read denial and removed only its own probe. This verifies service-side Storage, not a signed-in seller API acceptance flow. Evidence: `reports/listing-phase3b-storage.json`.

Cloud advisors found no new security warnings. Existing [leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) remains disabled; two existing private-table/no-policy notices intentionally deny browser access. New index notices are informational unused-index observations on a small beta dataset.

## Limits and incomplete external acceptance

- New batch maximum: 500 products; metadata maximum 12 MiB on the browser handoff and existing 15 MB job retention bound. Client chunks are reduced below 2.5 MiB; server body limit is 3 MiB.
- PNG/JPEG only; 5 MiB/file, nine local images/product, 100–10000 pixels/side and 40 megapixels maximum. Unique image-byte reservations are capped at 100 MiB per intake before upload. Split larger photo workloads. No TUS intra-file resume is needed within the 5 MiB bound; interrupted files are retried atomically by content hash.
- IndexedDB metadata/history has the existing 15 MB safety bound; image blobs are separate and browser quota still applies. Portable exports cap image contents at 100 MiB; recovery imports cap the total file at 160 MiB.
- Common fields use editable draft attribute structures. Actual category requirements, selectors, units and conditional compliance fields come from the retrieved definition and can require the full Attributes/Additional attribute JSON editor. This is not a complete nontechnical form renderer for every Amazon category.
- Real Amazon developer/seller authorization and fresh live PTDs remain unavailable. Controlled acceptance uses explicitly synthetic schemas and real image files; it does not certify a live Amazon category or marketplace publication. Unknown/stale/mismatched definitions fail closed for final acceptance.
- No new real-provider AI content smoke, production hosting deployment, real seller end-to-end cloud authentication/submission test or public image-publication workflow was performed. Large-photo memory peaks and 500 distinct full-resolution photos are not benchmarked. Single-listing unsaved image refresh recovery remains a bulk-workflow feature.
- The new local-only guarantee applies to Bulk Listing creation. Legacy explicitly cloud-backed import/snapshot APIs remain available for compatibility; retiring or migrating those user flows is a separate release decision.

## Verification and evidence

Final results: **249 automated checks / 40 files**, **47 browser tests**, build, lint, native production dependency audit (zero vulnerabilities) and built live-mode smoke all passed. Measured submission times were 1,094 / 4,145 / 2,963 / 15,951 ms for 10 / 50 / 100 / 500 products; the 50-product run includes failure/reload recovery. Desktop/mobile screenshots were inspected and 390px overflow/accessibility checks passed. Full evidence and benchmark qualifications are in TEST_RESULTS.md and machine reports.

Final command results and exact performance observations are recorded in `TEST_RESULTS.md` and `reports/listing-phase3b-verification.json`. Focused acceptance also passed all six new manual/batch/image workflows, including 500 products, plus existing PPC/local-draft tests after aligning deterministic fixture time and version-aware IndexedDB inspection. Server and automation-browser fixture clocks agree; the cashflow resize assertion waits for layout with its original overflow threshold. Production freshness rules and screenshot thresholds were not weakened.

End-to-end batches import portable local drafts with real 1000×1000 PNG bytes, perform the actual HTTP upload/seal/process workflow, inspect persisted drafts across pages, verify every product's image reference, replay without duplicates and recover the 50-product workflow after a deliberately interrupted request. The server API suite also restarts the application over persisted files, checks partial failure/duplicate-SKU rejection, rejects anonymous live requests and enforces the server image budget. SQL tests cover RLS, unauthorized RPCs, per-row transaction replay after later edits and cleanup/reference races. Existing financial, repricer, PPC, reports, authentication and accessibility regressions are included.

Performance fixtures use five compressible, solid-color 1000×1000 PNGs totalling 65,687 bytes across each batch. Results measure the metadata/shared-image workflow, not hundreds of unique product photographs, peak process memory or cloud throughput. Renderer heap observations exclude the image decoder, worker and backend. Treat these as measurements of this controlled environment, not guarantees.

## Changed modules and next milestone

Domain: `mass-editor`, `mass-contract`, `mass-submit`, `mass-recovery`, `listing-images`, local draft store and existing listing/bulk contracts/validation. Server: `mass-listings`, `listing-media`, listing/bulk routers/repositories and stateless AI option. UI: reusable `ListingFields`, `ListingImageManager`, `DraftAssistance`, `MassListingEditor` and existing Listing/Local Bulk/Bulk Jobs pages. Operations: private bucket setup/storage probe scripts, additive migrations, isolated test-server state and evidence/tests.

Recommended next milestone: complete seller-authorized live PTD/category acceptance and a controlled signed-in cloud submission, then implement a reviewed private-to-marketplace image publication strategy. Profile representative real-photo batches before increasing storage/upload bounds or deploying an autonomous intake dispatcher. Public deployment and live publishing remain separately authorized steps.

Official references checked during implementation: [Supabase private Storage access](https://supabase.com/docs/guides/storage/security/access-control), [standard upload bounds](https://supabase.com/docs/guides/storage/uploads/standard-uploads), [bucket restrictions](https://supabase.com/docs/guides/storage/buckets/creating-buckets), [sharp input decoding](https://sharp.pixelplumbing.com/api-input/). No new sending, paid email, payments or subscription service was introduced.
