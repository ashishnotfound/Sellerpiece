# R4.0A evidence

`../r40a-verification.json` identifies the immutable deployed runtime SHA, qualification selections, limits and hashes. The following evidence-only Git commit is intentionally not the deployed runtime. No owner-account inbox acceptance or authorized Amazon read/import is claimed.

- `selected/automated.log`: full534-test/79-file pass; `selected/browser.log`: full72-test pass. Browser output includes expected negative-input error-boundary messages and Windows evidence-file watcher EBUSY warnings.
- `selected/history-isolated.log`: unchanged retained-history test passes after the earlier concurrent timeout. This does not prove its cause or permanent resolution.
- `selected/build.log`, `lint.log`, `types.log`, `audit.json`: static/build/audit selections. Successful TypeScript emits no text. `signup-protocol.log` covers the new installed-SDK flow; it also runs in the full suite.
- `attempts/`: retained initial failures, genuine regressions and harness errors. `automated-authoritative.log` is the concurrent history timeout; `automated-final.log` is the null flow-ID test-harness failure before the corrected full pass. Raw outputs intentionally retain trailing whitespace; code-only diff checks exclude this raw log directory.
- `../r40a-managed-sql.json` and `../r40a-confirmation-sql.json`: managed Dev B SQL checks, with synthetic data rolled back. Capsule service-role fixture initially attempted an intentionally ungranted UPDATE; it was corrected without widening privileges.
- `../r40a-hosted-actual.json`, `../r40a-hosted-alias.json` and `../r40a-hosted-browser.json`: bounded hosted entry/API and signed-out browser checks. Owner acceptance stays pending.
- `../r40a-security-advisors.json`: latest grouped56INFO/1WARN findings. Private tables intentionally have no browser policies; leaked-password protection remains disabled.

Hashes are SHA256 over UTF-8 text with CRLF replaced by LF. Runtime source hashes use `git show <verifiedRuntimeSha>:<path>`, not the working tree. Evidence hashes use the recorded files; the manifest excludes itself. Logs are raw except Git's normal LF storage. No private environment, raw deployment configuration, Auth tokens, passwords or provider credentials are evidence artifacts.

The initial manifest represented hashes as a filename-to-digest map. Four digest entries next to Auth/secret filenames triggered the generic credential rule. They were verified as computed SHA256 values and changed to explicit `sha256`/`path` records; the unchanged scanner passes. No new scanner suppression or historical ignore change was added.

Reproduce public hosted checks with `npx tsx scripts/verify-r40a-hosted.ts <verified-url> <runtime-sha> <private-deployment-metadata-json> <output-json>` and `npx tsx scripts/verify-r40a-browser.ts`. The first validates exact existing project, READY commit/target and frontend asset before access checks. The metadata file must remain private because Vercel responses can contain environment values. These scripts do not send owner signup mail or make Amazon calls. Do not rerun older mutating R3.4 synthetic qualification accounts; their access is deliberately revoked.
