# SellerLayer authentication

Registration is open to everyone. Signup provisions a distinct empty owned workspace; profiles now default to approved access without administrator review. Supabase email confirmation remains mandatory. Both API and RLS reject unconfirmed accounts, even with a managed session. Suspension remains an independent security control. User metadata never grants roles or ownership.

Signup opens the professional /verify-email page. Resend enforces one request per normalized address per minute and five per IP per hour, plus existing Auth/provider limits. Unknown/already verified addresses receive a neutral response. These process-local limits need a shared store before a multi-instance deployment.

An explicit button consumes confirmation links, protecting against application page prefetch. Invalid, expired and previously used links offer resend/login. Provider errors in query/fragment are safely summarized. Sensitive URL parameters are removed from browser history. After verification the server chooses onboarding or the application using the user's own profile; no client-controlled external redirect is used.

AES-256-GCM encrypted HttpOnly, SameSite=Lax cookies, HTTPS Secure cookies, server refresh, 14-day session persistence, origin checks and managed-session revocation remain intact. Browser storage contains workspace selection and verification email/cooldown only, never Auth tokens or secrets. RLS requires verified ownership, a real managed session and tenant membership.

Default Supabase signup/recovery messages use PKCE and require the initiating browser's sealed verifier. Custom signup/recovery/magic-link templates use one-time token hashes. Change-email uses Supabase's ConfirmationURL and double confirmation; magic-link and email-change request interfaces are not currently exposed. Recovery creates a separate 15-minute sealed session that cannot read seller data. Only this session can reset a password. Reset globally signs out sessions and returns to login.

Five editable SellerLayer HTML templates are in supabase/templates/. See EMAIL_DELIVERY_GUIDE.md for exact Gmail setup and supported deployment. Current remote state: signup open, confirmation mandatory, no SMTP credentials, no active SellerLayer templates or password-change notifications. Actual delivery and signup/recovery using received messages remain unverified. No test email was sent or cloud user deleted during this email task.
