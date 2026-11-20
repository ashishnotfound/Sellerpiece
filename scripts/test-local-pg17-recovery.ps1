param(
  [string]$Root = (Join-Path $env:LOCALAPPDATA 'SellerPieceRecovery'),
  [int]$Port = 55439,
  [switch]$VerifyOnly,
  [string]$RunDirectory
)

$ErrorActionPreference = 'Stop'
$bin = Join-Path $Root 'tools\pgsql\bin'
$gpg = 'C:\Program Files\Git\usr\bin\gpg.exe'
$sealedPassword = Join-Path $Root 'local-postgres-password.dpapi'
if ($VerifyOnly -and -not $RunDirectory) { throw 'VerifyOnly requires the RunDirectory from an earlier successful run.' }
if (-not $RunDirectory) { $RunDirectory = Join-Path $Root ('smoke-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)) }
$fullRoot = [System.IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
$RunDirectory = [System.IO.Path]::GetFullPath($RunDirectory)
if (-not $RunDirectory.StartsWith($fullRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'RunDirectory must be inside the recovery root.' }
$sealedKey = Join-Path $RunDirectory 'backup-key.dpapi'
$plainKey = Join-Path $RunDirectory 'backup-key.tmp'
$archive = Join-Path $RunDirectory 'smoke.dump'
$encrypted = Join-Path $RunDirectory 'smoke.dump.gpg'
$restoreArchive = Join-Path $RunDirectory 'smoke-restore.dump'
$gpgHome = Join-Path $Root 'gpg-home'
function ConvertTo-GitPath([string]$Path) {
  $resolved = [System.IO.Path]::GetFullPath($Path)
  return ('/' + $resolved.Substring(0, 1).ToLowerInvariant() + $resolved.Substring(2).Replace('\', '/'))
}

if (-not (Test-Path -LiteralPath $sealedPassword)) { throw 'Initialize the local PostgreSQL cluster first.' }
if (-not (Test-Path -LiteralPath $gpg)) { throw 'GnuPG is required for the encrypted smoke backup.' }
if ($VerifyOnly) {
  if (-not (Test-Path -LiteralPath $encrypted) -or -not (Test-Path -LiteralPath $sealedKey)) { throw 'Encrypted smoke backup or sealed key is missing.' }
} elseif ((Test-Path -LiteralPath $encrypted) -or (Test-Path -LiteralPath $sealedKey)) {
  throw 'A smoke backup exists; use VerifyOnly instead of overwriting it.'
}
[System.IO.Directory]::CreateDirectory($gpgHome) | Out-Null
if (-not $VerifyOnly) { [System.IO.Directory]::CreateDirectory($RunDirectory) | Out-Null }

$secure = Get-Content -LiteralPath $sealedPassword -Raw | ConvertTo-SecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$suffix = [Guid]::NewGuid().ToString('N').Substring(0, 12)
$source = "sellerpiece_smoke_src_$suffix"
$target = "sellerpiece_smoke_restore_$suffix"
$psql = Join-Path $bin 'psql.exe'
$dump = Join-Path $bin 'pg_dump.exe'
$restore = Join-Path $bin 'pg_restore.exe'

try {
  $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  $env:PATH = "$bin;$env:PATH"
  $dbArgs = @('-h', '127.0.0.1', '-p', "$Port", '-U', 'postgres', '-X', '-v', 'ON_ERROR_STOP=1')
  if (-not $VerifyOnly) {
    & $psql @dbArgs -d postgres -q -c "CREATE DATABASE $source"
    if ($LASTEXITCODE -ne 0) { throw 'Could not create synthetic source database.' }
    & $psql @dbArgs -d $source -q -c "CREATE TABLE recovery_probe (id integer PRIMARY KEY, amount_minor bigint NOT NULL); INSERT INTO recovery_probe VALUES (1, 125), (2, 375);"
    if ($LASTEXITCODE -ne 0) { throw 'Could not seed synthetic source database.' }
    & $dump -h 127.0.0.1 -p $Port -U postgres -d $source -Fc -f $archive
    if ($LASTEXITCODE -ne 0) { throw 'Synthetic pg_dump failed.' }
    $key = [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
    ConvertFrom-SecureString (ConvertTo-SecureString $key -AsPlainText -Force) | Set-Content -LiteralPath $sealedKey -NoNewline
    Set-Content -LiteralPath $plainKey -Value $key -NoNewline
    & $gpg --homedir (ConvertTo-GitPath $gpgHome) --batch --yes --pinentry-mode loopback --passphrase-file (ConvertTo-GitPath $plainKey) --symmetric --cipher-algo AES256 --output (ConvertTo-GitPath $encrypted) (ConvertTo-GitPath $archive)
    if ($LASTEXITCODE -ne 0) { throw 'Synthetic backup encryption failed.' }
  } else {
    $backupSecure = Get-Content -LiteralPath $sealedKey -Raw | ConvertTo-SecureString
    $keyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($backupSecure)
    try { Set-Content -LiteralPath $plainKey -Value ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPtr)) -NoNewline }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPtr) }
  }
  & $gpg --homedir (ConvertTo-GitPath $gpgHome) --batch --yes --pinentry-mode loopback --passphrase-file (ConvertTo-GitPath $plainKey) --decrypt --output (ConvertTo-GitPath $restoreArchive) (ConvertTo-GitPath $encrypted) 2>$null
  if ($LASTEXITCODE -ne 0) { throw 'Synthetic backup decryption failed.' }
  & $psql @dbArgs -d postgres -q -c "CREATE DATABASE $target"
  if ($LASTEXITCODE -ne 0) { throw 'Could not create synthetic restore database.' }
  & $restore -h 127.0.0.1 -p $Port -U postgres -d $target --exit-on-error --no-owner $restoreArchive
  if ($LASTEXITCODE -ne 0) { throw 'Synthetic pg_restore failed.' }
  $result = & $psql @dbArgs -d $target -A -t -c 'SELECT count(*), sum(amount_minor) FROM recovery_probe'
  if ($LASTEXITCODE -ne 0 -or $result -ne '2|500') { throw 'Synthetic restored row count or minor-unit sum differs.' }
  $hash = (Get-FileHash -LiteralPath $encrypted -Algorithm SHA256).Hash
  Write-Output "Synthetic encrypted backup and PostgreSQL restore passed: rows=2, amount_minor_sum=500, archive_sha256=$hash, restore=$target, verify_only=$VerifyOnly, run_directory=$RunDirectory"
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  foreach ($file in @($archive, $restoreArchive, $plainKey)) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
  }
  $key = $null
  $backupSecure = $null
  $secure = $null
}
