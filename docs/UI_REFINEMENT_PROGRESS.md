# SellerPiece secondary UI refinement

The refinement is local on `codex/ui-refinement`. Its base is the qualified integration documentation commit `a1804629546fe564bea083d9331a5a41a28e5a74`. The qualified UI implementation `ab393844b260d02d56dbaf13dc0705b860a4e7f5` remains the rollback point.

## Changes

- Standardized customer-visible application, export and locally stored authentication email branding on SellerPiece. Existing session keys retain their values for compatibility.
- Reduced duplicate destinations in the sidebar and module search. Existing workspace tools and saved hashes remain available through contextual actions or direct links.
- Added a scoped Returns & refunds destination with Refunds and Reimbursements views. It uses the existing paginated financial-record contracts. The original returns workspace still provides the existing reconciliation workflow.
- Added explicitly page-scoped search and sorting to record tables, with sticky headers, bounded table scrolling, result counts and contextual workflow actions. The server still controls collection filters and cursor order.
- Added customer-facing recovery for workspace, Research and Amazon connection reads. The retries reload data or status. They do not replay write operations.
- Used a neutral treatment for zero change and missing profit and distinguished losses from gains. The approved Overview layout, charts and original prototype remain the design reference.

## Catalog and Returns findings

The first localhost preview omitted the Catalog fixture response and deliberately rejected legacy workspace reads. This caused the Catalog error and prevented the old Returns page from opening. The corrected isolated preview supplies both responses. A real application recovery defect was also present: an authenticated legacy tool could show a sign-in form when its workspace read failed. The embedded workspace now shows retry and Overview actions. The new Returns & refunds destination reads scoped records without a workspace load.

## Verification and limitations

A browser sweep visited 42 application and account paths at 390 and 1440 pixels. It found no document-level horizontal overflow or uncaught page errors. The isolated preview intentionally restricts platform administration, and some provider-backed or administrative states require dedicated test fixtures. The scan covered route entry and layout. It does not establish populated, empty and failure coverage for every action on every route.

Secondary read tables are refined across their shared component, and existing workspace tools inherit the common theme and recovery treatment. Individual legacy editors and operations pages still need further visual and state-by-state refinement. Their verified write paths, role checks, approval workflows and financial rules remain in use. Live Preview and Amazon reconciliation still need owner-backed qualification.

[Local Catalog capture](../artifacts/ui-comparison/refinement-catalog.png) · [Local Returns capture](../artifacts/ui-comparison/refinement-returns.png) · [Browser route sweep](../artifacts/ui-comparison/refinement-route-sweep.json)


## Local qualification evidence

- All 608 unit and integration tests passed across 91 files. The email test now checks the new visible brand and continues to verify logo escaping, secret-handling copy and fallback links.
- All 89 Playwright tests passed. The suite exercised existing workflows, authorization and approval controls, responsive layouts, financial error handling, and the new Catalog and scoped Returns tests.
- The seven sampled secondary screens had no reported WCAG 2.x A/AA axe violations at 390 px after correcting the Orders filter hint and Settings tabs. Five public information pages and a separately seeded onboarding screen also rendered at 390 px without document overflow.
- Catalog was checked in loading, simulated 503, manual retry, populated, and empty search states. Refunds and reimbursements were exercised as separate scoped collections.
- TypeScript, ESLint, and the production and serverless builds passed. The local preview uses synthetic fixtures at `http://127.0.0.1:5319/app`.

[Accessibility checks](../artifacts/ui-comparison/refinement-accessibility-final.json) · [Catalog recovery capture](../artifacts/ui-comparison/refinement-catalog-recovery.png)

## Listing and bulk editor follow-up

Listing Manager and Bulk Jobs now distinguish loading, completed empty reads and unavailable reads. Read-only retries leave write and approval behavior in place. Local Bulk Builder clears the active view when workspace verification fails, ignores obsolete verification responses and offers a fresh verification before showing drafts.

The editor tabs wrap on narrow screens while keeping labels whole. Listing forms and review areas stack on mobile, and bulk tables keep their own scroll region. Listing Manager, Create Listing, Bulk Jobs and Local Bulk Builder were exercised with synthetic data at 390, 768, 1024 and 1440 px without document-level overflow. The Local Bulk Builder preview check supplied an isolated read-only workspace fixture.

Nine focused Playwright tests passed, covering loading, empty results, manual retries, listing editing, a 1,000-row bulk import, workbook persistence, and workspace isolation. ESLint, TypeScript and both production builds passed.

[Mobile listing editor](../artifacts/ui-comparison/editor-create-listing-390.png) · [Mobile Local Bulk Builder](../artifacts/ui-comparison/editor-local-bulk-builder-390.png)
