# SellerPiece engineering guide

## Start here

Read [the development handoff](docs/DEVELOPMENT_HANDOFF.md), actual `git status`, branch/HEAD and relevant source/tests before editing. Respect nested `AGENTS.md` files if introduced. Preserve unrelated uncommitted work; stage explicit paths and review the staged diff. Do not reset, discard or overwrite another task's changes. Use `codex/` for new branch names unless instructed otherwise.

Treat implementation, experiments and plans separately. The verified R3 foundation is dormant; a target-contract paragraph is not proof of implementation. Read [R3 status](SELLERPIECE_REPRICER_R3.md) and [machine evidence](reports/r3-verification.json) before extending it.

## Product and architecture

SellerPiece is an independent **Amazon-only** seller platform: listing/research/bulk tools, inventory, financial analytics/cashflow/reports, repricer and PPC. Preserve the existing UI and working modules. Do not add marketplaces, payments or subscriptions to repricer work.

React/TypeScript/Vite frontend (`src/`), Express/TypeScript backend (`server/`), shared domain calculations (`src/domain/`), Supabase/PostgreSQL for live data. Clearly labeled fixture mode uses local synthetic files. Historical package/branding identifiers are not a reason for unrelated renaming. [Architecture](ARCHITECTURE.md) contains historical sections; the handoff and recent phase reports identify current limits.

Core `owrztiubkhgfnsyiczzi` is authoritative for application data and Supabase Auth. Additional projects `cciccdynztlmujiudkcu` and `cmveqcqjfhwlpcgwqhks` are isolated SellerLayer development labs, not production replicas or failover. Verify identity/ownership before remote operations. Never copy production seller credentials or financial records into labs; do not force distributed routing without measured benefit.

## Authorization and secrets

Preserve verified Supabase Auth, secure server sessions, membership-authorized workspace switching and tenant RLS. Derive tenant/actor from authenticated identity, never trust submitted workspace IDs. Mutations require server-side permission checks; privileged RPCs remain service-only with explicit grants. Test independent populated tenants and direct unauthorized access, not just UI hiding.

Keep service credentials, tokens, SMTP passwords and encryption material server-only and outside Git, browser bundles, logs, screenshots and reports. Do not request secrets in chat. Use existing secure configuration; never include private environment-file contents or personal data in documentation. See [Auth](AUTHENTICATION_GUIDE.md) and [Supabase integration](SUPABASE_INTEGRATION.md).

## Financial and marketplace safety

Preserve shared integer-minor-unit/BigInt calculations and explicit currency; no cross-currency aggregation. Do not alter established formulas or weaken R1 validation without separately documented, tested justification. Reuse the existing engine and seven strategies: **Maximize profit, Maximize sales, Liquidation, Match lowest, Undercut lowest, Featured offer, Sales velocity**.

Actionable recommendations must validate complete reviewed financial models, current COGS/effective dates, correct fee tiers/tax/revenue assumptions, contribution floor, exact seller/SKU/ASIN/marketplace/currency binding, fresh observations, enrollment, protected scopes, boundaries, cooldowns, movement/daily limits and approvals. Legacy PPC cost estimates are not verified repricer models. Preserve immutable model/decision history and approval-time revalidation. Simulation evidence stays labeled and fixture-only.

Protected products, manual approvals and emergency stop must remain effective across every reader/writer, including listing protection. **No live Amazon price changes, publishing activation, autonomous marketplace price-write workers or PPC spending changes.** Keep provider gates off; an existing server/provider method is not authorization to invoke it.

AI is optional. Manual/local workflows must remain usable without it. No paid AI calls in this repricer work; live provider tests require explicit owner-approved scope and budget. Do not infer current spending approval from historical test permissions. Preserve existing budget reservations/accounting.

## Persistence and migration rules

Unactivated tenants retain legacy full automation-state persistence. R3.1/R3.2 development integration adds authority-aware hydration, compact UI receipts, scoped decision persistence and cursor histories; see [current integration status](SELLERPIECE_R3_1_R3_2.md) and `reports/r31-verification.json`. `server/automation-v3-repository.ts` owns bounded assignment/pause/price-limit edits; `server/automation-v3-actions.ts` owns critical actions. Read the recorded verification limits before treating this as accepted. `SELLERPIECE_R3_ENABLED` defaults off; do not enable it or activate production tenants as a convenience.

For an explicitly activated synthetic tenant, normalized records own state; the archive is not another writer. Preserve per-listing/configuration CAS, stable intent receipts, immutable histories, input invalidation and transactional audit. Do not bypass legacy fences or silently fall back to stale canonical JSON. Rollback must materialize current normalized data, not resurrect the original archive.

Use additive version-controlled migrations with bounded operations, explicit authorization/grants, indexes and rollback verification. Check current Supabase documentation/CLI help when changing its APIs or migrations. No destructive resets, production cutover or core migration without separate explicit authorization. Before authorized production changes, verify the project/version, create recoverable backups outside it, test restoration, inspect dependencies and approve a rollback/canary plan. A source hash or isolated synthetic backup does not prove a current production backup exists. See [R2.5 readiness](SELLERPIECE_R2_5_DEPLOYMENT_READINESS.md) and [migration guide](DATABASE_MIGRATIONS.md).

## Development and verification

Use TDD for new logic/bug fixes: reproduce failure, implement the smallest change, then run relevant regressions. Preserve existing financial/PPC/listing/Auth/image assertions, timeouts and screenshot tolerances. The historical image timeout is intermittent with **unconfirmed cause**; investigate if reproduced, do not declare a permanent fix from passing reruns.

Common commands from repository root:

```text
npm test -- --maxWorkers=1
npx vitest run tests/automation-v3-database.test.ts tests/automation-v3-repository.test.ts tests/automation-v3-http.test.ts --maxWorkers=1
npm run test:e2e
npx tsc --noEmit
npm run build
npm run lint
npm audit --json
```

`npm run db:test` covers only `tests/database.test.ts`, not every database/security suite. Playwright config starts isolated test servers; use the handoff for ports and fixture behavior. Run the full relevant suites before claiming completion; record failures/limits honestly. Documentation-only handoffs need reference/diff/evidence validation, not a new claim that historical test suites were rerun.

**Startup caution:** `npm start` and `npm run server` execute `server/index.ts`, which starts a bulk worker. For read-only/built smoke checks use an isolated `createApp` + synthetic `FixtureStore` helper without that entrypoint; never start production-backed workers accidentally. Do not start servers or run mutating cloud/native qualification scripts merely to prepare a handoff.

Report reproducible measurements, separating calculation, embedded DB, cloud SQL and complete application HTTP. Client SQL round trips are not internal query counts; sampled RSS is not peak memory. Preserve initial/failed results and benchmark alone when comparing timings. Local edit gains do not establish repricing throughput or production savings.

## Durable context

Keep [the handoff](docs/DEVELOPMENT_HANDOFF.md), [test results](TEST_RESULTS.md) and relevant phase reports current after implementation. Evidence lives in `reports/`; synthetic qualification/benchmark sources in `tests/`, `scripts/`, `benchmarks/`; migrations/rollback in `supabase/`. Ignored scratch/backups are not portable evidence. Do not rewrite prior evidence/manifests just to make old results look current. Commit verified work with accurate implemented-versus-unfinished status.

## Project workflow and instruction precedence

Use the following precedence for SellerPiece work:
1. System, host and security requirements.
2. Explicit owner authorization and task scope.
3. SellerPiece business, financial and security invariants.
4. This engineering guide and applicable nested engineering rules.
5. [DESIGN.md](DESIGN.md) for visual and interaction requirements.
6. Approved task-specific specifications.
7. Relevant reviewed third-party skills.
8. General external design inspiration.

Document a material conflict and follow the higher-authority requirement. Installed tooling grants no additional authorization. Select skills using [routing and definition of done](docs/AGENT_SKILL_ROUTING.md). Use the [visual verification standard](docs/VISUAL_VERIFICATION_STANDARD.md) for UI work and [setup](docs/AGENT_SKILLS_SETUP.md) for tool changes. Verify reported outcomes and distinguish historical evidence from current acceptance.
