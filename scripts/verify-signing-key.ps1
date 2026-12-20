#Requires -Version 7.4
param([string]$BackupPath, [securestring]$Password)
. "$PSScriptRoot\signing-key.ps1"
$pin = (Get-Content -LiteralPath $pinPath -Raw).Trim()
$prompt = !$Password
if ($BackupPath) {
    try {
        if ($prompt) { $Password = Read-SwitchboardPassword }
        Import-SwitchboardBackup $BackupPath $Password $pin -CheckOnly
        'Encrypted backup matches the trusted key and signed a test message.'
    } finally {
        if ($prompt -and $Password) { $Password.Dispose() }
    }
} else {
    $rsa = Open-SwitchboardKey $pin
    try {
        'Installed key matches the trusted key and signed a test message.'
        "Public fingerprint $(Get-SwitchboardFingerprint $rsa)"
    } finally { $rsa.Dispose() }
}
