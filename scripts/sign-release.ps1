# Only run on a trusted release machine after reviewing the packaged files.
param([switch]$Initialize)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$keyName = 'Switchboard.Release.v1'
$pinPath = 'src/main/updateKey.ts'
if ($Initialize) {
    if (Test-Path -LiteralPath $pinPath) { throw 'A public key is already pinned.' }
    if (![System.Security.Cryptography.CngKey]::Exists($keyName)) {
        $options = [System.Security.Cryptography.CngKeyCreationParameters]::new()
        $options.KeyUsage = [System.Security.Cryptography.CngKeyUsages]::Signing
        $options.Parameters.Add([System.Security.Cryptography.CngProperty]::new('Length', [BitConverter]::GetBytes(3072), 0))
        [System.Security.Cryptography.CngKey]::Create([System.Security.Cryptography.CngAlgorithm]::Rsa, $keyName, $options).Dispose()
    }
}
$key = [System.Security.Cryptography.CngKey]::Open($keyName)
$rsa = [System.Security.Cryptography.RSACng]::new($key)
try {
    if ($rsa.KeySize -ne 3072) { throw 'Unexpected key size' }
    $modulus = [Convert]::ToBase64String($rsa.ExportParameters($false).Modulus).TrimEnd('=').Replace('+','-').Replace('/','_')
    $pin = "export const releaseModulus = '$modulus'"
    if ($Initialize) {
        Set-Content -LiteralPath $pinPath -Value $pin -Encoding ascii
        return
    }
    if ((Get-Content -LiteralPath $pinPath -Raw).Trim() -cne $pin) { throw 'Wrong release key' }
    $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release version' }
    $signatures = [ordered]@{}
    foreach ($name in "Switchboard-Setup-$version.exe", "Switchboard-$version-portable.exe") {
        $file = Get-Item -LiteralPath "dist\$name"
        if ($file.VersionInfo.ProductVersion -ne $version -or $file.LinkType) { throw "Unexpected build $name" }
        $digest = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        $message = [Text.Encoding]::UTF8.GetBytes("Switchboard-v1|$name|$($file.Length)|sha256:$digest")
        $sig = $rsa.SignData($message, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
        $signatures[$name] = [Convert]::ToBase64String($sig)
    }
    $signatures | ConvertTo-Json | Set-Content -LiteralPath "dist\Switchboard-$version-signatures.json" -Encoding ascii
} finally {
    $rsa.Dispose()
    $key.Dispose()
}
