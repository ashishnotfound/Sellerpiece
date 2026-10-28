# Local source checks only. Does not start server/index.ts or any cloud worker.
$ErrorActionPreference = 'Stop'
$exitCodes = [ordered]@{}
npx tsc --noEmit *> reports/r335-final-typescript.txt
$exitCodes.typescript = $LASTEXITCODE
npm run lint *> reports/r335-final-lint.txt
$exitCodes.lint = $LASTEXITCODE
npm run build *> reports/r335-final-build.txt
$exitCodes.build = $LASTEXITCODE
npm audit --json > reports/r335-final-audit.json
$exitCodes.audit = $LASTEXITCODE
[ordered]@{at=[DateTime]::UtcNow.ToString('o');exitCodes=$exitCodes} | ConvertTo-Json | Set-Content -Encoding utf8 reports/r335-final-checks.json
if (@($exitCodes.Values | Where-Object { $_ -ne 0 }).Count) { throw 'Source checks failed; inspect phase reports' }
