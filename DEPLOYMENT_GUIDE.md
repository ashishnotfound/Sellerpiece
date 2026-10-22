# Deployment guide

## Phase 3B deployment note

Local build/API/browser verification does not deploy this release. Both listing-media migrations are applied and private bucket setup is verified on `owrztiubkhgfnsyiczzi`. Reproduce with `scripts/setup-listing-media.ts` only against the intended project; it refuses a different hostname. Keep credentials server-side. Upload decoding uses pinned native Sharp on Node; verify native dependency packaging before any serverless deployment. The new Mass Submit processor is bounded/resumable but client-driven, not an autonomous deployed scheduler. Private image publication and live Amazon writes remain blocked. See [Phase 3B](SELLERPIECE_PHASE3B.md).

## Phase 3A deployment note

The AI/research migration is applied to existing `owrztiubkhgfnsyiczzi`; frontend/API changes are locally verified, not publicly deployed. Preserve service-role/encryption secrets only on the server. The existing serverless include-files configuration now includes the small diagnostic PNG; verify artifact packaging before deployment. Do not enable workspace inference or raise global budgets implicitly during deployment. Fixed provider endpoints, explicit approved prices, atomic SQL reservations and the AAL2 owner gate are required. Review provider privacy terms and choose a retention policy before public production use. See [Phase 3A](SELLERPIECE_PHASE3A.md); prior hosting/Cron limitations remain.

The app runs locally against the existing cloud project. No public hosting deployment, subscriptions, checkout or payment gateway has been created.

Install locked dependencies, run `npm run build`, then `npm start`. Express serves built pages and `/api` on loopback port 3001. `npm run dev` provides Vite on port 5173 and proxies API calls. The actual private environment is already configured with live mode; `.env.example` has placeholders only.

For broader testing:

- Configure Gmail SMTP privately as documented in EMAIL_DELIVERY_GUIDE.md, deploy templates, obtain sending authorization and verify received signup/recovery messages. Public delivery is not yet verified.
- Set `APP_URL` to the exact HTTPS deployment origin and replace the local Supabase site/redirect URLs for `/verify-email` and `/reset-password`. Secure cookies depend on HTTPS. Configure any reverse-proxy trust boundary narrowly and validate rate-limit IP handling.
- Complete legal templates with operator identity/contact/jurisdiction and provide a real support channel in invitations.
- Signup is public; email confirmation is mandatory. Never expose service keys or disable tenant RLS. Suspension remains available through trusted administration.
- Establish monitoring, continuing backups and restore procedures. The verified pre-reset local backup is not a continuing production backup policy; preserve it and make a controlled offline copy.

Keep `AMAZON_AUTHORIZATION_VERIFIED=false` while public registration is under review. Live pricing/bid/budget execution remains separately prohibited. Provider consent/reconciliation and durable background workers require independent validation.

Before release run tests, lint, build, browser checks and the controlled cloud verifier. The latter checks the exact project, generates reserved test identities without sending mail and removes them afterward. Use only fresh keys/passwords for deployment/recovery; retired keys are revoked. Do not commit `.env`, backup payloads or privileged credentials.


## Phase 2.5 deployment preparation

SERVERLESS_READINESS.md documents the Vercel Node entrypoint, 4.5 MB platform payload limit, 3 MiB snapshot limit, bounded secret-protected dispatch and undeployed Edge/Cron examples. No deployment or schedule is active. Do not replace the persistent worker until long feed preflight/submission and financial/Ads sync have resumable replacements. Configure independent machine secrets in provider settings only; do not commit them. Optional visitor tracking remains false until its real privacy notice and retention process are configured. Enroll the verified platform owner's authenticator at /admin. Preserve server-only encryption/service credentials, explicit redirect origins, TLS and existing RLS. No paid service or Amazon write is enabled by these files.
