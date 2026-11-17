<#
  一次性验证脚本（需要放开沙箱权限运行：DSH 沙箱禁止 Chromium / Vite 配置加载所需的子进程与命名管道）。

  依次执行：
    1. npm run typecheck（vue-tsc）
    2. npm test（vitest）
    3. npm run build（vite build）
    4. npm run test:browser（Playwright e2e，自带 dev server :5190）
    5. 启动临时 dev server :5191，抓取真实页面截图（design-mockups/real-approval-*.png）

  全部输出写 design-mockups/verify.log，末尾打印 SUMMARY 行，便于失败时定位。
#>

$root = 'D:\workspace\oa-system-frontend'
$frontend = Join-Path $root 'frontend'
$log = Join-Path $root 'design-mockups\verify.log'
Set-Location $frontend
Set-Content -Path $log -Value "verify start $(Get-Date -Format o)"
$env:NODE_PATH = Join-Path $frontend 'node_modules'

Add-Content $log ''
Add-Content $log '=== 1/5 typecheck ==='
npm.cmd run typecheck 2>&1 | Add-Content $log
$codeTypecheck = $LASTEXITCODE
Add-Content $log "--- exit $codeTypecheck"

Add-Content $log ''
Add-Content $log '=== 2/5 vitest ==='
npm.cmd test 2>&1 | Add-Content $log
$codeVitest = $LASTEXITCODE
Add-Content $log "--- exit $codeVitest"

Add-Content $log ''
Add-Content $log '=== 3/5 build ==='
npm.cmd run build 2>&1 | Add-Content $log
$codeBuild = $LASTEXITCODE
Add-Content $log "--- exit $codeBuild"

Add-Content $log ''
Add-Content $log '=== 4/5 e2e (Playwright, dev server :5190) ==='
npm.cmd run test:browser 2>&1 | Add-Content $log
$codeE2e = $LASTEXITCODE
Add-Content $log "--- exit $codeE2e"

Add-Content $log ''
Add-Content $log '=== 5/5 capture real pages (dev server :5191) ==='
$dev = Start-Process -FilePath 'node' -ArgumentList 'node_modules\vite\bin\vite.js','--host','127.0.0.1','--port','5191','--strictPort' -WorkingDirectory $frontend -PassThru -WindowStyle Hidden
$ready = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 1
  try {
    $probe = Invoke-WebRequest -Uri 'http://127.0.0.1:5191/login' -UseBasicParsing -TimeoutSec 2
    if ($probe.StatusCode -eq 200) { $ready = $true; break }
  } catch { }
}
Add-Content $log "dev server ready: $ready (pid $($dev.Id))"
if ($ready) {
  $env:CAPTURE_BASE = 'http://127.0.0.1:5191'
  node (Join-Path $root 'design-mockups\capture-real-pages.cjs') 2>&1 | Add-Content $log
  $codeCapture = $LASTEXITCODE
} else {
  $codeCapture = 99
  Add-Content $log 'dev server 未就绪，跳过截图'
}
Add-Content $log "--- exit $codeCapture"
Stop-Process -Id $dev.Id -Force -ErrorAction SilentlyContinue

Add-Content $log ''
Add-Content $log "SUMMARY typecheck=$codeTypecheck vitest=$codeVitest build=$codeBuild e2e=$codeE2e capture=$codeCapture"
Write-Output "SUMMARY typecheck=$codeTypecheck vitest=$codeVitest build=$codeBuild e2e=$codeE2e capture=$codeCapture"
