# Full existing regressions and worker-free built smoke. No cloud calls/worker startup.
$ErrorActionPreference = 'Stop'
npm test -- --maxWorkers=1 --reporter=json --outputFile=reports/r335-final-tests.json *> reports/r335-final-tests-output.txt
if ($LASTEXITCODE -ne 0) { throw 'Full unit suite failed; preserve evidence' }
npm run test:e2e -- --reporter=json > reports/r335-final-browser-output.txt
$browserExit = $LASTEXITCODE
$raw = Get-Content reports/r335-final-browser-output.txt -Raw
$start = $raw.IndexOf('{')
if ($start -lt 0) { throw 'Browser JSON missing' }
$parsed = $raw.Substring($start) | ConvertFrom-Json
$parsed | ConvertTo-Json -Depth 100 | Set-Content -Encoding utf8 reports/r335-final-browser.json
if ($browserExit -ne 0) { throw 'Full browser suite failed; preserve evidence' }
npx tsx scripts/smoke-r31-built.ts reports/r335-built-smoke.json *> reports/r335-built-smoke-output.txt
if ($LASTEXITCODE -ne 0) { throw 'Worker-free built smoke failed' }
