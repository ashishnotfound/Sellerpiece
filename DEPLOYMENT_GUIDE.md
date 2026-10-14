# Deployment guide

The app runs locally against the existing cloud project. No public hosting deployment, subscriptions, checkout or payment gateway has been created.

Install locked dependencies, run `npm run build`, then `npm start`. Express serves built pages and `/api` on loopback port 3001. `npm run dev` provides Vite on port 5173 and proxies API calls. The actual private environment is already configured with live mode; `.env.example` has placeholders only.

For broader testing:

- Configure custom SMTP and verify controlled signup/recovery delivery. Free-provider mail restrictions remain and delivery is unverified by agreement.
- Set `APP_URL` to the exact HTTPS deployment origin and replace the local Supabase site/redirect URLs for `/verify-email` and `/reset-password`. Secure cookies depend on HTTPS. Configure any reverse-proxy trust boundary narrowly and validate rate-limit IP handling.
- Complete legal templates with operator identity/contact/jurisdiction and provide a real support channel in invitations.
- Approve only reviewed accounts through trusted administration; never expose service keys or disable tenant RLS.
- Establish monitoring, continuing backups and restore procedures. The verified pre-reset local backup is not a continuing production backup policy; preserve it and make a controlled offline copy.

Keep `AMAZON_AUTHORIZATION_VERIFIED=false` while public registration is under review. Live pricing/bid/budget execution remains separately prohibited. Provider consent/reconciliation and durable background workers require independent validation.

Before release run tests, lint, build, browser checks and the controlled cloud verifier. The latter checks the exact project, generates reserved test identities without sending mail and removes them afterward. Use only fresh keys/passwords for deployment/recovery; retired keys are revoked. Do not commit `.env`, backup payloads or privileged credentials.
