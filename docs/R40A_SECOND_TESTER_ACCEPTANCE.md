# R4.0A second testing address admission

30 October 2026. The owner explicitly authorized the exact second testing address identified in the signup-denial investigation. Its value and all existing admission lists remain private.

## Configuration completed

The existing `sellerpiece-staging` project (`prj_hsOvmCBoFrjjlsCWCSpuWwrtQvGz`) now includes the address in Preview `STAGING_ALLOWED_EMAILS`. The variable remains sensitive and Preview-only. Vercel cannot return its previous sensitive value, so the retained final provisioning input was bound to the exact current variable ID and unchanged update-time receipt before appending. All earlier addresses were preserved; the count changed from one to two. The old input, updated input and metadata receipt remain in ignored private local files for recovery.

Dev B `cmveqcqjfhwlpcgwqhks` received one idempotent insertion into its existing private admission table. The transaction asserted that the restriction was enabled, every previous entry remained and the only count delta was this address. Anonymous/authenticated browser reads remain denied. No schema, grants or application-account records were changed.

The unchanged verified runtime `d8f01597b33faad704a2bce50d51aee2a00178cd` was redeployed as READY Preview deployment `dpl_29ywxyevwvmtQhV5fXxRRV3kJ7Ej`. The stable alias resolves to it. Both actual/stable hosts pass configuration and access checks: the intended address passes admission and reaches the normal credentials check; uninvited signup and wrong-origin requests remain 403; signed-out workspace access remains 401. The testing account still does not exist. No signup or confirmation message was attempted for this address by the agent.

## Specific email-delivery blocker

Dev B has no custom SMTP host configured. The intended testing address is not a member of its Supabase organization. [Supabase's default sender only permits organization team addresses](https://supabase.com/docs/guides/auth/auth-smtp), so inbox verification for this address is blocked by that delivery policy. This is verified configuration/membership evidence, not a fabricated successful delivery or an observed send attempt. Email confirmation remains required. No SMTP, organization membership, Auth policy, Core, Dev A, production, Amazon-write or worker setting was changed.

An approved custom SMTP sender must be configured in **Dev B only** before this address can perform a genuine inbox test. Do not add project/organization permissions merely to bypass the sender restriction, disable confirmation, use admin-created accounts or treat a synthetic provider test as acceptance. Admission is ready; delivery and owner acceptance are not.

## Owner browser test, once email delivery is available

1. Open a fresh private browser window at https://sellerpiece-r34-private-reyostore9.vercel.app/signup. Use the exact newly admitted testing address and choose your own password of at least 12 characters. Keep the password private.
2. Submit the form once. Expect the inbox screen. If email delivery fails, retain the visible error and stop; do not interpret repeated signup as password recovery.
3. Open the newest verification email and follow its link. It should automatically establish the session and open business onboarding without a separate manual login. Do not share the token-bearing link.
4. Complete business onboarding. On optional Amazon setup, choose Skip for this acceptance test. Expect the dashboard, then reload and confirm it remains signed in.
5. Report the actual screens reached and any visible error. If email confirmation requires manual login or reopens signup, the automatic flow has not passed acceptance. Genuine receipt, automatic transition, onboarding and session behavior must be recorded from the owner's browser before marking R4.0A accepted.

The sanitized operator receipt is `reports/r40a-second-admission.json`. This was configuration-only work; the earlier 548 automated/75 browser regression results describe the unchanged runtime and were not rerun here.
