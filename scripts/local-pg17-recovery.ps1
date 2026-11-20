param(
  [ValidateSet('Init', 'Start', 'Stop', 'Status', 'Verify')]
  [string]$Action,
  [string]$Root = (Join-Path $env:LOCALAPPDATA 'SellerPieceRecovery'),
  [int]$Port = 55439
)

$ErrorActionPreference = 'Stop'
$bin = Join-Path $Root 'tools\pgsql\bin'
$data = Join-Path $Root 'pg17-data'
$sealedPassword = Join-Path $Root 'local-postgres-password.dpapi'
$plainPassword = Join-Path $Root 'local-postgres-password.tmp'
$log = Join-Path $Root 'pg17.log'
$initdb = Join-Path $bin 'initdb.exe'
$pgCtl = Join-Path $bin 'pg_ctl.exe'

if (-not (Test-Path -LiteralPath $initdb)) { throw 'PostgreSQL 17 binaries are missing from Root\tools\pgsql\bin.' }
$version = (& (Join-Path $bin 'postgres.exe') --version)
if ($LASTEXITCODE -ne 0 -or $version -notmatch 'PostgreSQL\) 17\.') { throw 'A PostgreSQL 17 binary is required.' }
$env:PATH = "$bin;$env:PATH"

switch ($Action) {
  'Init' {
    if (Test-Path -LiteralPath $data) { throw 'Data directory exists; refusing to overwrite it.' }
    if (Test-Path -LiteralPath $sealedPassword) { throw 'Sealed password exists; refusing to replace it.' }
    [System.IO.Directory]::CreateDirectory($Root) | Out-Null
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls.exe $Root /inheritance:r /grant:r "*${sid}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the recovery directory ACL.' }
    $password = [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
    $secure = ConvertTo-SecureString $password -AsPlainText -Force
    try {
      Set-Content -LiteralPath $plainPassword -Value $password -NoNewline
      ConvertFrom-SecureString $secure | Set-Content -LiteralPath $sealedPassword -NoNewline
      & $initdb -D $data -U postgres --encoding=UTF8 --auth-host=scram-sha-256 --auth-local=scram-sha-256 "--pwfile=$plainPassword" --no-instructions
      if ($LASTEXITCODE -ne 0) { throw "initdb exited $LASTEXITCODE" }
      Add-Content -LiteralPath (Join-Path $data 'postgresql.conf') -Value "`nlisten_addresses = '127.0.0.1'`nport = $Port`n"
      Write-Output "Initialized isolated PostgreSQL 17 on loopback port $Port. Password is DPAPI-sealed to this Windows user."
    } finally {
      if (Test-Path -LiteralPath $plainPassword) { Remove-Item -LiteralPath $plainPassword -Force }
      $password = $null
      $secure = $null
    }
  }
  'Start' {
    if (-not (Test-Path -LiteralPath $data)) { throw 'Initialize the cluster first.' }
    & $pgCtl -D $data -l $log start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl start exited $LASTEXITCODE" }
  }
  'Stop' {
    & $pgCtl -D $data -m fast stop
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl stop exited $LASTEXITCODE" }
  }
  'Status' {
    & $pgCtl -D $data status
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl status exited $LASTEXITCODE" }
  }
  'Verify' {
    if (-not (Test-Path -LiteralPath $sealedPassword)) { throw 'Sealed local password is missing.' }
    $secure = Get-Content -LiteralPath $sealedPassword -Raw | ConvertTo-SecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
      $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
      & (Join-Path $bin 'psql.exe') -h 127.0.0.1 -p $Port -U postgres -d postgres -X -A -t -c 'select current_setting(''server_version''), inet_server_addr(), current_setting(''port'');'
      if ($LASTEXITCODE -ne 0) { throw "psql exited $LASTEXITCODE" }
    } finally {
      Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
      $secure = $null
    }
  }
}
