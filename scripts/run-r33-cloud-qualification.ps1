# Explicit synthetic Dev B experiment only; never a startup/handoff check.
$ErrorActionPreference = 'Stop'
$r33Lab = 'cmveqcqjfhwlpcgwqhks'
$r33Workdir = '.testdata/r33-config'
if (!(Test-Path '.testdata/r33-secrets/dev-b-keys.json')) { throw 'Secure lab qualification configuration is missing' }
$r33CloudExit = 1
$r33RestoreExit = 1
$r33RoleExit = 1
$r33GrantCreated = $false
try {
    npx supabase db query --linked --project-ref $r33Lab --file benchmarks/r33/worker-role-during.sql --agent no > .testdata/r33-secrets/role-during.log
    if ($LASTEXITCODE -ne 0) { throw 'Temporary capability grant failed' }
    $r33GrantCreated = $true
    Copy-Item benchmarks/r33/api-exposure.during.toml "$r33Workdir/supabase/config.toml"
    npx supabase config push --project-ref $r33Lab --workdir $r33Workdir --yes > .testdata/r33-secrets/exposure-during.log
    if ($LASTEXITCODE -ne 0) { throw 'Lab API configuration failed' }
    if (!$env:R33_CLOUD_RUN) { throw 'Set a fresh R33_CLOUD_RUN evidence suffix' }
    npx vitest run --config benchmarks/r33/cloud.config.ts
    $r33CloudExit = $LASTEXITCODE
} finally {
    Copy-Item benchmarks/r33/api-exposure.before.toml "$r33Workdir/supabase/config.toml"
    npx supabase config push --project-ref $r33Lab --workdir $r33Workdir --yes > .testdata/r33-secrets/exposure-restore.log
    $r33RestoreExit = $LASTEXITCODE
    if ($r33GrantCreated) {
        npx supabase db query --linked --project-ref $r33Lab --file benchmarks/r33/worker-role-restore.sql --agent no > .testdata/r33-secrets/role-restore.log
        $r33RoleExit = $LASTEXITCODE
    } else { $r33RoleExit = 0 }
}
if ($r33RestoreExit -ne 0 -or $r33RoleExit -ne 0) { throw 'Restoration failed; inspect secure logs and verify the live API before completing' }
npx tsx scripts/verify-r33-cloud-restoration.ts $env:R33_CLOUD_RUN
if ($LASTEXITCODE -ne 0) { throw 'Actual API/role restoration is unverified' }
exit $r33CloudExit
