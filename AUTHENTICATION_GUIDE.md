# Authentication guide

Use `/signup`, `/login`, `/forgot-password`, `/verify-email`, `/reset-password`, `/onboarding`, `/app` and `/account`. Signup requires a name, email, repeated password of at least 12 characters and acceptance of testing terms. The Auth trigger provisions a distinct empty owned workspace. User metadata never grants approval, roles or another seller's workspace.

Verified users are pending until the operator approves private testing. Review the exact Auth UUID in the project dashboard and update `public.account_profiles.approval` to `approved`, `pending` or `suspended` through trusted server administration or SQL editor. No public approval endpoint exists. Approved users choose business name, country/currency and timezone. Account settings edit their own name; workspace selection is checked against current RLS memberships.

Tokens are AES-256-GCM encrypted in an HttpOnly, SameSite=Lax `/api` cookie; HTTPS enables Secure cookies. Sessions persist up to 14 days and refresh server-side. Browser storage contains only workspace selection, never tokens or secrets. Mutation origin checks and Auth rate limits apply. Database policies require the managed session row, so captured JWT/cookie access is revoked after logout. Pending/suspended accounts cannot read seller data directly either.

Default Supabase emails use PKCE: open the link in the initiating browser and confirm it; `/api/auth/exchange` uses the encrypted server-held verifier. A different browser requires a new link. Optional custom SMTP templates in `supabase/templates/` use token hashes through `/api/auth/confirm`. They are not active remotely. Manual POST confirmation prevents the application's exchange from being consumed by page prefetching.

Verified recovery creates a separate 15-minute sealed session that cannot read seller data. Password reset globally signs out sessions and returns the user to login. A regular account session cannot reset a password through this endpoint. Provisioning recovery (`ensure_seller_account`) and onboarding RPCs are server-only and idempotent/actor-authorized.

**Email delivery remains unverified by user agreement.** The project's free default provider restricts recipients/rates and rejected custom templates. Configure SMTP and test delivery to a controlled mailbox before broader invitations. Email confirmation remains required; no fictitious verification or inherited SellerPlus identity is supplied. Cloud checks generate reserved test links without delivering mail and remove test accounts afterward.
