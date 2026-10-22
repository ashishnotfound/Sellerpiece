# Known limitations

## Phase 3C — 22 October 2026

The controlled authenticated 50-draft cloud editor/recovery workflow is now verified; live Amazon developer/seller authorization and real-category acceptance remain external prerequisites. Category forms cover supported references, nested values, conditions and enums; complex alternatives/large arrays retain advanced JSON rather than silently bypass validation. Synthetic test definitions are isolated and do not certify Amazon acceptance. Textured 10/50/100/500 local workloads use up to 50 unique files; 500 unique production photos, bandwidth throttling, native/process peak memory and large/concurrent cloud workloads remain unverified. Portable JSON/base64 still has whole-file memory overhead. Single-listing unsaved image bytes remain in-tab; bulk IndexedDB/export supplies persistent local recovery. Existing leaked-password protection is disabled. No public media hosting or Amazon/AI writes were enabled. See [Phase 3C](SELLERPIECE_PHASE3C.md); Phase 3B limitations below are historical.

## Phase 3B — 22 October 2026

The new local creation path is verified through controlled server persistence; legacy cloud import/snapshot paths remain separate compatibility flows. Mass Submit is capped at 500 products, 12 MiB client metadata and 100 MiB unique uploaded image bytes; each PNG/JPEG is at most 5 MiB, nine per product. Bounded processing pauses when the browser closes and resumes from durable checkpoints. Common fields use actual-schema validation plus an additional JSON editor, not a complete nontechnical renderer for every Amazon category. Live Amazon authorization/fresh PTDs, a signed-in seller cloud submission and public image-publication workflow remain unverified. Private assets cannot be published through old feed paths. Single-listing pending image bytes require Save before refresh; persistent local image recovery belongs to Bulk Listing. The 500-row benchmark uses five compressible test images, not 500 unique full-resolution photographs. See [Phase 3B](SELLERPIECE_PHASE3B.md).

## Phase 3A boundaries — 15 October 2026

Groq text/vision diagnostics passed; NVIDIA inference awaits verified pricing. Real keyword-content generation has mocked regression coverage but no live content smoke. Global diagnostic ceiling remains $0.01/four requests consumed; workspace inference is disabled until explicit owner allowance. A normal request's conservative output reservation can exceed today's remaining allowance. No automatic budget increase. Preview model replacement needs reviewed capabilities/tests. AI phrases require semantic review; no volume/rank/CPC/sales/indexing observations are invented. Research archives do not erase records; 30-day cache reuse is not automatic retention deletion. Group chooser shows first 50 groups; libraries themselves are paginated. Full autonomous assistant, public deployment and Amazon publishing are outside this phase. See [Phase 3A](SELLERPIECE_PHASE3A.md).

The application is an expanding local beta. Full Sellerboard functional, behavioral, visual and production acceptance is **not achieved**.

## External validation

- User subsequently authorized repurposing `reyo-image-host` after verified backups. Cloud migrations, Auth/PostgREST/refresh/RLS and built browser flows are now tested. No public hosting deployment or full local Supabase container stack is claimed.
- Gmail SMTP and all five SellerLayer templates are deployed. Signup delivery and verification were confirmed on 15 October. Recovery mail was requested successfully, but the recipient has not yet submitted Update password; recovery and its security notification remain pending. Gmail quotas still limit public SaaS scale. An independent external recipient, received-message rendering across email clients and a public HTTPS deployment remain unverified. Default PKCE links require the initiating browser; custom token-hash signup/recovery links are active.
- Public legal pages are editable testing templates; operator identity/contact/jurisdiction and production support details must be supplied before public release.
- Interactive datasets cap each table at 10,000 rows and financial periods at 366 days; oversized requests fail explicitly. Paginated APIs exist, but a warehouse-scale report/export worker and a fully paged catalog UI remain future work.
- Authorized Amazon seller and Ads credentials are unavailable. API adapters have local tests but no live consent/import reconciliation. No automatic settlement report import or bank connection exists.
- Sellerboard's reference demo access is authentication-gated. Ledgerboard's `/demo` shows labeled independent sample data and is read-only when the backend is live. Reference images/help descriptions do not establish exact private-screen parity.

## Missing functionality

FIFO/weighted inventory cost batches, variations/bulk catalog management, shipping profiles, LTV/search-term analytics, geographic maps, suppliers/FBA shipments/reseller workflow, reimbursement cases/claim windows, advanced PPC hierarchy/bid automation, configured alert history/delivery, review requests/autoresponder, tax recoverability rules, role-management UI, scheduled report generation/delivery and durable incremental import workers remain open. Review requests and reimbursement claims are not sent.

## Financial and operational limits

- Unknown financial components and missing costs make live profit incomplete; estimates are not final accounting results. India GST/TCS/TDS/COD/Easy Ship settlement accuracy is not validated.
- Manual settlements compare entered net payout with confirmed received amount. This is payout-to-cash reconciliation, not transaction-by-transaction settlement reconciliation. Receipt corrections use separate cash adjustments.
- Cash entries are separate from accrual expenses and profit. Opening cash comes from preceding entered cash movements; balances do not automatically match a bank account.
- Cash forecast only uses entered pending settlements due within 90 days. It cannot predict unrecorded expenses or payouts; historical-pattern and payout-period forecasts are missing.
- Inventory reports show current entered stock, not historical balances. Velocity uses a simple trailing 30-day method.
- Exports run in the browser against the loaded workspace. Excel libraries load on demand and have a substantial download size. PDF supports Latin text and at most 10,000 rows; multilingual and larger reports use Excel/CSV. PDF is not tagged for accessibility.
- Saved reports retain fixed dates/filters, not a snapshot or an automatic schedule. Existing dataset row limits and in-process sync recovery remain production scaling gaps.
- INR/USD remain isolated; no foreign-exchange conversion is implemented. No formal tax/accounting certification is claimed.

See VISUAL_PARITY_REPORT.md, BEHAVIORAL_PARITY_REPORT.md and TEST_RESULTS.md for evidence rather than inferred completion.

## Repricer and PPC scope

The new modules are operational simulations, not production integrations. Real repricing/Ads changes remain disabled; registered seller/profile permissions and successful authorized provider requests are unverified. Pricing adapters read offers and perform validation previews only. Live Ads campaign/entity management import and mutations, official fee-estimate ingestion, asynchronous applied-state reconciliation, unknown-outcome recovery, durable/continuous scheduling, distributed limits and provider rollback remain missing. Automatic mode runs invoked fixture batches only.

Simulation supports competitive/Featured Offer/velocity strategies with profit floors, scopes/priorities, bulk assignments, listing protection, modes/approvals/stops, campaign and target configuration, bid/budget optimization, keyword suggestions and history. Category custom conditions beyond these scopes/thresholds, representative Featured Offer win-rate analysis, ad-group editing/activation, product-ad creation, complete product-target expressions, placements and Sponsored Brands/Display remain open. Fee/return/tax assumptions are estimates; model profit is not actual booked profit. Generic automation state remains an interactive aggregate with future scaling/retention work.

Emergency stop halts app automation and does not remotely stop existing Amazon ads. Imported spend can be delayed, so configured caps are not a promise of real-time actual spend limits. Protected scopes and financial guards remain enforced in the server even in simulation.

## Repricer fidelity refinement — 14 October 2026

The official public articles were inspected; the public demo remained on its loading/maintenance confirmation page. No actual private Repricer screen was accessible, so exact layouts, dialogs, timing and proprietary strategy parameters remain unverified. The implemented profit, sales and liquidation algorithms are deterministic independent approximations. Product inheritance means profile defaults plus fixed SKU overrides; a parent-profile hierarchy is not claimed.

The two official articles disagree on the 90-day median cap (25% versus 50%); the stricter 25% cap is used when data exists. Competitive thresholds use landed prices after our shipping. Threshold/median/BSR, suppression and pending-update source ingestion remain incomplete. The existing offers adapter supplies FBA/FBM and optional feedback; it cannot distinguish Easy Ship or Prime subtypes from ordinary FBM. A configured rating threshold excludes unknown ratings; exact Sellerboard relative-rating exclusion is unobserved.

24-hour ownership share requires at least 80% valid sampled coverage; continuous observations are not yet collected. Thirty-day margin/ROI uses the existing product ledger and excludes unallocated overhead. GST-inclusive inputs assume non-recoverable tax and do not implement input credits, returns tax adjustments or filing reconciliation. Seller Central bounds are seller-entered, not automatically imported. Legacy strategy choices remain compatible. Single-seller upward tests require explicit opt-in and velocity evidence.

The UI indexes product observations, profiles, models, costs and financial rows, and the history chart loads on demand. Automation actions still have bounded batch sizes and aggregate state remains an interactive local design; there is no distributed load, concurrency, long-term retention or production throughput certification. Live pricing stays disabled, and no existing cloud project or seller price was changed.

A bounded 1,000-SKU synthetic browser measurement passed, but the earlier full-history synthetic generator exhausted Node memory. Smaller catalog rendering measurements do not validate large historical aggregate payloads. Production needs scoped/paginated server datasets and execution queues before full-history seller scale can be accepted.

## Repricer profile experience

The seller workflow is implemented locally; see REPRICER_PROFILE_EXPERIENCE.md. Private Sellerboard layouts remain visually unverified. The selector shows category illustrations because product photographs are unavailable; offer fulfillment is unknown unless supplied by an observation. Selection and bulk requests are capped at 500 loaded SKUs, with search to reach additional listings. Per-product strategy changes use an edited or duplicated profile rather than an invented strategy override. Pricing estimates depend on confirmed cost assumptions; simulated observations are explicitly labeled and are not synchronized Amazon prices. Live Amazon writes, continuous workers, full Supabase runtime verification and large-history scaling remain open. No new deployment or provider verification is claimed.

## SellerPiece listing/research scope — 15 October 2026

The persistent draft editor/manager and guarded provider contracts are delivered; the complete SellerPiece research ecosystem is not complete. Amazon developer/seller authorization and Product Listing roles still block real PTD, import, preview, publish and status acceptance. Existing-SKU replacement is blocked; variations are draft-only. Image URLs are references, not hosted/validated Amazon images. Complex dynamic attributes use advanced JSON editors. Only the latest 20 revisions/submissions are exposed in the current UI, although the full history persists. Bulk feeds/workbooks, licensed research metrics, shared keyword libraries, A+, audience panels, AI generation and durable workers remain planned. No fake market data or successful publication is shown. See SELLERPIECE_IMPLEMENTATION.md and tasks/todo.md.

The current Supabase security advisor warns that leaked-password protection is disabled. This listing change did not alter Auth settings; review the remediation and plan availability before any paid upgrade: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection .

## Phase 2 bulk listing boundary

The 1,000-row offline workflow is implemented; live Amazon acceptance remains blocked and both write gates remain false. Existing-SKU updates, partial-family retry and automatic adoption of unknown feed IDs are unavailable. AI copy has disabled provider contracts only. Plain single-sheet imports are supported; complex Amazon template tabs/macros and formatted numeric SKU display are not. Jobs retain original files without an automated retention purge; complex facts/history must fit 15 MB. See SELLERPIECE_BULK_LISTINGS.md for documented recovery and production rollout requirements.


## Phase 2.5 acceptance boundary

See SELLERPIECE_PHASE25.md for the implemented scope and measured 1,000-row resource evidence. Vercel/Edge/Cron artifacts are prepared but undeployed. Original uploads over 4.5 MB and long feed/financial/Ads operations require the existing Node host/daemon. Large-history financial aggregates and resumable sync remain scaling work. Local snapshots/history still copy whole bounded documents; browser storage can be evicted, and worker peak memory is unmeasured. Owner UUID binding is complete; real authenticator enrollment must be completed by the owner. Visitor tracking is disabled; retention only previews and deletes nothing. AI settings do not implement inference routing, token enforcement or billing. Provider connection checks and actual costs remain unverified. Live Amazon gates remain disabled. Existing leaked-password-protection advisor warning is unchanged.
