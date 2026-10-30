# R4.0A signup admission explanation

30 October 2026. Repository `E:\sellerboard`, branch `codex/r4-0a-owner-amazon`, baseline `74e7bb1`. This is a targeted staging UX/error diagnosis correction, not R4.0B or an access-policy change.

## Cause and evidence

The owner-provided testing address is denied by the deployed `assertStagingEmail` guard and absent from Dev B's enabled database admission policy. Its value and all allowlists are deliberately omitted from this report. A same-origin hosted signup reproduced HTTP 403 with `Private staging access is restricted to authorized testers`. A separate incorrect-origin request returned HTTP 403 with `Origin not allowed`. Signup invokes the email guard before creating confirmation state or calling Supabase signup, so this rejection is not a database bootstrap, mail delivery, password or confirmation failure. No account was created by these denied probes.

The CLI-authorized request logs show ten signup POST 403 responses in the retained twelve-hour window on deployment `dpl_GrPBX7G1eB2Ns1kTD6uasMi8QWQW`, with WAF allow. Those records do not contain the submitted email or response body and cannot independently identify the rejecting guard; the controlled response reproduction and source establish that distinction. Available application logs report optional telemetry unavailable, not a signup-specific cause. The MCP log connector's team access was denied; the existing team-scoped CLI supplied authorized logs. No paid log upgrade was made.

`APP_URL`, read from the exact existing Preview variable, equals `https://sellerpiece-r34-private-reyostore9.vercel.app`. Hosted configuration identifies live staging and Dev B `cmveqcqjfhwlpcgwqhks`. The allowlist variable exists as a sensitive Preview setting; its contents cannot be retrieved and were not exposed. The exact-address runtime rejection verifies effective server admission. A boolean-only read confirms the address is not in the enabled Dev B admission table. Core and Dev A were not inspected or changed for this fix.

## Change

Public signup previously never initialized the public configuration, so a staging-only invitation notice could not render reliably. Signup now loads that configuration without fetching workspace data, shows invitation guidance before submission and explains configuration failure. It no longer promises unrestricted testing access after email verification on staging. Server errors remain visible with entered form values retained.

Email-admission denial returns `STAGING_EMAIL_NOT_ADMITTED`; origin/cross-site denial returns `ORIGIN_NOT_ALLOWED`, with separate plain-language recovery guidance. Safe structured logs identify the guard/code without recording email, credentials, request bodies, tokens, allowlists or origin values. Both existing guards remain mandatory. No admission list, database schema, owner account, session/confirmation mechanism, tenant policy, Amazon gate, worker or financial formula is changed.

## Verification and acceptance

The new HTTP regressions first failed on the missing codes/messages, then passed. Admitted correct-origin signup still dispatches confirmation through the existing durable flow; a fresh browser exchange establishes a session and chooses onboarding in controlled provider tests. Non-admitted signup and wrong-origin/cross-site requests must fail before provider dispatch or capsule persistence and issue no session cookie. Browser tests cover invitation guidance, configuration failure, distinct error explanations, retained form values and existing confirmation/onboarding/Skip flows. Exact selected results and release identity are recorded in `reports/r40a-signup-verification.json`.

**Real owner acceptance remains pending.** The supplied testing address has not been admitted in either gate; no arbitrary registration was enabled. A genuine fresh inbox signup cannot be qualified until the owner explicitly authorizes the exact address at both gates and email delivery is supported. Supabase's default sender additionally restricts delivery to its organization team addresses; existing SMTP limits are not removed by this change. No synthetic or admin-created identity substitutes for actual inbox → verification → automatic session → onboarding acceptance. Existing R4.0A live Amazon acceptance restrictions remain.

Publish only the verified commit to the existing private GitHub branch and existing `sellerpiece-staging` project, explicit non-production `staging` target/Preview runtime. Retain the stable alias and all restrictions. Rollback is reassignment to the preceding known-good Preview; no database rollback is needed because this correction has no migration.

## Delivery

Runtime commit `d8f01597b33faad704a2bce50d51aee2a00178cd` is pushed to the existing private branch and READY as deployment `dpl_8u9vchK2tmyFLtMvqeLavPW1vzuF`, non-production target `staging`. The stable signup URL now resolves to this exact deployment. Both the actual deployment host and stable alias pass entry/configuration, signed-out API rejection, distinct admission/origin errors, invitation notice after reload and mobile-width checks. No account or email was created by these checks. The following evidence-only commit records delivery without changing runtime. Full qualification is 548 automated tests and 75 browser tests, with static/build/secret checks passing and audit zero; genuine inbox/owner acceptance remains pending. See `reports/r40a-signup-deployment.json` for exact source/target/check receipts.
