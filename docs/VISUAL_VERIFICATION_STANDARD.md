# Visual verification standard

[DESIGN](../DESIGN.md) defines what to judge. [Folio × Atlas captures](../reports/folio-atlas/index.html) are recorded implementation evidence, and the [design studies](../design-review/index.html) record owner direction. Approval is separate from a current-state capture. Keep known defects and future intentions in the phase report.

## Select coverage

- **Targeted** — run existing screenshot or interaction assertions for the affected route. Inspect it at representative desktop and mobile widths.
- **Shared UI** — inspect impacted routes in all relevant themes, System with both OS schemes, and affected widths. Include accessibility, console and focus checks.
- **Release** — use the opt-in Playwright Test matrix. Light and Obsidian cover critical screens at 1440 and 390, with representative routes at 1920, 1280, 1024 and 768. Remaining themes and Original/Hybrid are sampled separately. Command Center has its own reveal flow. Catalog, Stock (inventory), Sales History, Studio, Settlements, Listing Manager, Research, Reports, Settings and Overview are included.

Capture hover, focus, pressed/selected, disabled and open controls when affected. Include dialogs, drawers, expanded navigation, loading, empty, failed, retry and incomplete financial states based on change risk. Existing automated interactions in `tests/e2e/ui-integration.spec.ts` remain required. Use a controlled fixture or route response for anything missing from the default data.

## Determinism and evidence

Use the repository lock and record the Playwright/browser version, OS, fixture and revision. The route matrix uses the existing fixture, fixed clock, Kolkata timezone, en-IN locale, 1× scale, explicit workspace appearance, fixed viewports, loaded fonts and disabled screenshot animations. Keep browser and operating system consistent before comparing pixels. Prefer role/label checks and wait for observable ready states. Do not conceal genuine rendering defects with masks. Record request counts and startup hydration for changes that can affect them.

```powershell
npm run test:e2e -- tests/e2e/visual.spec.ts
$env:SELLERPIECE_VISUAL_MATRIX = '1'
npm run test:e2e -- tests/e2e/ui-integration.spec.ts -g 'authenticated .* route matrix'
Remove-Item Env:SELLERPIECE_VISUAL_MATRIX
```

Keep existing committed screenshot assertions and their tolerances. Matrix captures are generated into ignored artifacts for human comparison and are not automatic pixel assertions. Retain selected observations under reports with the branch/commit, route, preset, variant, OS scheme, width, state, browser and an actual visual note. Update a committed snapshot only when the expected visual change is approved and the diff is reviewed.

## Browser inspection

Use the pinned local Playwright CLI in a disposable, nonpersistent browser session against loopback fixtures. Keep the personal browser and state files out of the flow. Test keyboard navigation, focus return, named controls, responsive overflow and console errors. Combine manual review with existing axe scans. Inspect the captured pixels and report the exact routes, widths, presets and states you actually opened. A passing assertion or generated file alone is not visual acceptance.
