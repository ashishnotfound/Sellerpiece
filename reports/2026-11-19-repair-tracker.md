# SellerPiece local repair tracker — 19 November 2026

The first audit request is in the user attachment `4b647b2f.../Pasted text.txt`; the continuation supplies summaries of NEW-001–015, but the underlying second audit report was not present in the repository or attachments. `OPEN` means the root cause has not been established. All verification below is local; no cloud migration, Amazon call, deployment, or live mutation was run. The full suite was 511/511 before this continuation and is now 522/522. Playwright passed 67/67 before the final domain velocity edit.

| ID | Status | Root cause or finding | Changed files | Regression tests | Verification evidence | Remaining blocker |
|---|---|---|---|---|---|---|
| SEC-01 | PARTIALLY_FIXED | Interval worker previously forged `owner`; dispatcher already used writer-eligibility RPC. Other worker paths still need review. | `server/bulk-worker.ts` (prior session) | `bulk-worker-auth`, `database` | 511/511 prior baseline; current focused DB 42/42 | Complete worker path and live tenant checks |
| SEC-02 | FIXED_NOT_FULLY_VERIFIED | Listing-media bucket and Storage policy absent from migrations. Direct authenticated downloads now require current authorization; listing and URL signing are denied by operation. | `20261119182700_listing_media_bucket.sql`, `tests/database.test.ts` | Private bucket, tenant separation, readiness, suspension, session revocation, direct upload denial, signing/listing denial, idempotent reapply | PGlite database suite 42/42 | Managed Storage migration and separate JWT/API operation tests after authorized preflight |
| SEC-03 | OPEN | HTTP/Auth controls not systematically rechecked. | — | — | Pending | Review effective headers, CSRF and distributed limiter |
| DEF-01 | PARTIALLY_FIXED | Removed the fixed 180-second order-page wait; existing AmazonClient uses observed rate headers, Retry-After and bounded retries. Sync checkpoints remain absent. | `server/sync.ts`, `tests/amazon.test.ts` | Page pacing, Retry-After, no fixed wait | Focused Amazon suites 19/19 | Durable pagination checkpoints and live usage-plan qualification |
| DEF-02 | OPEN | `sync_jobs` recovery/lease behavior not verified. | — | — | Pending | Durable claim and restart design |
| DEF-03 | OPEN | Finance lookup and multi-item attribution not measured or reproduced. | — | — | Pending | Correctness fixtures and benchmark |
| DEF-04 | OPEN | Historical/current COGS interaction not reproduced. | — | — | Pending | Effective-date regression |
| DEF-05 | OPEN | `psql` is development-gated; production Docker entrypoint does not invoke that runtime. Container execution unavailable. | — | — | Source inspection | Docker validation and deployment contract |
| DEF-06 | OPEN | Amazon v2026 DTO compatibility not qualified. | — | — | Pending | Official DTO fixtures and adapter tests |
| A-LWA | OPEN | Refresh-token lifecycle/concurrent renewal unverified. | — | — | Pending | Credential and mock concurrency tests |
| A-PRIVATE-SP | OPEN | Private SP-API authorization not live-verified. | — | — | Pending | Owner approval and credentials for read-only qualification |
| A-FINANCE | OPEN | Refund, fee, ad cost and currency boundaries not fully audited. | — | — | Pending | Independent ledger cases |
| A-WORKERS | OPEN | Other durable queue/cancellation paths not reviewed. | — | — | Pending | Crash and isolation tests |
| A-GEO | OPEN | Geographic analytics source and UI truthfulness unverified. | — | — | Pending | Authorized source review |
| A-PPC | OPEN | Advertising sync and optimization workflow unverified. | — | — | Pending | Approved Ads access for live qualification |
| A-SCHEDULED-REPORTS | OPEN | Report delivery pipeline unverified. | — | — | Pending | Delivery integration review |
| A-RETENTION | OPEN | Retention execution remains unverified. | — | — | Pending | Scoped dry-run and approval design |
| A-AI-LISTING | OPEN | Provider/template labeling not rechecked. | — | — | Pending | UI/API review |
| A-FEATURE-FLOWS | OPEN | Listing, bulk, inventory, repricing, advertising, financial, reporting, automation, account and admin flows need end-to-end review. | — | — | Pending | Browser and connected integration checks |
| A-SCALE | OPEN | Workspace loading and distributed rate-limit costs not measured. | — | — | Pending | Representative profile/load |
| A-DEAD-CODE | OPEN | Legacy identifiers and unused paths not verified safe to remove. | — | — | Pending | Entrypoint/dependency review |
| NEW-001 | OPEN | Unsold catalog synchronization claim unverified. | — | — | Pending | Catalog/API path review |
| NEW-002 | OPEN | Purchase receipt versus Amazon inventory claim unverified. | — | — | Pending | Inventory reconciliation case |
| NEW-003 | OPEN | Historical P&L comparison claim unverified. | — | — | Pending | Period coverage case |
| NEW-004 | PARTIALLY_FIXED | Overnight UTC windows were rejected and evaluated incorrectly; fixed across rule validation, decisions and approval recheck. UI explicitly defines UTC; seller-zone intent needs product review. | `repricer-schedule.ts`, `repricer.ts`, `automation-engine.ts`, `automation-validation.ts`, `AutomationWorkspace.tsx` | `repricer-refinement` overnight case | Focused repricer/automation 40/40 | Browser check and timezone contract review |
| NEW-005 | OPEN | Product-level ad expense attribution unverified. | — | — | Pending | Ads data semantics |
| NEW-006 | FIXED_NOT_FULLY_VERIFIED | Shipped orders from another marketplace affected the Sales velocity strategy and baseline; the strategy also used a separate UTC date calculation. Both now use the shared seller-date, marketplace and currency scoped calculation. | `repricer-profiles.ts`, `repricer.ts`, `repricer-refinement.test.ts` | Cross-market order cannot change velocity; matching order can | Focused repricer suite 33/33 | Browser workflow and managed tenant qualification |
| NEW-007 | OPEN | Listing submission reconciliation unverified. | — | — | Pending | Failed feed fixture |
| NEW-008 | OPEN | Historical financial query cost unmeasured. | — | — | Pending | Representative benchmark; no arbitrary cutoff |
| NEW-009 | OPEN | Date precision claim unverified with valid inputs. | — | — | Pending | Valid-date financial case |
| NEW-010 | FIXED_NOT_FULLY_VERIFIED | Null campaign ROAS rendered as `undefinedx`. | `ppc.ts`, `Advertising.tsx` | `advertising-format` | Focused 10/10 with PPC cases | Browser rendering check |
| NEW-011 | FIXED_NOT_FULLY_VERIFIED | Shared client parsed non-JSON error responses before checking status. | `src/api.ts` | `client-http-errors` | Focused tests pass; JSON error compatibility retained | Browser/proxy error check |
| NEW-012 | OPEN | Logout and refresh-token semantics unverified. | — | — | Pending | Installed SDK behavior and session test |
| NEW-013 | OPEN | Browser report download reliability unverified. | — | — | Pending | Browser download test |
| NEW-014 | OPEN | Returns/velocity forecasting semantics unverified. | — | — | Pending | Demand model case; do not drop all refunds |
| NEW-015 | FALSE_POSITIVE | Installed autoTable repeats column headers on every page. | `tests/report-files.test.ts` | Multi-page PDF header occurrence | Focused report-file suite 3/3 | Visual PDF inspection remains optional |

Next queue: complete SEC-01 worker authorization; investigate DEF-02 sync recovery and DEF-01 durable pagination checkpoints; qualify SEC-02 on isolated managed Storage before any core migration. Keep provider write gates off.
