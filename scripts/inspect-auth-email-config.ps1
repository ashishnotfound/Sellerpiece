$ErrorActionPreference = 'Stop'
# Read the existing signed-in Supabase CLI credential without displaying it.
if (-not ('SellerLayerMailCredential' -as [type])) {
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class SellerLayerMailCredential {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct Credential {
  public uint Flags; public uint Type; public string TargetName; public string Comment;
  public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
  public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;
  public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
 }
 [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool Read(string target,uint type,uint flags,out IntPtr pointer);
 [DllImport("advapi32.dll")] public static extern void CredFree(IntPtr pointer);
 public static string Token() {
  IntPtr pointer; if(!Read("Supabase CLI:supabase",1,0,out pointer)) throw new Exception("Sign in with Supabase CLI first");
  try { var credential=Marshal.PtrToStructure<Credential>(pointer);var bytes=new byte[credential.CredentialBlobSize];Marshal.Copy(credential.CredentialBlob,bytes,0,bytes.Length);return System.Text.Encoding.UTF8.GetString(bytes); }
  finally { CredFree(pointer); }
 }
}
'@
}
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskPrivate = Join-Path $taskRoot '.testdata'
New-Item -ItemType Directory -Force -Path $taskPrivate | Out-Null
$taskHeaders = @{Authorization = ('Bearer ' + [SellerLayerMailCredential]::Token())}
try {
  $taskProject = 'owrztiubkhgfnsyiczzi'
  $taskBase = "https://api.supabase.com/v1/projects/$taskProject"
  $taskIdentity = Invoke-RestMethod -Uri $taskBase -Headers $taskHeaders
  if ($taskIdentity.id -ne $taskProject -or $taskIdentity.name -ne 'reyo-image-host') { throw 'Project identity mismatch' }
  $taskConfig = Invoke-RestMethod -Uri "$taskBase/config/auth" -Headers $taskHeaders
  [IO.File]::WriteAllText((Join-Path $taskPrivate 'auth-mail-before.private.json'), ($taskConfig | ConvertTo-Json -Depth 30))
  @{
    project = $taskProject
    signupEnabled = $taskConfig.disable_signup -eq $false
    emailConfirmationRequired = $taskConfig.mailer_autoconfirm -eq $false
    siteUrl = $taskConfig.site_url
    smtpConfigured = [bool]($taskConfig.smtp_host -and $taskConfig.smtp_admin_email -and $taskConfig.smtp_pass)
    brandedConfirmationActive = $taskConfig.mailer_templates_confirmation_content -like '*SellerLayer*'
    passwordChangedNotificationEnabled = [bool]$taskConfig.mailer_notifications_password_changed_enabled
  } | ConvertTo-Json
} finally { $taskHeaders = $null }
