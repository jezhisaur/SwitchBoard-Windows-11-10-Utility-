#Requires -Version 7.4
# Run from the project root. Use disposable DPAPI directories even on a signing PC.
Set-Location (Split-Path $PSScriptRoot)
$ErrorActionPreference='Stop'
$testRoot=Join-Path $env:TEMP ('Switchboard-Recovery-Test-'+[guid]::NewGuid().ToString('N'))
$testProject=Join-Path $testRoot 'source'
$testScripts=Join-Path $testProject 'scripts'
$testPin=Join-Path $testProject 'src\main\updateKey.ts'
New-Item -Type Directory $testScripts,(Split-Path $testPin)|Out-Null
Copy-Item scripts\*signing-key.ps1 -Destination $testScripts
$lib=Join-Path $testScripts 'signing-key.ps1'
$source=[IO.File]::ReadAllText($lib).Replace("[Environment]::GetFolderPath('LocalApplicationData')",'$env:SB_RECOVERY_TEST_DIR')
if (!$source.Contains('Join-Path ($env:SB_RECOVERY_TEST_DIR)') -or $source.Contains("GetFolderPath('LocalApplicationData')")) {
    throw 'Local signing data was not isolated'
}
[IO.File]::WriteAllText($lib,$source)
$env:SB_RECOVERY_TEST_DIR=Join-Path $testRoot 'FirstPC'
$usb=Join-Path $testRoot 'USB'
$key=Join-Path $usb 'Switchboard-Private-Key.pem'
$pass=ConvertTo-SecureString ([Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).Substring(0,11)) -AsPlainText -Force
$bad=ConvertTo-SecureString ([Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))) -AsPlainText -Force
try {
$short=ConvertTo-SecureString ([Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).Substring(0,10)) -AsPlainText -Force
try { & "$testScripts\backup-signing-key.ps1" -Initialize -Destination $usb -Password $short; throw 'Short password accepted' }
catch { if ($_.Exception.Message -notlike '*at least 11 characters*') { throw } }
finally { $short.Dispose() }
& "$testScripts\backup-signing-key.ps1" -Initialize -Destination $usb -Password $pass
& "$testScripts\verify-signing-key.ps1"
$env:SB_RECOVERY_TEST_DIR=Join-Path $testRoot 'Laptop'
function Assert-Rejected([scriptblock]$action) {try {& $action} catch {return};throw 'Expected rejection'}
Assert-Rejected {& "$testScripts\restore-signing-key.ps1" -Path $key -Password $bad}
$pin=Get-Content $testPin -Raw
Set-Content $testPin 'different test pin'
Assert-Rejected {& "$testScripts\restore-signing-key.ps1" -Path $key -Password $pass}
Set-Content $testPin $pin
$damaged=Join-Path $testRoot 'corrupt.pem'
Set-Content $damaged ([IO.File]::ReadAllText($key).Substring(0,250))
Assert-Rejected {& "$testScripts\restore-signing-key.ps1" -Path $damaged -Password $pass}
if(Test-Path $env:SB_RECOVERY_TEST_DIR){throw 'Unexpected key creation'}
& "$testScripts\verify-signing-key.ps1" -BackupPath $key -Password $pass
& "$testScripts\restore-signing-key.ps1" -Path $key -Password $pass
& "$testScripts\verify-signing-key.ps1"
$before=(Get-ChildItem $env:SB_RECOVERY_TEST_DIR -File -Recurse |Get-FileHash).Hash
& "$testScripts\restore-signing-key.ps1" -Path $key -Password $pass
if((Get-ChildItem $env:SB_RECOVERY_TEST_DIR -File -Recurse|Get-FileHash).Hash -ne $before){throw 'Existing key changed'}
& "$testScripts\backup-signing-key.ps1" -Destination (Join-Path $testRoot 'USB2') -Password $bad
Assert-Rejected {& "$testScripts\backup-signing-key.ps1" -Destination $usb -Password $pass}
'Recovery tests passed'
} finally {
$pass.Dispose();$bad.Dispose()
Remove-Item Env:SB_RECOVERY_TEST_DIR
if((Resolve-Path -LiteralPath $testRoot).Path -eq $testRoot -and (Split-Path $testRoot) -eq $env:TEMP -and (Split-Path $testRoot -Leaf) -match '^Switchboard-Recovery-Test-[0-9a-f]{32}$' -and !(Get-Item $testRoot).LinkType -and !(Get-ChildItem $testRoot -Recurse -Force -Attributes ReparsePoint)){Remove-Item -LiteralPath $testRoot -Force -Recurse}
}
