# PowerShell 7, JDK 21+, Maven and mysql.exe. Run with -Initialize only for a fresh local sandbox.
param([switch]$Initialize)
throw 'Historical Session demo is disabled. Use the JWT local startup instructions in docs/testing/auth-runtime-review.md.'
$ErrorActionPreference = 'Stop'
$backend = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$database = Join-Path (Split-Path $backend) 'database'
$credDir = Join-Path $env:LOCALAPPDATA 'OA-System/auth-demo'
Push-Location $backend
try {
    $env:DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_auth_test'
    $env:DB_USERNAME = Read-Host 'Local MySQL username'
    $secret = Read-Host 'Local MySQL password' -AsSecureString
    $env:DB_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
    if ($Initialize) {
        if (Test-Path $credDir) { throw 'Demo credentials already exist. Inspect existing setup.' }
        mvn -B -ntp verify dependency:build-classpath '-Dmdep.outputFile=target/login-cp.txt'
        if ($LASTEXITCODE) { throw 'Maven verification failed' }
        $env:MYSQL_PWD = $env:DB_PASSWORD
        $mysqlArgs = @('--no-defaults','--protocol=TCP','--host=127.0.0.1','--port=3306',
                       "--user=$env:DB_USERNAME",'--default-character-set=utf8mb4','--batch')
        $OutputEncoding = [Text.UTF8Encoding]::new($false)
        # CREATE DATABASE (without IF NOT EXISTS) is the guard against reseeding.
        foreach ($file in '01_schema.sql','02_init_data.sql') {
            $sql = [IO.File]::ReadAllText((Join-Path $database $file)).Replace('oa_system','oa_auth_test')
            $sql | mysql @mysqlArgs
            if ($LASTEXITCODE) { throw "Sandbox initialization stopped at $file" }
        }
        New-Item -ItemType Directory -Path $credDir -Force | Out-Null
        foreach ($pair in @(@('demo.engineer','OA_ENGINEER_PASSWORD'),@('demo.techlead','OA_LEAD_PASSWORD'))) {
            $password = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
            $secure = ConvertTo-SecureString $password -AsPlainText -Force
            ConvertFrom-SecureString $secure | Set-Content -LiteralPath (Join-Path $credDir ($pair[0]+'.dpapi'))
            [Environment]::SetEnvironmentVariable($pair[1],$password,'Process')
        }
        $cp = ((Get-Content -Raw target/login-cp.txt).Trim().Split(';') |
            Where-Object { $_ -match 'spring-security-crypto-|spring-jcl-|mysql-connector-j-' }) -join ';'
        java -cp $cp tools/EnableDemoAccounts.java
        if ($LASTEXITCODE) { throw 'Demo credential activation failed' }
    }
    foreach ($name in 'MYSQL_PWD','OA_ENGINEER_PASSWORD','OA_LEAD_PASSWORD') {
        [Environment]::SetEnvironmentVariable($name,$null,'Process')
    }
    java -jar target/oa-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=local,auth-only --server.port=18081
} finally {
    foreach ($name in 'DB_PASSWORD','MYSQL_PWD','OA_ENGINEER_PASSWORD','OA_LEAD_PASSWORD') {
        [Environment]::SetEnvironmentVariable($name,$null,'Process')
    }
    Pop-Location
}
