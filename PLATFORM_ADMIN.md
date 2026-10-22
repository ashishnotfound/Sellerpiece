# Platform administration — Phase 2.5

## Phase 3B integration

Draft assistance uses the same encrypted provider store, owner/workspace allowances, atomic reservations and usage dashboard. It stores only a discarded-result marker, not unsubmitted listing facts, image bytes or Research sessions. No Phase 3B live inference or budget increase occurred. Media cleanup is a workspace-writer operation scoped to unreferenced files, retaining saved revisions and active intakes. Owner UUID/MFA and role boundaries are unchanged. See SELLERPIECE_PHASE3B.md.

## Phase 3A controls

AI Providers now includes exact saved-model checks, explicit budgeted text/image tests, global daily/test caps, per-workspace request/token/cost/concurrency allowances and UTC usage/errors/rate-limit/estimated-cost tables. Owner UUID, active session and AAL2 are still required. Keys use the original encrypted store. Tests never run on page load. Four authorized diagnostics are consumed; global ceiling remains $0.01. Groq text/vision passed; NVIDIA awaits verified pricing. Workspace allowances default disabled. See [Phase 3A operating guide](SELLERPIECE_PHASE3A.md) before approving further spend.

The private control center is at `/admin`. The authorized `reyostore9@gmail.com` account was independently confirmed as email-verified and bound to its immutable Supabase user UUID on 15 October 2026. Email addresses and seller membership roles are never authorization predicates. No password is stored in source or documentation.

Sign in normally, open `/admin`, enroll an authenticator if necessary, and enter its current code. Supabase must validate an AAL2 access token before operational data or configuration endpoints are available. Enrollment QR codes are transient; store the authenticator securely. A real owner authenticator enrollment remains a user action and has not been claimed as completed. Each admin request checks the current private owner record, approved profile, verified email and active Auth session. Suspension is enforced through existing profile authorization/RLS; existing access tokens do not bypass it.

## Database and APIs

Migration `20261015125158_platform_admin_control_center.sql` adds seven private RLS tables: platform_owners, platform_activity, platform_events, platform_api_windows, platform_admin_audit, platform_providers and platform_exports. Browser roles receive no grants. Service-only RPCs check the explicit actor UUID. The HTTP layer derives that actor from the verified session and requires MFA, rather than accepting an actor from request bodies.

`/api/admin/session` and `/mfa` support the owner MFA flow. Protected endpoints are `/overview`, `/data/:dataset`, `/retention`, `/providers/:id`, `/providers/:id/check`, `/users/:id/action`, `/events/:id/resolve` and `/reports`. Paging is server-side, 50 records per page, with a bounded offset. Users and organizations are current account directories; dated event, job, sync, audit and export views use the requested window and timezone. Account actions require exact typed confirmation and cannot target platform owners. Reports export real CSV/XLSX/PDF aggregate observations and record export/audit history. No seller listing contents, order contents, original files, credentials or raw upstream error payloads are exposed.

Operational counts start when instrumentation is installed. DAU/WAU/MAU are observed authenticated account IDs, sampled with a daily event and five-minute last-seen updates; they are not exact current online sessions. Request counts and latency are best-effort, especially after serverless responses. Unknown worker health, usage, costs and absent histories stay explicitly unavailable. Failed login events do not store attempted email addresses. Logs contain structured categories, request UUIDs and normalized routes, without bodies, queries, IP addresses or tokens.

## Optional visitor measurement

`VISITOR_ANALYTICS_ENABLED=false` is the default and remains disabled in the current environment. Enable only after publishing the actual privacy notice and arranging the documented retention process. `/api/visitors/config` controls the public consent UI. With collection enabled, no random identifier is created before opt-in; DNT/GPC override consent and obvious bots are filtered. Browser IDs rotate after 30 days; visit sessions use a random sessionStorage identifier renewed after 30 minutes of inactivity. Server-side HMACs use `ANALYTICS_HASH_KEY`, or the existing encryption key with domain separation. No device fingerprint or IP is collected. Counts represent consenting browser IDs, not people. Storage clearing and rotation affect returning-visitor estimates. Only allowlisted public paths and referrer hostnames are recorded. Signup attribution requires both consent and the feature flag. Withdraw consent in Privacy choices. Historical visits/conversions are not reconstructed.

Popular pages include session-landing counts derived from the first observed event in each random session. Trends support day/week/month and UTC, Asia/Calcutta or America/New_York. Collection and signup attribution are best-effort and must not be used as billing or accounting evidence.

## AI provider configuration

NVIDIA and Groq settings support model/task routing intentions, priority, token limits and optional manually sourced price estimates. Credentials are encrypted with the existing server-only AES-256-GCM key; APIs return a short credential fingerprint and configuration status only. Saving does not execute inference. An explicitly confirmed connection check uses only fixed HTTPS model-list endpoints with a timeout, records status/latency, and does not imply model capability or billing access. No provider credentials were configured and no paid or inference request was made. Automatic routing, limit enforcement for future inference and actual token/cost accounting remain future work.

Primary references checked 15 October 2026: [Groq model API](https://console.groq.com/docs/models), [NVIDIA API overview](https://docs.api.nvidia.com/nim/reference/llm-apis), [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa/totp). No prices are hardcoded.

## Retention and deployment

Retention is a preview only: operational events older than 30 days, visitor events older than 90 days, and eligible completed original bulk files older than 90 days are counted. Nothing is automatically deleted. Unresolved Amazon submissions must be reconciled before any retention workflow. No Cron schedule, deployment, provider inference, payment flow or Amazon write was enabled. See SERVERLESS_READINESS.md for the bounded dispatcher and remaining daemon-only work.
