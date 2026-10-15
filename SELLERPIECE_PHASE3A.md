# SellerPiece Phase 3A — AI and research

Verified 15 October 2026. The existing app now has a Research workspace, durable tenant libraries, explicit keyword review, visible-image observations, approved-keyword pickers in the single/local/cloud listing builders, and owner AI budget/usage controls. Financial calculations and Amazon write gates are unchanged.

## Using Research

Open **Research → Analyze product**, supply product facts and optionally save the product. Competitor text is context, never evidence about your own product. Uploaded PNG/JPEG images are optional. Explicitly consent to sending supplied facts/images to the configured provider before generating keywords or visible observations.

Generated keywords start as suggestions. Review relevance, edit phrases, assign groups/tags and approve or reject them. AI relevance is not verified search volume, organic rank, CPC, sales or indexing data. No such metrics are invented. Only approved phrases can be selected by the listing builders. Applying phrases changes drafts, not Amazon listings. The backend search-term draft is deduplicated and bounded to 200 UTF-8 bytes; marketplace-specific review and final validation still apply.

Review image observations individually before applying selected notes to product facts. Images cannot establish material, dimensions, weight, compliance, origin or manufacturer. Product changes require an explicit save. Products, sessions, keywords, groups and history are workspace-scoped. Lists have server-side filtering and 50-row pages; CSV exports contain the current filtered page and escape spreadsheet formulas. The group chooser currently shows the first 50 groups; the Groups library itself is paginated.

## Owner setup and current live status

Use the existing **Admin Control Center → AI Providers** after authenticator verification. Keys remain in the existing encrypted provider store. Model-directory checks do not run inference. Budgeted test buttons explicitly run inference and require confirmation.

- Existing project: `reyo-image-host`, immutable ref `owrztiubkhgfnsyiczzi`. No project reset, user deletion or new project occurred in this phase.
- NVIDIA's saved identifier was corrected to directory-confirmed `nvidia/nemotron-3-ultra-550b-a55b`. Exact-model discovery succeeded. Inference is blocked until reliable account pricing and its source are entered; no NVIDIA inference success or free usage is claimed.
- Groq's saved exact model `qwen/qwen3.8-27b` passed real text and image diagnostics. It is a Preview model; availability can change. The reviewed capability entry is in `server/ai-capabilities.ts`. Unknown models fail closed for vision. A replacement requires capability review and tests, without replacing the credential store.
- Groq's published USD prices were verified at $0.80 input / $4.00 output per million tokens. Images reserve 2,048 input tokens each. Source: [Groq model documentation](https://console.groq.com/docs/model/qwen/qwen3.8-27b), checked 15 October 2026.
- Four explicitly bounded diagnostic requests ran, including the separately authorized fourth image request. Two earlier image failures remain recorded. Final text and final image checks passed. Reported totals: 4,579 input tokens, 118 output tokens, estimated $0.004137. Actual billed cost is unknown. See `reports/ai-phase3a-live-smoke.json`.
- Global daily/test ceiling remains $0.01 and owner diagnostic request limit is four. That allowance is consumed. No more live tests were run. Workspace allowances remain disabled until the owner explicitly saves a workspace allowance in the new controls. A key alone never authorizes seller inference.

For seller use, approve an appropriate workspace daily request/token/cost allowance and concurrency in those controls, and separately approve any increase to the global ceiling. The current $0.01 diagnostic ceiling is intentionally small: a normal 2,048-output-token reservation can exceed today's remaining budget even if its eventual response would cost less. Do not bypass the reservation by treating estimated eventual cost as permission. Manual libraries and approved keyword reuse work without inference.

Official provider references: [Groq models](https://console.groq.com/docs/models), [Groq vision](https://console.groq.com/docs/vision), [Groq OpenAI compatibility](https://console.groq.com/docs/openai), [NVIDIA exact model API](https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3-ultra-550b-a55b-infer).

## Architecture and authorization

`server/ai-provider.ts` implements bounded, non-streaming requests to fixed official endpoints. Exact saved models are checked before inference. Structured JSON and usage are validated; tool calls are rejected. Responses are limited to 128 KiB. Requests have bounded deadlines; no arbitrary provider URLs or remote image fetching are accepted.

`server/ai-engine.ts` selects compatible enabled task/model configurations using context, priority, cost and cooldown. It prefers NVIDIA for text and Groq for vision, and can use compatible text fallback. Missing verified pricing excludes a provider. Fallback is allowed only after definitive credential/model/rate-limit rejection. Timeouts, transport uncertainty, provider 5xx and invalid/truncated successful responses never cause an automatic resend or fallback. Internal listing-copy, analysis and bounded product-reasoning contracts are tested; this phase does not expose a full assistant or automatic listing-copy feature.

Every network send requires an atomic database reservation. Global USD/day, provider token/day, workspace request/token/cost/day, concurrency and owner test limits are enforced server-side. Provider prices/configuration are snapshotted for accounting. Actual reported usage settles reservations; unknown outcomes retain conservative reservations. Provider failure state/cooldown is durable. A one-time send transition rechecks current authorization and configuration, preventing sends after revocation or key/model changes.

Idempotency uses a caller request UUID with deterministic provider-attempt IDs. Cache identity includes tenant, task, marketplace/product/image content, model, provider configuration/key fingerprint and prompt version. Duplicate in-flight or uncertain content cannot be resubmitted under a fresh UUID. Completed results can be reused within the same tenant for 30 days. This is a reuse window, **not an automatic deletion policy**.

Seller `/api/research` routes require current verified membership; mutations require writer permission. The server derives the workspace from the authorized session. Owner `/api/admin/ai` routes inherit UUID owner binding, active-session checks and AAL2. Browser roles cannot execute privileged RPCs or read private AI request/provider records. RLS protects public research reads, and writes go through restricted server RPCs. No new secrets store was created.

## Database and API

Applied additive migration: `supabase/migrations/20261015133935_ai_research_engine.sql` (22 migrations total at verification).

Private tables: `ai_policy`, `ai_workspace_limits`, `ai_provider_state`, `ai_requests`. Public RLS tables: `research_products`, `research_sessions`, `research_keywords`, `research_groups`, `research_history`. Product saves use revision checks. Keyword provenance distinguishes AI suggestions, seller-supplied phrases and seller edits. Session materialization reads a successful same-tenant server result, never client-forged output.

Principal API paths:

| Path | Purpose |
| --- | --- |
| `GET /api/research/config` | Sanitized availability and workspace allowance |
| `GET /api/research/library/:kind` | Paged/filterable libraries |
| `GET /api/research/records/:kind/:id` | Owned product/session detail |
| `POST /api/research/products` | Revision-checked product save |
| `POST/PATCH /api/research/keywords[/:id]` | Explicit manual phrase/review |
| `POST /api/research/groups` | Save group |
| `POST /api/research/generate` | Consented bounded keywords or vision |
| `POST /api/research/approved` | Revalidate approved IDs and draft terms |
| `POST /api/research/archive/:kind/:id` | Explicit archive |
| `GET /api/research/export/:kind` | Current filtered page CSV |
| `POST /api/bulk-listings/:id/research-keywords` | Apply approved keywords to selected draft rows |
| `/api/admin/ai/usage`, `/policy`, `/workspaces/:id` | Usage and explicit allowance controls |
| `/api/admin/ai/providers/:id/model-check`, `/test` | Exact-model check and budgeted diagnostic |

## Privacy and operations

Images stay in browser/server request memory and are sent only on explicit generation consent. Browser preprocessing strips metadata, resizes to 512px and caps each result at 128 KiB; the server validates signatures, dimensions and limits (maximum two images). No image bytes enter database records, audit events or cache. Provider processing/retention remains subject to provider terms.

Research facts and successful suggestions persist privately in Supabase. Archives hide records; they do not erase data. Automated deletion/retention scheduling is not implemented. AI accounting stores sanitized categories, usage, latency and result cache, without keys, raw prompts or image bytes. Avoid adding raw request/response logging. CSV export scope is one page, not an unbounded history dump.

No public deployment, scheduler acceptance or real keyword-content smoke test is claimed. Browser generation tests use explicit mocks; live diagnostics establish model text/vision acceptance, not semantic accuracy of every generated keyword. No Amazon publishing, price updates or PPC spending was enabled.

## Verification

- 236 automated checks in 37 files passed, including SQL/RLS/atomic budget/idempotency/cache, provider errors/fallback and API persistence/review/export/bulk draft application.
- 37 browser tests passed, preserving the previous 35 and adding Research persistence/approval/builder reuse plus mocked generation/vision review. Research at 390px had no document overflow or automated WCAG A/AA violations; desktop/mobile screenshots were inspected. Tables and tabs use horizontal scrolling on narrow screens.
- Build, TypeScript, lint and built-asset smoke passed. Anonymous research/admin AI access was denied; public Research demo remained read-only; built exports worked without browser errors.
- Cloud permission checks denied browser access to private AI data and privileged configuration/reservation/product-write RPCs. Cloud advisors found no new security warnings. Existing leaked-password protection remains disabled; private credentials/OAuth state tables deliberately have no browser policies. Performance notices are informational unused indexes.
- Existing ExcelJS/worker bundle-size warnings remain. Existing auth recovery completion and Amazon live acceptance limitations remain unchanged.

Security remediation: [Supabase leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Index notices: [Supabase unused-index advisory](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index). No indexes were removed merely because a new beta dataset has not exercised them.
