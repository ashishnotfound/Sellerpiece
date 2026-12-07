# SellerPiece UI integration progress

The integration uses the qualified engineering tree at `7c1751ad9433f9c54ef0e01399e126da666450ff`, which includes implementation `70eee4412996127c5261e1839604a1b7930965b1`. Work is local on `codex/ui-integration` in `E:/SellerPiece-ui-integration`.

## Prototype inspection

The supplied directory at `F:/SellerpieceREBOOT/SELLERPIECE UI SAMPLE` was copied to `E:/SellerPiece-ui-reference-local` for dependency installation and independent Next.js execution. The source copy ran on localhost with its lockfile. Screenshots are in the integration worktree under `artifacts/ui-comparison`. The six capture widths are 1920, 1440, 1280, 1024, 768 and 390 pixels. Monthly selection and navigation to February worked in the source sample.

## Implementation

| Area                     | Integration                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell                    | Prototype icon rail, textured panels, responsive grids, account popover, module search and navigation.                                                                                                              |
| Revenue and calendar     | Scoped finance reads with presets, custom ranges, metric selection, prior-period comparison where applicable, signed chart values and per-date calendar details.                                                    |
| Spending and settlements | Expense categories drawn from disjoint financial metrics. Settlement rows distinguish received from expected amounts and link to cashflow workflows.                                                                |
| Business insights        | Existing recommendation-run metadata and Amazon synchronization status. Existing Alerts provides operational findings.                                                                                              |
| Read modules             | Profit & loss, sales history, catalog, product profitability, stock, fees, refunds, reimbursements, expense history and settlements. Results pass the opaque API cursor directly to the next request.               |
| Existing workflows       | Account, Amazon setup, administration and all preexisting workspace tool routes remain available. Editing, exports, approval and automation workflows continue through the original components and APIs.            |
| Authentication           | Existing account/session, onboarding, approval and workspace checks precede scoped reads. Each read sends expected actor and tenant headers, cancels on unmount or scope/filter changes, and rejects stale results. |

The authenticated `/app` default uses the new shell. The public fixture demonstration and root-level legacy links continue to serve the compatibility UI. The new dashboard and read modules have no live fallback to fixture data. Existing tool deep links mount the legacy workspace provider only after explicit navigation.

## Qualification

Qualified implementation `ab393844b260d02d56dbaf13dc0705b860a4e7f5`.

- Complete serial Vitest suite passed 608 tests in 91 files in 204.84 seconds. An earlier attempt with concurrent build and browser work hit two existing 5-second timers. The complete one-worker rerun passed with the original assertions and timeouts.
- TypeScript, ESLint, the Vite production build and the serverless build passed.

- Complete Playwright suite passed all 87 tests in 7.9 minutes. The 81 existing tests and visual baselines retained their assertions. Six integration tests cover standalone overview and control behavior, FIN-01 rendering and the range limit, cursor filtering and workspace switching, denied bootstrap, six-width layouts and desktop/mobile axe scans, and navigation into an existing tool.
- Responsive widths were 1920, 1440, 1280, 1024, 768 and 390 px. At each width the dashboard stayed within the viewport. The dashboard’s WCAG 2.x A/AA axe results were clear at 1440 and 390 px. Signup and email-verification accessibility tests also passed.
- A first complete browser run identified a contrast issue on the authentication footer. The theme was corrected and the unchanged tests passed on the subsequent complete run.
- The production build retains the baseline bundle-size warning for workbook and import assets. Those assets are lazy and were absent from the measured Overview startup.

## Local performance measurements

The engineering benchmark ran against the unchanged API implementation using the Express routes, an embedded PostgreSQL database and a local Auth/PostgREST adapter. Each reported time is the median of five warmed serial samples.

| Synthetic orders | Bootstrap | Deep 100-order cursor page | Legacy HTTP offset page | SQL seek |
| ---------------: | --------: | -------------------------: | ----------------------: | -------: |
|            1,000 |   6.84 ms |                   14.61 ms |                18.84 ms |  2.63 ms |
|           10,000 |   6.83 ms |                   12.34 ms |                18.30 ms |  2.20 ms |
|          100,000 |   5.84 ms |                   46.34 ms |               160.23 ms |  1.90 ms |
|        1,000,000 |   5.43 ms |                    9.85 ms |             1,649.65 ms |  3.36 ms |

At one million orders, bootstrap returned 148 bytes and a deep typed page returned 13,984 bytes. The embedded benchmark sampled up to 1,596.3 MiB RSS. These results measure localhost retrieval. The shared finance benchmark at 100,000 synthetic orders measured 741.45 ms for its in-process aggregation and has a different scope from the bounded finance API.

A separate Chromium run observed seven scoped startup reads and 20,024 bytes of uncompressed synthetic JSON, excluding the account/session response. There were zero startup calls to the legacy workspace endpoint. The calendar reads one selected day at a time. The build splits the shell and dashboard from the scoped tables, workspace tools, workbook import, export and chart modules.

The [production-bundle Chromium measurement](../artifacts/ui-comparison/browser-performance.json) rendered all panel data in 984.2 ms median across five fresh browser contexts at 1440 × 900 on localhost with intercepted synthetic responses. It transferred seven scoped responses totaling 19,685 uncompressed JSON bytes and needed zero legacy workspace reads. Eight JavaScript files totaled 304,678 bytes before compression and 97,870 bytes when measured as individually gzipped files. No editing, chart-library or workbook-import bundle was fetched during this measurement.

## Remaining limitations

- The Overview and read modules have been wired to the real versioned endpoint contracts and exercised with route-intercepted synthetic data in the browser. Owner-backed Preview acceptance and source reconciliation remain pending.
- Existing edit, approval and export tools use the previous workspace provider on demand. Its live finance window is bounded, but its broad multi-table request can still fail for large accounts. Migrating those write workflows independently would remove that remaining dependency.
- The prototype’s open-ended assistant was a demonstration. The integrated card exposes verified job summaries and links to the existing alerts and recommendation workflows. Deployed feature flags determine the availability of recommendation runs.
- The public fixture demo continues to expose the original tool compatibility UI. The authenticated `/app` dashboard uses the supplied prototype.
- Production rollout and pending cloud changes require separate approval. Historical Supabase recovery is a separate workstream.

## Screenshot comparison

The original captures show the independently running sample with Next.js developer chrome hidden. Integration captures use synthetic test responses. The reviewed differences include the SellerPiece financial labels, true currency and date values, job status, the payout summary and higher-contrast chart and calendar highlights. The supplied source files matched the recorded SHA-256 checksums for all 25 files after inspection.

|   Width | Original                                                   | Integrated                                                  |
| ------: | ---------------------------------------------------------- | ----------------------------------------------------------- |
| 1920 px | [Prototype](../artifacts/ui-comparison/prototype-1920.png) | [Overview](../artifacts/ui-comparison/integration-1920.png) |
| 1440 px | [Prototype](../artifacts/ui-comparison/prototype-1440.png) | [Overview](../artifacts/ui-comparison/integration-1440.png) |
| 1280 px | [Prototype](../artifacts/ui-comparison/prototype-1280.png) | [Overview](../artifacts/ui-comparison/integration-1280.png) |
| 1024 px | [Prototype](../artifacts/ui-comparison/prototype-1024.png) | [Overview](../artifacts/ui-comparison/integration-1024.png) |
|  768 px | [Prototype](../artifacts/ui-comparison/prototype-768.png)  | [Overview](../artifacts/ui-comparison/integration-768.png)  |
|  390 px | [Prototype](../artifacts/ui-comparison/prototype-390.png)  | [Overview](../artifacts/ui-comparison/integration-390.png)  |

The [Orders workflow capture](../artifacts/ui-comparison/integration-orders-1440.png) shows an existing workspace tool inside the new shell. The comparison files are local qualification artifacts and are kept out of Git.

The [mobile Sales history capture](../artifacts/ui-comparison/integration-sales-history-390.png) has a 390 px document at a 390 px viewport. Its 684 px table scrolls within a 340 px region. The [mobile signup capture](../artifacts/ui-comparison/integration-signup-390.png) shows the themed authentication surface.
