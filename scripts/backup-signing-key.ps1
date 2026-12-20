#Requires -Version 7.4
param(
    [string]$Destination = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Switchboard Recovery'),
    [securestring]$Password,
    [switch]$Initialize
)
. "$PSScriptRoot\signing-key.ps1"
$folder = [IO.Path]::GetFullPath($Destination)
$repo = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot)).TrimEnd('\') + '\'
if (($folder + '\').StartsWith($repo, [StringComparison]::OrdinalIgnoreCase)) { throw 'Keep backups outside the project.' }
if (Test-Path -LiteralPath $folder) { throw 'Choose a new destination folder. No existing backup will be overwritten.' }
if ($Initialize -and (Test-Path -LiteralPath $pinPath)) { throw 'A trusted key already exists. Initialization refused.' }
$rsa = if ($Initialize) { [Security.Cryptography.RSA]::Create(3072) } else { Open-SwitchboardKey }
$prompt = !$Password
try {
    if ($prompt) { $Password = Read-SwitchboardPassword -Confirm }
    if ($Password.Length -lt 11) { throw 'Choose at least 11 characters.' }
    $pin = Get-SwitchboardPin $rsa
    $fingerprint = Get-SwitchboardFingerprint $rsa
    $pem = [SwitchboardKeyFile]::Encrypt($rsa,$Password)
    [void][IO.Directory]::CreateDirectory($folder)
    $file = Join-Path $folder 'Switchboard-Private-Key.pem'
    Write-SwitchboardFile $file ([Text.Encoding]::ASCII.GetBytes($pem))
    Import-SwitchboardBackup $file $Password $pin -CheckOnly
    Write-SwitchboardFile (Join-Path $folder 'Switchboard-Public-Key.pem') ([Text.Encoding]::ASCII.GetBytes($rsa.ExportSubjectPublicKeyInfoPem()))
    $instructions = @"
Switchboard signing recovery
Public key SHA-256 fingerprint
$fingerprint

Keep the whole folder on two separate offline drives. Store the password separately.
Never upload the private key or put it in Git. Losing both the password and access
to an installed working key prevents recovery.

On a trusted Windows 10/11 machine with PowerShell 7.4 or later, clone the trusted
Switchboard source containing this public key. Open PowerShell 7 in that project.
1. Run .\scripts\restore-signing-key.ps1
2. Select Switchboard-Private-Key.pem from the USB and enter your password.
3. Run .\scripts\verify-signing-key.ps1 and compare the fingerprint above.
4. Disconnect the USB. The restored key is protected by Windows for this user.
5. After building and reviewing a release, run .\scripts\sign-release.ps1
   Publish only the setup, portable and matching signatures JSON.

If the trusted public key does not match, stop. Do not change the pin to bypass the check.
"@
    Write-SwitchboardFile (Join-Path $folder 'RECOVERY-INSTRUCTIONS.txt') ([Text.Encoding]::UTF8.GetBytes($instructions))
    if ($Initialize) {
        Import-SwitchboardBackup $file $Password $pin
        Write-SwitchboardFile $pinPath ([Text.Encoding]::ASCII.GetBytes($pin + [Environment]::NewLine))
    }
    "Verified encrypted backup in $folder"
    "Public fingerprint $fingerprint"
} finally {
    $rsa.Dispose()
    if ($prompt -and $Password) { $Password.Dispose() }
}
