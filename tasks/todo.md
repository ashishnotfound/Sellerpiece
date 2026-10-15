# SellerPiece execution checklist

## Phase 1 — core listing infrastructure

- [x] Inspect architecture, existing boundaries, baseline and official references.
- [x] Save architecture assessment, feature gap, sources, schema plan, dependencies and acceptance criteria in plan.md.
- [x] Implement/test reusable listing contracts and Amazon JSON Schema validation.
- [x] Implement/test tenant-owned drafts, definitions, revision history and submission records.
- [x] Implement/test real PTD/preview/status adapter, credential scoping and protection gates.
- [x] Deliver manager/editor and validate persistence, errors, preview, duplicate/history/export.
- [x] Apply additive migration, test direct RLS denial, regressions, accessibility and mobile.
- [x] Record live Amazon authorization blockers and tested limitations; commit.

## Subsequent milestones (not complete)

- [ ] Phase 2: 1,000-row workbook/CSV mapping, bulk edits/undo, variation constraints, durable workers, JSON feeds/reports and failed-item retry.
- [ ] Phase 3: licensed research providers, provenance/freshness, shared product/keyword libraries, processor and launchpad.
- [ ] Phase 4: explainable analyzer, live coverage editor, supported indexing/ranking observations and objectives.
- [ ] Phase 5: A+ eligibility/modules/versioning/assignment and undelivered audience drafts; real panel integration separately.
- [ ] Phase 6: configured AI action system, approval diffs, protected listing enforcement, off-by-default Autopilot and scheduling.

## Acceptance boundary

Phase 1 draft functionality and guarded provider contracts are implemented. Live Amazon retrieval/preview/publishing acceptance is blocked by unverified developer/seller authorization and missing credentials; do not mark it passed. See SELLERPIECE_IMPLEMENTATION.md. Future phases remain unchecked.
