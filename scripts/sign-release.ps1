# Only run on a trusted release machine after reviewing the packaged files.
. "$PSScriptRoot\signing-key.ps1"
Set-Location (Split-Path $PSScriptRoot)
$rsa = Open-SwitchboardKey
try {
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
}
