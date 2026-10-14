$ErrorActionPreference = 'Stop'
# Uses the user's existing Supabase CLI credential without displaying or exporting it.
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class LedgerboardCredential {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct Credential {
  public uint Flags; public uint Type; public string TargetName; public string Comment;
  public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
  public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;
  public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
 }
 [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool Read(string target,uint type,uint flags,out IntPtr pointer);
 [DllImport("advapi32.dll")] public static extern void CredFree(IntPtr pointer);
 public static string Token() {
  IntPtr pointer; if(!Read("Supabase CLI:supabase",1,0,out pointer)) throw new Exception("Supabase CLI credential unavailable");
  try { var credential=Marshal.PtrToStructure<Credential>(pointer);var bytes=new byte[credential.CredentialBlobSize];Marshal.Copy(credential.CredentialBlob,bytes,0,bytes.Length);return System.Text.Encoding.UTF8.GetString(bytes); }
  finally { CredFree(pointer); }
 }
}
'@
$taskProject='owrztiubkhgfnsyiczzi'
$taskRoot='E:/sellerboard/backups/reyo-image-host-pre-reset'
if(Test-Path -LiteralPath "$taskRoot/key-retirement.private.json") { throw 'Key retirement already completed; do not replay destructive maintenance' }
$taskManifest=Get-Content -LiteralPath "$taskRoot/verified-manifest.private.json" -Raw | ConvertFrom-Json
if (!$taskManifest.verified -or $taskManifest.project -ne $taskProject) { throw 'Verified backup identity required' }
$taskToken=[LedgerboardCredential]::Token()
$taskHeaders=@{Authorization="Bearer $taskToken"}
$taskBase="https://api.supabase.com/v1/projects/$taskProject"
$taskIdentity=Invoke-RestMethod -Uri $taskBase -Headers $taskHeaders
if($taskIdentity.id -ne $taskProject -or $taskIdentity.organization_id -ne 'mtfbolnxgpzcckgsfucs' -or $taskIdentity.name -ne 'reyo-image-host') { throw 'Project identity mismatch' }
$taskOldKeys=Get-Content -LiteralPath "$taskRoot/keys-before-retirement.private.json" -Raw | ConvertFrom-Json
$taskName='ledgerboard_20261014'
$taskReplacement=Get-Content -LiteralPath "$taskRoot/ledgerboard-keys.private.json" -Raw | ConvertFrom-Json
$taskNewSecret=$taskReplacement | Where-Object type -eq 'secret'
$taskNewPublic=$taskReplacement | Where-Object type -eq 'publishable'
if(!$taskNewSecret.api_key.StartsWith('sb_secret_') -or !$taskNewPublic.api_key.StartsWith('sb_publishable_')) { throw 'Replacement key verification failed' }
[IO.File]::WriteAllText("$taskRoot/ledgerboard-keys.private.json",(@($taskNewSecret,$taskNewPublic)|ConvertTo-Json -Depth 20))
$taskProbe=Invoke-WebRequest -UseBasicParsing -UserAgent 'Ledgerboard-maintenance/1.0' -Uri "https://$taskProject.supabase.co/rest/v1/products?select=id&limit=1" -Headers @{apikey=$taskNewSecret.api_key}
if($taskProbe.StatusCode -ne 200) { throw 'Replacement server key probe failed' }
$taskPublicProbe=Invoke-WebRequest -UseBasicParsing -UserAgent 'Ledgerboard-maintenance/1.0' -Uri "https://$taskProject.supabase.co/auth/v1/settings" -Headers @{apikey=$taskNewPublic.api_key}
if($taskPublicProbe.StatusCode -ne 200) { throw 'Replacement public key probe failed' }
$taskEnvPath='E:/sellerboard/.env'
$taskEnv=[IO.File]::ReadAllText($taskEnvPath)
$taskEnv=[regex]::Replace($taskEnv,'(?m)^SUPABASE_SERVICE_ROLE_KEY=.*$',"SUPABASE_SERVICE_ROLE_KEY=$($taskNewSecret.api_key)")
$taskEnv=[regex]::Replace($taskEnv,'(?m)^SUPABASE_PUBLISHABLE_KEY=.*$',"SUPABASE_PUBLISHABLE_KEY=$($taskNewPublic.api_key)")
[IO.File]::WriteAllText($taskEnvPath,$taskEnv)
$taskDisabled=Invoke-RestMethod -Uri "$taskBase/api-keys/legacy?enabled=false" -Method Put -Headers $taskHeaders
if($taskDisabled.enabled) { throw 'Legacy keys were not disabled' }
$taskRemoved=0
foreach($taskKey in $taskOldKeys) {
 if($taskKey.type -in @('secret','publishable')) {
  $null=Invoke-RestMethod -Uri "$taskBase/api-keys/$($taskKey.id)?reason=retired_application" -Method Delete -Headers $taskHeaders
  $taskRemoved++
 }
}
$taskAfter=Invoke-RestMethod -Uri "$taskBase/api-keys" -Headers $taskHeaders
$taskLegacy=Invoke-RestMethod -Uri "$taskBase/api-keys/legacy" -Headers $taskHeaders
$taskReport=@{project=$taskProject;at=[DateTime]::UtcNow.ToString('o');legacyEnabled=$taskLegacy.enabled;oldModernKeysRemoved=$taskRemoved;replacementKeysVerified=$true;oldSourceModified=$false}
[IO.File]::WriteAllText("$taskRoot/key-retirement.private.json",($taskReport|ConvertTo-Json))
$taskToken=$null;$taskHeaders=$null;$taskOldKeys=$null;$taskNewSecret=$null;$taskNewPublic=$null;$taskEnv=$null
$taskReport|ConvertTo-Json
