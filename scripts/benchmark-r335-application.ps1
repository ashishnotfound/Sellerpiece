# Matched local HTTP + built UI comparison. Run only after source build, alone.
$ErrorActionPreference = 'Stop'
$env:R325_PROFILE = 'normalized'
$env:R325_REPORT_PREFIX = 'r335-application'
$env:R325_SIZES = '100,5000'
$env:R325_EXTRA_MIGRATION = 'benchmarks/r335/application-schema.sql'
$env:R325_RUN = 'baseline'
$env:R325_ASSETS = '.testdata/r335-baseline-dist'
npx vitest run --config benchmarks/r325/application.config.ts *> reports/r335-application-baseline-output.txt
if ($LASTEXITCODE -ne 0) { throw 'Matched baseline failed; preserve report before any rerun' }
$env:R325_RUN = 'optimized'
$env:R325_ASSETS = 'dist'
npx vitest run --config benchmarks/r325/application.config.ts *> reports/r335-application-optimized-output.txt
if ($LASTEXITCODE -ne 0) { throw 'Matched current application failed; preserve report before any rerun' }
