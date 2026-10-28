# Explicit synthetic Dev B experiment only; never a startup/handoff check.
$ErrorActionPreference = 'Stop'
$r335Lab = 'cmveqcqjfhwlpcgwqhks'
$r335Workdir = '.testdata/r335-config'
if (!(Test-Path '.testdata/r335-secrets/dev-b-keys.json')) { throw 'Secure lab qualification configuration is missing' }
$r335CloudExit = 1
$r335RestoreExit = 1
$r335RoleExit = 1
$r335GrantCreated = $false
try {
    npx supabase db query --linked --project-ref $r335Lab --file benchmarks/r335/worker-role-during.sql --agent no > .testdata/r335-secrets/role-during.log
    if ($LASTEXITCODE -ne 0) { throw 'Temporary capability grant failed' }
    $r335GrantCreated = $true
    Copy-Item benchmarks/r335/api-exposure.during.toml "$r335Workdir/supabase/config.toml"
    npx supabase config push --project-ref $r335Lab --workdir $r335Workdir --yes > .testdata/r335-secrets/exposure-during.log
    if ($LASTEXITCODE -ne 0) { throw 'Lab API configuration failed' }
    if (!$env:R335_CLOUD_RUN) { throw 'Set a fresh R335_CLOUD_RUN evidence suffix' }
    npx vitest run --config benchmarks/r335/cloud.config.ts
    $r335CloudExit = $LASTEXITCODE
} finally {
    Copy-Item benchmarks/r335/api-exposure.before.toml "$r335Workdir/supabase/config.toml"
    npx supabase config push --project-ref $r335Lab --workdir $r335Workdir --yes > .testdata/r335-secrets/exposure-restore.log
    $r335RestoreExit = $LASTEXITCODE
    if ($r335GrantCreated) {
        npx supabase db query --linked --project-ref $r335Lab --file benchmarks/r335/worker-role-restore.sql --agent no > .testdata/r335-secrets/role-restore.log
        $r335RoleExit = $LASTEXITCODE
    } else { $r335RoleExit = 0 }
}
if ($r335RestoreExit -ne 0 -or $r335RoleExit -ne 0) { throw 'Restoration failed; inspect secure logs and verify the live API before completing' }
npx tsx scripts/verify-r335-cloud-restoration.ts $env:R335_CLOUD_RUN
if ($LASTEXITCODE -ne 0) { throw 'Actual API/role restoration is unverified' }
exit $r335CloudExit
