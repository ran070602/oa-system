param(
    [ValidateSet('oa_demo','oa_auth_test')][string]$Database = 'oa_demo',
    [switch]$Reset
)
$ErrorActionPreference = 'Stop'
$backend = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$store = Join-Path $env:LOCALAPPDATA "OA-System/$Database-passwords"
Push-Location $backend
try {
    $env:DB_URL = "jdbc:mysql://127.0.0.1:3306/$Database"
    $env:DB_USERNAME = Read-Host 'Local MySQL username'
    $env:DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local MySQL password' -AsSecureString)).Password
    New-Item -ItemType Directory -Force -Path $store | Out-Null
    for ($id=1; $id -le 15; $id++) {
        $employeeNo = 'E{0:D3}' -f $id
        $file = Join-Path $store "$employeeNo.dpapi"
        if ($Reset -or !(Test-Path $file)) {
            $password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
            ConvertFrom-SecureString (ConvertTo-SecureString $password -AsPlainText -Force) |
                Set-Content -LiteralPath $file
        } else {
            $password = [Net.NetworkCredential]::new('', (ConvertTo-SecureString ((Get-Content -Raw $file).Trim()))).Password
        }
        [Environment]::SetEnvironmentVariable("OA_DEMO_PASSWORD_$employeeNo",$password,'Process')
    }
    mvn -B -ntp dependency:build-classpath '-Dmdep.outputFile=target/demo-cp.txt' | Out-Null
    if ($LASTEXITCODE) { throw 'Maven classpath resolution failed' }
    $cp = ((Get-Content -Raw target/demo-cp.txt).Trim().Split(';') |
        Where-Object { $_ -match 'spring-security-crypto-|spring-jcl-|mysql-connector-j-' }) -join ';'
    $argsForJava = @('-cp',$cp,'tools/InitializeDemoPasswords.java')
    if ($Reset) { $argsForJava += '--reset' }
    java @argsForJava
    if ($LASTEXITCODE) { throw 'Password initialization failed' }
    "Demo credentials ready in $store (DPAPI encrypted for this Windows user)."
} finally {
    for ($id=1; $id -le 15; $id++) {
        [Environment]::SetEnvironmentVariable(('OA_DEMO_PASSWORD_E{0:D3}' -f $id),$null,'Process')
    }
    [Environment]::SetEnvironmentVariable('DB_PASSWORD',$null,'Process')
    Pop-Location
}
