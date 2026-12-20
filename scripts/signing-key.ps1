#Requires -Version 7.4
# Windows release tooling only. Never pass a plaintext password on the command line.
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Switchboard release signing requires Windows.' }
$pinPath = Join-Path (Split-Path $PSScriptRoot) 'src/main/updateKey.ts'

if (!('SwitchboardKeyFile' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Security;
using System.Security.Cryptography;
using System.Runtime.InteropServices;

public static class SwitchboardKeyFile {
    private static char[] Read(SecureString secret) {
        var data = new char[secret.Length];
        IntPtr ptr = Marshal.SecureStringToGlobalAllocUnicode(secret);
        try { Marshal.Copy(ptr, data, 0, data.Length); return data; }
        finally { Marshal.ZeroFreeGlobalAllocUnicode(ptr); }
    }
    public static bool Match(SecureString first, SecureString second) {
        char[] a = Read(first), b = Read(second);
        try { return a.AsSpan().SequenceEqual(b); }
        finally { Array.Clear(a); Array.Clear(b); }
    }
    public static string Encrypt(RSA rsa, SecureString password) {
        char[] chars = Read(password);
        try {
            var pbe = new PbeParameters(PbeEncryptionAlgorithm.Aes256Cbc, HashAlgorithmName.SHA256, 600000);
            return rsa.ExportEncryptedPkcs8PrivateKeyPem(chars, pbe);
        } finally { Array.Clear(chars); }
    }
    public static void Decrypt(RSA rsa, string pem, SecureString password) {
        char[] chars = Read(password);
        try { rsa.ImportFromEncryptedPem(pem, chars); }
        finally { Array.Clear(chars); }
    }
    public static void Load(RSA rsa, byte[] data) {
        rsa.ImportPkcs8PrivateKey(data, out int read);
        if (read != data.Length) throw new CryptographicException();
    }
}
'@
}

function Get-SwitchboardPin($Rsa) {
    $public = $Rsa.ExportParameters($false)
    if ($Rsa.KeySize -ne 3072 -or [Convert]::ToBase64String($public.Exponent) -cne 'AQAB') { throw 'Unexpected RSA key.' }
    $n = [Convert]::ToBase64String($public.Modulus).TrimEnd('=').Replace('+','-').Replace('/','_')
    "export const releaseModulus = '$n'"
}

function Get-SwitchboardFingerprint($Rsa) {
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Rsa.ExportSubjectPublicKeyInfo()))
}

function Confirm-SwitchboardKey($Rsa, [string]$Pin) {
    if ((Get-SwitchboardPin $Rsa) -cne $Pin) { throw 'Key does not match the trusted Switchboard public key.' }
    $challenge = [Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
    $algorithm = [Security.Cryptography.HashAlgorithmName]::SHA256
    $padding = [Security.Cryptography.RSASignaturePadding]::Pkcs1
    $signature = $Rsa.SignData($challenge, $algorithm, $padding)
    $verifier = [Security.Cryptography.RSA]::Create()
    try {
        $verifier.ImportParameters($Rsa.ExportParameters($false))
        if (!$verifier.VerifyData($challenge, $signature, $algorithm, $padding)) { throw 'Test signature failed.' }
    } finally { $verifier.Dispose() }
}

function Get-SwitchboardKeyPath([string]$Pin) {
    $hash = [Security.Cryptography.SHA256]::HashData([Text.Encoding]::ASCII.GetBytes($Pin))
    Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) ('Switchboard Signing\' + [Convert]::ToHexString($hash) + '.dpapi')
}

function Write-SwitchboardFile([string]$Path, [byte[]]$Data) {
    $stream = [IO.File]::Open($Path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try { $stream.Write($Data,0,$Data.Length); $stream.Flush($true) } finally { $stream.Dispose() }
}

function Open-SwitchboardKey([string]$Pin = (Get-Content -LiteralPath $pinPath -Raw).Trim()) {
    $path = Get-SwitchboardKeyPath $Pin
    if (![IO.File]::Exists($path)) { throw 'No signing key installed for this release. Run restore-signing-key.ps1.' }
    $rsa = [Security.Cryptography.RSA]::Create()
    try {
        $data = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path), $null, 'CurrentUser')
        try { [SwitchboardKeyFile]::Load($rsa,$data) } finally { [Array]::Clear($data) }
        Confirm-SwitchboardKey $rsa $Pin
        return $rsa
    } catch { $rsa.Dispose(); throw }
}

function Import-SwitchboardBackup([string]$Path, [securestring]$Password, [string]$Pin, [switch]$CheckOnly) {
    $file = Get-Item -LiteralPath $Path
    if ($file.Length -gt 32768 -or $file.PSIsContainer) { throw 'Invalid key file.' }
    $source = [Security.Cryptography.RSA]::Create()
    try {
        try { [SwitchboardKeyFile]::Decrypt($source, [IO.File]::ReadAllText($file.FullName), $Password) }
        catch { throw 'Cannot unlock the backup. Check the password and encrypted PEM file.' }
        Confirm-SwitchboardKey $source $Pin
        if ($CheckOnly) { return }
        $destination = Get-SwitchboardKeyPath $Pin
        if (![IO.File]::Exists($destination)) {
            $dir = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination))
            if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked signing directory refused.' }
            $data = $source.ExportPkcs8PrivateKey()
            try { $blob = [Security.Cryptography.ProtectedData]::Protect($data, $null, 'CurrentUser') }
            finally { [Array]::Clear($data) }
            Write-SwitchboardFile $destination $blob
        }
        $check = Open-SwitchboardKey $Pin
        $check.Dispose()
    } finally { $source.Dispose() }
}

function Read-SwitchboardPassword([switch]$Confirm) {
    Add-Type -AssemblyName PresentationFramework
    $window = [Windows.Window]::new()
    $window.Title = 'Switchboard | Release key recovery'
    $window.Width = 490
    $window.SizeToContent = 'Height'
    $window.WindowStartupLocation = 'CenterScreen'
    $window.Topmost = $true
    $panel = [Windows.Controls.StackPanel]::new()
    $panel.Margin = '22'
    $window.Content = $panel
    $label = [Windows.Controls.TextBlock]::new()
    $label.TextWrapping = 'Wrap'
    $label.Text = if ($Confirm) { 'Choose a backup password (at least 11 characters). Save it separately in a password manager. Enter it twice below.' } else { 'Enter the password for your encrypted Switchboard signing key.' }
    [void]$panel.Children.Add($label)
    $first = [Windows.Controls.PasswordBox]::new()
    $second = [Windows.Controls.PasswordBox]::new()
    foreach ($box in $first,$second) { $box.Margin = '0,10,0,0'; $box.Padding = '6'; [void]$panel.Children.Add($box) }
    if (!$Confirm) { $second.Visibility = 'Collapsed' }
    $ok = [Windows.Controls.Button]::new()
    $ok.Content = if ($Confirm) { 'Create encrypted backup' } else { 'Unlock and verify' }
    $ok.IsDefault = $true
    $ok.Padding = '8'
    $ok.Margin = '0,14,0,0'
    [void]$panel.Children.Add($ok)
    $ok.Add_Click({
        if ($Confirm -and ($first.SecurePassword.Length -lt 11 -or ![SwitchboardKeyFile]::Match($first.SecurePassword,$second.SecurePassword))) {
            $label.Text = 'Passwords must match and have at least 11 characters. Please try again.'
            return
        }
        $window.DialogResult = $true
    })
    $window.Add_ContentRendered({ [void]$first.Focus() })
    if (!$window.ShowDialog()) { throw 'Cancelled. No password was submitted.' }
    $result = $first.SecurePassword
    $first.Clear()
    $second.Clear()
    return $result
}
