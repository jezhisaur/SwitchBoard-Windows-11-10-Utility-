#Requires -Version 7.4
param([string]$Path, [securestring]$Password)
. "$PSScriptRoot\signing-key.ps1"
$pin = (Get-Content -LiteralPath $pinPath -Raw).Trim()
if (!$Path) {
    Add-Type -AssemblyName PresentationFramework
    $pick = [Microsoft.Win32.OpenFileDialog]::new()
    $pick.Title = 'Select the encrypted Switchboard private key'
    $pick.Filter = 'Encrypted PEM file|*.pem'
    if (!$pick.ShowDialog()) { throw 'Recovery cancelled.' }
    $Path = $pick.FileName
}
$prompt = !$Password
try {
    if ($prompt) { $Password = Read-SwitchboardPassword }
    Import-SwitchboardBackup $Path $Password $pin
    & "$PSScriptRoot\verify-signing-key.ps1"
} finally {
    if ($prompt -and $Password) { $Password.Dispose() }
}
