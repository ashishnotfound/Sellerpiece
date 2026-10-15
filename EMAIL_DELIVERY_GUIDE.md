# SellerLayer Gmail SMTP

## Status

Project **reyo-image-host**, ref **owrztiubkhgfnsyiczzi**, verified 15 October 2026: Gmail SMTP uses smtp.gmail.com:465, sellerlayer@gmail.com and SellerLayer. All five remote templates exactly match the editable repository files; password-change notification is enabled. Public signup is open and email confirmation is mandatory. After replacing the initially rejected App Password, the recipient confirmed signup email receipt and completed verification/onboarding. Recovery mail was requested successfully, but the recipient clarified that Update password had not been submitted; reset/new-password login and the resulting security notification remain pending. Independent API checks passed verified login, owned workspace access, cookie persistence, session refresh, local-session logout revocation; the original test password still works until reset is submitted. No users were deleted, no reset/purchase occurred and no password was exposed. See reports/auth-email-live-flow.json. Public HTTPS hosting, external-recipient delivery and independent received-message rendering remain unverified.

## Private manual setup

1. Sign into **sellerlayer@gmail.com**. Turn on Google Account → Security → **2-Step Verification**. Open [App Passwords](https://myaccount.google.com/apppasswords) and create one named **SellerLayer Supabase Auth**. Never use the regular Gmail password. If App Passwords is unavailable, check Google's account restrictions. [Google instructions](https://support.google.com/accounts/answer/185833).
2. Open [this project's SMTP settings](https://supabase.com/dashboard/project/owrztiubkhgfnsyiczzi/auth/smtp), under **Authentication → Email → SMTP Settings**. Enable custom SMTP and enter these fields together:

| Field               | Value                                                            |
| ------------------- | ---------------------------------------------------------------- |
| Sender email        | sellerlayer@gmail.com                                            |
| Sender display name | SellerLayer                                                      |
| SMTP host           | smtp.gmail.com                                                   |
| SMTP port           | 465                                                              |
| SMTP username       | sellerlayer@gmail.com                                            |
| SMTP password       | Google App Password, entered only in the private Dashboard field |
| Transport           | SSL/TLS on port 465, handled by Supabase for the configured port |

3. Save. For a genuine TLS/submission failure, investigate **587 / STARTTLS** with the same credentials; do not disable TLS or certificate checks. [Google SMTP guidance](https://support.google.com/a/answer/176600).
4. Tell Codex that the settings are saved, without sharing the password or a screenshot containing it. **Explicitly authorize one test email** to sellerlayer@gmail.com or another controlled inbox. Configuration alone is not sending authorization. Supply another controlled mailbox separately to test external delivery.

For a gmail.com sender, Google manages domain SPF, DKIM and DMARC. No custom domain or DNS changes are needed. Keep the sender exactly the authenticated Gmail address.

## Deploy templates after saving SMTP

Refresh the private snapshot with `powershell -NoProfile -File scripts/inspect-auth-email-config.ps1`. It verifies project identity using the existing Windows Supabase CLI credential and prints non-secret status only. Run `npx tsx scripts/prepare-auth-email-deploy.ts` to prepare an ignored partial configuration. Templates are included only if a configured SMTP credential exists. Preparation does not deploy or send email.

```powershell
npx supabase config push --project-ref owrztiubkhgfnsyiczzi --workdir .testdata/auth-email-deploy --yes *> .testdata/auth-email-config-push.private.log
if ($LASTEXITCODE -ne 0) { throw 'Auth configuration push failed; inspect private output securely' }
powershell -NoProfile -File scripts/inspect-auth-email-config.ps1
```

Prefer saving the password in the Dashboard so the partial config preserves undeclared SMTP fields. Alternatively use only the ignored `.env` names in `.env.example`, with `SMTP_SENDER_VERIFIED=true` after confirming ownership. Prepared config/output can contain secrets and must stay ignored/private. Never use frontend variables. Never push the full default local configuration to the cloud. Recheck active subjects/content after deployment.

## Editable email files

| Email            | File                                     | Subject                                  |
| ---------------- | ---------------------------------------- | ---------------------------------------- |
| Confirm signup   | supabase/templates/confirmation.html     | Verify your email address \| SellerLayer |
| Reset password   | supabase/templates/recovery.html         | Reset your SellerLayer password          |
| Change email     | supabase/templates/email_change.html     | Confirm your SellerLayer email change    |
| Magic link       | supabase/templates/magic_link.html       | Your secure SellerLayer sign-in link     |
| Password changed | supabase/templates/password_changed.html | Your SellerLayer password was changed    |

Navy/blue styling, inline CSS, fluid presentation tables, accessible buttons, fallback URLs and security messaging are original. No tracking pixels or hardcoded authentication tokens are included. Official variables are `.SiteURL`, `.Email`, `.TokenHash`, `.ConfirmationURL` and `.NewEmail`. Change-email preserves double confirmation. Magic-link and email-change request interfaces are not currently exposed; their templates are prepared. Password-change notification becomes enabled when the SMTP-backed configuration is deployed.

Edit HTML directly; deployment copies those files. `scripts/build-auth-emails.ts` is optional and overwrites all five templates. To add a logo, set `AUTH_EMAIL_LOGO_URL` to a public HTTPS image without credentials and regenerate. A text wordmark is used otherwise. [Supabase template reference](https://supabase.com/docs/guides/auth/auth-email-templates).

## Redirects

Current Site URL is `http://127.0.0.1:5173`, with exact callbacks `/verify-email` and `/reset-password` on that origin. Signup/resend uses verify-email; recovery uses reset-password. No wildcard or unrelated website is allowed. Local messages must be opened on the computer running this app. For production, supply the actual authorized HTTPS origin, update `APP_URL`, Site URL and both exact callbacks, then deploy the partial configuration. No production domain has been invented. A future email-change interface must use the exact verify-email destination and a server-bound flow.

## Real delivery acceptance

After private SMTP setup and explicit recipient authorization: send one real signup request; observe Inbox/Spam delivery, sender, subject and received HTML; follow verification; complete onboarding and reload; prove pre-verification login fails. Test resend after 60 seconds, invalid/used/expired links, recovery, new/old-password behavior, session revocation and security notification. Do not delete an existing account or bypass confirmation to make a test pass. If the chosen inbox is already registered, use a user-authorized fresh identity.

The controlled Gmail recipient confirmed signup arrival and completed verification. Recovery delivery/reset/security notification still await completing the reset form. Independent API checks complement that user evidence. An accepted send request alone is not inbox-delivery evidence. Received HTML across Gmail/Outlook clients has not been independently inspected; mobile/desktop browser previews and contrast tests passed.

## Capacity and future provider migration

Gmail is suitable for initial controlled testing, with account quotas and anti-abuse restrictions, rather than guaranteed transactional capacity. Google documents a consumer limit above 500 emails/day and possible 1–24-hour restrictions; SMTP/account limits may be lower. [Gmail limits](https://support.google.com/mail/answer/22839). Supabase also applies its [Auth email limits](https://supabase.com/docs/guides/auth/auth-smtp); do not bypass them.

A future transactional provider replaces only Supabase SMTP credentials/sender; Auth endpoints, RLS and templates remain intact. Obtain approval for charges. For a custom domain, publish the exact provider-issued DKIM records, merge its SPF include into a single SPF TXT record, and add `_dmarc` with a reviewed monitoring policy such as `v=DMARC1; p=none` before enforcement. Add `rua` only for a controlled reporting address. Never invent a DKIM key, SPF include or domain; verify alignment through a received message before switching public traffic.
