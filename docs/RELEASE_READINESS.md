# SellerPiece release readiness

## Final premium UI local qualification

Application source `6adb457` refines Advertising/PPC, approval and job recovery, listing and bulk editors, authentication, onboarding and Amazon connection. All 625 unit and integration tests, all 111 browser cases, the expanded visual matrix, lint, type checks and builds passed. The Overview startup budget remains seven scoped requests and zero full-workspace reads.

Commercial rollout still requires owner visual acceptance, live account email and seller authorization verification, and the existing managed release gates. [Final workspace acceptance and evidence](PREMIUM_UI_OVERHAUL_PROGRESS.md#final-premium-ui-increment)

## Premium UI overhaul continuation

Local application source `fb08d05` continues Folio × Atlas across Studio, product and financial ledgers, Reports, Research, Settings and Alerts. All 625 unit and integration tests, all 110 browser cases, the visual matrix, lint, type checks and production builds passed locally. The seven-read startup budget and zero full-workspace startup reads held in the paired comparison.

The remaining dedicated visual passes cover Advertising/PPC, automation approvals and recovery, listing and bulk editing, authentication, onboarding and Amazon connection. Managed release and external-provider gates remain in force. [Implementation, before-and-after captures, and remaining acceptance](PREMIUM_UI_OVERHAUL_PROGRESS.md)

## Folio × Atlas local increment

Local application source `e4102de` introduces the approved default appearance and preserves saved designs. [Implementation, visual gallery, qualification and remaining acceptance](FOLIO_ATLAS_DESIGN_PROGRESS.md)

## Premium UI polish local increment

The separate local branch `codex/premium-ui-polish` includes fitted financial amounts, signed-in recovery states, keyboard calendar inspection and shared menu placement. The initial Overview remains within the seven-read budget. Populated editor and recovery workflows still require visual sign-off under custom preferences. [Bug register, evidence and continuation checklist](PREMIUM_UI_POLISH_PROGRESS.md)

## Command Center refinement

Local source `4a4b876ceb75ebc982af13798f1d06231de66d6b` adds a sourced Action Centre, period comparisons, stock inspection and product rankings to the existing below-the-fold workspace. The startup budget stays at seven scoped requests and zero legacy reads. The [refinement report](COMMAND_CENTER_REFINEMENT.md) records the additional post-reveal reads, local tests, visual coverage and unavailable integrations.

## Unified Hybrid UI local candidate

Local application source `16d3b20c32b318460516a1ec8ca9e3becf98a129` on `codex/unified-hybrid-ui` makes Hybrid Light and Aurora the default for a workspace without saved appearance preferences. The branch preserves the earlier qualified source and carries the shared controls and surface tokens into the authenticated shell and existing workflows. Sales History adds a scoped page export and collection date sorting. Studio adds an activity heatmap and linked metric views without expanding its financial reads.

The complete local suites passed 620 unit and integration tests and 101 Playwright tests. TypeScript, ESLint, Vite and serverless build checks passed. Overview retained seven scoped reads and zero legacy startup reads.

The [unified Hybrid progress report](UNIFIED_HYBRID_UI_PROGRESS.md) records the route checklist, local synthetic visual matrix and remaining implementation. Application-wide visual acceptance and the existing managed deployment, owner-backed data reconciliation and approval gates remain open.

## Hybrid design system local increment

The application source `70ce37fb17c54d9e552286cb1a41409e6f3abe3e` introduces an opt-in hybrid appearance and additional chart controls on `codex/hybrid-design-system`. The original Overview remains the default. All 618 unit and integration tests, all 100 Playwright tests, and the static and build gates passed locally. The [hybrid design report](HYBRID_DESIGN_SYSTEM_PROGRESS.md) records the regression runs, visual evidence and the remaining app-wide reconstruction and analytics work.

**Decision** Local engineering integration only. Cloud rollout and production readiness remain gated.

**Qualified implementation** `70eee4412996127c5261e1839604a1b7930965b1` on `codex/engineering-remediation`. The following documentation commit leaves the qualified runtime, lockfile and tests unchanged.

| Verification on the implementation | Result |
| --- | --- |
| Complete serial unit and integration suite | 608 passed in 91 files on the final source, 176.01 seconds |
| Complete Playwright suite | 81 passed, 7.0 minutes, including workbook/PDF exports, role isolation, private sync resume, mobile and accessibility |
| Focused final workspace, API, database and finance regressions | 73 passed in five files |
| TypeScript, ESLint, production Vite build and serverless build | Passed. Vite retained large-chunk warnings for workbook/import code. |
| Native PostgreSQL 17.12 | Locally qualified FIN-01 and media SQL with synthetic Auth/Storage fixtures. The legacy recovery RPC produced one terminal write and one audit row under concurrent calls. |
| Dependency audit, full and production-only | 6 moderate, 0 high, 0 critical. [Advisory review](DEPENDENCY_SECURITY.md) |
| Git content review | Reviewed changed paths and diff. Local pattern scan of changed material found no matching credential formats. The reports contain synthetic measurements. Test scratch files, browser output, builds and database dumps are excluded from the commits. |

| Status | Scope |
| --- | --- |
| Confirmed and fixed locally | At-limit 10,000-row reads, summary overhydration, bounded cursor endpoint, unsafe legacy startup transition, paused private-import discovery, repeated product ledger calculation, and duplicate bulk action opportunity during saves. |
| Confirmed but unresolved | Legacy jobs with unverified partial writes still require an operator. The existing UI still has a full-workspace dependency. High-volume finance remains bounded per relation after filters. Managed Auth/Storage recovery and production state await qualification. |
| Implemented but not deployed | Typed frontend bootstrap, cursor collections, finance/operational reads, manual legacy reconciliation RPC and pending FIN-01 and listing-media changes. |
| Deployed but not qualified | Dev B-backed Preview and R4 private Amazon connection. Owner inbox, SP-API access and finance/settlement reconciliation still require owner-backed acceptance. |
| Awaiting owner approval | Cloud bucket creation, schema migration, Vercel rollout, tenant-backed canary, and any provider or worker activation. |
| Awaiting external access | Former project `gzzqfjcjizygacccevta` Dashboard evidence and Vercel team-scoped deployment metadata. Preserve the former project and its backups. |
| Dependency release gate | Zero critical or high findings after compatible updates. Six moderate package entries inherit the ExcelJS glob advisory. A maintained, compatible workbook dependency path remains to be qualified. |

## Release gates

The next cloud decision requires known build and migration identities, independently recoverable Auth, database and Storage, synthetic permission and recovery checks on the approved target, a narrow signed-in Preview canary, and reconciled source figures over a closed period. Before deployment, show a rollback target and evidence that activation gates remain off. Browser workflow checks remain independent of Amazon or production access.

The prototype can use bootstrap and cursor pages independently of legacy workspace size. Managed PostgREST and RLS query plans, large single-scope financial aggregation, and real source-data validation remain separate gates. Public schema generation against the intended managed-equivalent stack remains pending. The read API uses shared TypeScript contracts and runtime row validation where it projects stored records.

See the [engineering remediation](ENGINEERING_REMEDIATION.md), [application audit](CODEBASE_AUDIT.md), and [infrastructure audit](SUPABASE_INFRASTRUCTURE_AUDIT.md).

## UI integration candidate

The local branch `codex/ui-integration` uses the supplied SellerPiece prototype on authenticated `/app` routes. The dashboard opens with a lightweight bootstrap. Panel requests and paginated read modules use the versioned frontend API. Existing editing, exports, approvals and Amazon connection workflows remain on their established routes and authorization gates. The source prototype and qualified engineering branch passed preservation checks.

The [UI integration progress report](UI_INTEGRATION_PROGRESS.md) records the completed screens, screenshot pairs, exact verification results and local performance measurements. The [frontend contract](FRONTEND_INTEGRATION_CONTRACT.md) records route mappings, pagination, error and completeness behavior.

Before rollout, qualify an approved Preview workspace with signed-in tenant isolation and owner-backed Amazon source reconciliation. Verify the managed query plans and the already documented FIN-01 and listing-media deployment prerequisites. High-volume financial aggregation still has explicit record bounds. Existing editing and export tools still use the legacy workspace provider after navigation. Protected and approval-gated paths must retain their current operational controls.

The qualified UI implementation is `ab393844b260d02d56dbaf13dc0705b860a4e7f5`. The complete browser suite passed 87 tests, including the six new integration cases. The complete serial Vitest suite passed 608 tests in 91 files. TypeScript, ESLint, and the production and serverless builds passed. The prototype comparison includes all six requested widths. Live Preview approval and reconciliation remain open.

## Interaction Studio local candidate

The interaction branch `codex/interaction-studio` builds on the preserved secondary reconstruction commit `558c9092ba74c26b5e893b35de2104f7916934d5`. The latest application source is `653b1f3212f178b489676a8e5b5d696010a579b4`. The approved first Overview viewport, lightweight startup and versioned frontend reads remain the basis of this candidate. Browser-local Appearance and dashboard preferences are scoped to the signed-in actor and selected workspace.

The [Interaction Studio report](INTERACTION_STUDIO_PROGRESS.md) records implementation commits, test evidence, screenshots and the finance aggregation investigation. The full serial unit and integration run passed 614 tests and the final Playwright suite passed 96 tests. TypeScript, ESLint, Vite production and serverless builds passed. The local synthetic startup check recorded seven scoped reads, 20,024 JSON bytes and zero legacy workspace reads. Reports and Settings still use legacy workspace reads when opened.

Release work remains for high-volume finance, completion of the operational page reconstruction, managed deployment qualification and the existing owner-side reconciliation gates. All work in this phase is local.
