# Follow-up for the initial 5000-product timing regression; preserve both runs.
$ErrorActionPreference = 'Stop'
$env:R325_PROFILE = 'normalized'
$env:R325_REPORT_PREFIX = 'r335-application-reverse'
$env:R325_SIZES = '100,5000'
$env:R325_EXTRA_MIGRATION = 'benchmarks/r335/application-schema.sql'
$env:R325_RUN = 'optimized'
$env:R325_ASSETS = 'dist'
npx vitest run --config benchmarks/r325/application.config.ts *> reports/r335-application-reverse-optimized-output.txt
if ($LASTEXITCODE -ne 0) { throw 'Reverse current failed' }
$env:R325_RUN = 'baseline'
$env:R325_ASSETS = '.testdata/r335-baseline-dist'
npx vitest run --config benchmarks/r325/application.config.ts *> reports/r335-application-reverse-baseline-output.txt
if ($LASTEXITCODE -ne 0) { throw 'Reverse baseline failed' }
