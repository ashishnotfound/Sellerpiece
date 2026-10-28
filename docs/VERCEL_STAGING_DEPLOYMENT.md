# SellerPiece protected Vercel staging

## Actual destination

- Private repository: [ashishnotfound/Sellerpiece](https://github.com/ashishnotfound/Sellerpiece), branch `staging/r3.4`.
- Authorized team: `reyostore9-9227s-projects`, ID `team_iNcQ5N0Y2shi0LXRT5QH9lB9`.
- Dedicated project: `sellerpiece-staging`, ID `prj_hsOvmCBoFrjjlsCWCSpuWwrtQvGz`, Hobby plan; no paid upgrade.
- Stable verified Preview alias: [private staging](https://sellerpiece-r34-private-reyostore9.vercel.app).
- Supabase: Dev B `cmveqcqjfhwlpcgwqhks`, organization `qqtqilrwtopzovnsgock`, public/private application schemas. Previous named experiments remain intact.

The connector's different team denied creation; the owner selected the CLI team. Git linking succeeded after the owner connected `ashishnotfound` to that exact CLI account. Keep repository visibility private and Vercel Standard Protection enabled (`prod_deployment_urls_and_all_previews`). Unauthenticated requests must redirect to Vercel login. The visible Vercel login page is not a SellerPiece signup failure; pass this gate before registering inside the application.

## Runtime and configuration

Vite builds the frontend. `server/serverless.ts` exports `createApp()` without `listen()` or daemon startup; esbuild bundles internal TypeScript imports into `dist-server/staging.mjs`. The tracked `api/index.mjs` wrapper imports that artifact. External packages remain normal Node dependencies. Node 24 runs the function in Mumbai, with a 60-second maximum duration. API rewrites reach Express; application paths reach the SPA. Never deploy `server/index.ts`, which starts a bulk worker.

The remote payload excludes local secrets, untracked skills, fixture data stores, backup directories, reports, tests and qualification scripts. Local full-repository typechecking/tests remain required. Runtime reference JSON files are explicitly included. The generated server bundle is excluded from source lint, like the frontend build output.

Configure **Preview only**: `APP_MODE=live`, `SELLERPIECE_STAGING=true`, `APP_URL` equal to the stable alias, exact `STAGING_ALLOWED_EMAILS`, Dev B URL/public key/service key, and a fresh server-only encryption key. Service keys and encryption material use Vercel sensitive variables. Do not prefix them with `VITE_`, print values, or commit environment files. No production variables were configured. R3/R33/resident/worker/provider flags stay false; `DISPATCH_SECRET` must be absent. Startup rejects Core, production environment, missing credentials and active provider/worker gates. A validated Vercel branch hostname is a fallback only when explicit APP_URL is absent; request headers never determine callback origins.

The database allowlist is enforced in the Auth signup trigger and active-session/RLS lookup. The server's exact email allowlist is an additional check. Remove testers from **both** layers; retain the owner. Already-issued JWTs lose direct database access when the database allowlist is revoked. No browser role can read/change the private policy tables.

Dev B's Auth site URL and exact verification/reset redirects point to the stable alias; email confirmation stays enabled. Built-in SMTP is not a verified custom email service. The original configuration snapshot is outside Git. Config push PATCHes supplied values: explicitly restore changed values; omitting a key is not a reset.

## Release procedure

1. Run relevant tests, full typecheck/lint/build and secret scans. Stage explicit paths, review and commit. Push without force and compare local/remote SHA.
2. Deploy a clean checkout of that pushed SHA. Automatic Git deployments are disabled with `git.deploymentEnabled=false`.
3. Use an **explicit Preview environment**, for example `npx vercel@65.5.0 deploy --environment preview --yes --scope reyostore9-9227s-projects`. Never use `--prod`, promote or rely on an implicit target. The first implicit attempt selected production and failed its build; no successful production deployment resulted.
4. Inspect the returned deployment's READY state, Preview environment and Git SHA before assigning the stable staging alias to it. Do not invent a URL from a project name.
5. Probe frontend and `/api/health`, `/api/config`, unauthorized workspace access and actual authenticated persistence. Verify protection without an automation credential too. Preserve failed attempts.
6. Use `vercel curl` for authenticated inspection or the linked project's short-lived development OIDC header for browser automation. Never print tokens or disable protection. Do not paste protection bypass URLs into reports.

The current Git integration's production-branch metadata is `staging/r3.4`, because this was the empty repository's first branch. This metadata is not permission to deploy production. Keep automatic deployment disabled and explicitly select Preview; server startup also rejects a production environment. Do not change this configuration or promote a build as a shortcut to testing.

During finalization, a clean CLI upload of the recognized GitHub author's commit was blocked by Vercel's author-admission check. Building the same pushed SHA through the project's existing GitHub connection succeeded, without rewriting author identity or changing access rules. The REST API currently rejects `target:"preview"`; its documented legacy non-production target is `"staging"`. Use the verified project/repository IDs and exact `gitSource.sha`, then verify the returned commit and successful Preview-only startup before assigning the private alias. Do not infer the target from this branch's production-branch metadata. See the [official request model](https://github.com/vercel/sdk/blob/main/docs/models/createdeploymentrequestbody.md).

That legacy API target returns `TRUSTED_SOURCES_ENVIRONMENT_MISMATCH` to the local development OIDC header. Vercel's authenticated `curl` path works and was used to check the frontend, backend, missing-session denial, foreign/revoked tester admission and protected access. `scripts/verify-r34-deployment.ts` remains the original OIDC probe and does not support this target's authentication mismatch; use authenticated CLI HTTP inspection instead for this deployment. Do not broaden Trusted Sources or disable protection to make that probe pass. This automation limitation is separate from the owner's Vercel login and SellerPiece signup.

## Recovery

Keep the previous known-good **Preview** deployment. To recover, explicitly reassign the private staging alias to that Preview and recheck backend/config/authentication. Do not run a production rollback/promote command. Database rollback is separate: snapshot current staging data first, drain development operations, and test `supabase/rollback/r34_staging_access_policy.sql` before `r34_account_provisioning.sql` in an isolated clone. Rolling back admission makes public registration unrestricted and is not suitable for leaving private staging online; retire access first. The native clone verification retained data through both rollbacks.

The logical application backup exports actual Dev B table rows and catalog definitions in a repeatable-read snapshot outside the database and restores every application table into an isolated native clone. Generated columns are recomputed; canonical row multisets must match, and all application foreign keys are audited independently after restoration. An injected missing Auth reference must be detected. Referenced Auth IDs/email-confirmation metadata are reconstructed, not real Auth secrets/sessions. The qualified snapshot has inactive R3 tenants; sequence positions and activated-R3 history recovery are not qualified by this R3.4 check. It excludes full infrastructure/Storage recovery. It is not a Core or production backup. Review restored admission lists before exposing a recovered environment. Never reset Dev B or delete prior experiment schemas to recover staging.

## Verified references

[Vercel Node runtime](https://vercel.com/docs/functions/runtimes/node-js), [Node configuration](https://vercel.com/docs/functions/runtimes/node-js/advanced-node-configuration), [Git deployment configuration](https://vercel.com/docs/project-configuration/git-configuration), [protected deployment access](https://vercel.com/docs/cli/curl), [Supabase sessions](https://supabase.com/docs/guides/auth/sessions).
