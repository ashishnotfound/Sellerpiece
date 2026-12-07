# SellerPiece dependency security review

The interrupted audit reported nine package entries. The saved follow-up reported 15 because updated registry metadata also counted the TypeScript ESLint chain. Several entries inherit one leaf advisory. Both the patched lockfile audit and the production-only audit report **six moderate, zero high, zero critical and zero low**.

## Patched advisory paths

| Advisory | Exposure and patch |
| --- | --- |
| [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | `eslint → cross-spawn` was 7.0.6. Windows batch-file launches with untrusted arguments were the relevant precondition. This package path is development-only and application upload requests never invoke ESLint. A scoped override installs 7.1.1 inside ESLint’s 7.x dependency range. |
| [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) | The same Windows development path could mis-handle argument boundaries under specific quoted input. The 7.1.1 override covers it. No application route passes request data to this launcher. |
| [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) | A separate Windows command parsing case affects dynamic command strings. The dependency is present on the Windows development host, with any exposure through tooling commands. 7.1.1 is the patched 7.x version. |
| [GHSA-qm7q-q8h9-jg8q](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q) | `jspdf → dompurify` was 3.4.17. The vulnerable path requires template-safe sanitization followed by reparse. SellerPiece builds its PDFs from text and tables, while the optional DOMPurify module can still ship in the client build. 3.4.18 fixes this advisory. |
| [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j) | The same optional production dependency has a related reparse advisory whose first patched release is 3.5.0. The scoped jsPDF override installs 3.5.1 and keeps the current jsPDF and AutoTable versions. |
| [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) | ESLint and the TypeScript ESLint parser graph shared minimatch 11.0.8. The issue requires a particular matcher/cache input in development tooling. TypeScript ESLint moved within major 8 to 8.74.0, the pre-existing 11.0.8 override was removed, and the compatible shared minimatch resolves to 11.0.10. |

The lint chain’s inherited entries were `typescript-eslint`, `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `@typescript-eslint/type-utils`, `@typescript-eslint/typescript-estree` and `@typescript-eslint/utils`. The updated lockfile resolves the affected matcher on their shared path. The separately installed minimatch 3 and 5 versions from workbook libraries are outside this advisory’s affected range.

## Remaining workbook path

[GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) affects glob 7.2.3 through a filesystem ignore-path condition. The path is installed with production ExcelJS. Exploitability in SellerPiece would require a reachable filesystem glob with the advisory’s matching conditions, including caller-selected path or ignore context. The reviewed product path accepts XLSX bytes or a stream for imports, and uses buffer output for reports and exports. The reviewed call sites supply no user-controlled glob options, root directories, or ignore patterns. Browser imports run in a worker. This code-path assessment narrows observed exposure and leaves the dependency finding open.

| Audit entry | Path and upgrade decision |
| --- | --- |
| `glob` | 7.2.3 is the affected leaf. The patched 15.x line uses a different API from the old callback/event invocation in the installed Archiver code. A transitive override risks breaking workbook tooling. |
| `archiver-utils` | Archiver and zip-stream both inherit affected glob through this helper. It uses the legacy glob callback and event interface. Their dependency tree needs a coordinated supported release. |
| `zip-stream` | Inherits via its nested archiver-utils. Replacing that subtree independently would change the archive module contract. |
| `archiver` | Inherits via zip-stream and archiver-utils. Its filesystem glob helpers are distinct from the ordinary XLSX serialization paths reviewed. Preserve the current workbook regression coverage before any replacement. |
| `rimraf` | ExcelJS’s unzipper/fstream chain inherits glob via rimraf 2.7.1. A current rimraf major changes the old calling convention and needs a supported fstream or importer replacement. |
| `exceljs` | The installed and latest published version is 4.4.0. The registry’s suggested 0.3.0 downgrade would cross major versions and remove relied-on streaming/browser behavior. Leave this release gate open until a compatible maintained workbook stack is qualified. |

Regression qualification covers ESLint, TypeScript, workbook parsing and exports, PDF generation, and browser reports. Final results are recorded in [release readiness](RELEASE_READINESS.md). No forced dependency upgrades were run.
