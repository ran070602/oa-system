# 认证运行与安全复查

## 本地启动

仅使用已准备好的隔离测试库 `oa_auth_test`。首次联调请先按[数据库准备指南](../../database/README.md)完成 OA 迁移、测试账号密码初始化和 Flowable 引擎表准备。前端以 `http://localhost:5173` 提供页面，通过 Vite 代理 `/api` 到 `http://127.0.0.1:8080`，即本机后端。浏览器实际 Origin 必须与 `OA_AUTH_WEB_ORIGIN` 完全一致，包括主机名及端口；`localhost` 与 `127.0.0.1` 不是同一浏览器 Origin。

在 `backend` 运行 `mvn verify`，然后在同一 PowerShell 会话中：

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_auth_test'
$env:DB_USERNAME = Read-Host 'Local test MySQL username'
$env:DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local test MySQL password' -AsSecureString)).Password
$env:AUTH_JWT_SECRET = [Net.NetworkCredential]::new('', (Read-Host 'Base64 signing key' -AsSecureString)).Password
$env:OA_AUTH_WEB_ORIGIN = 'http://localhost:5173'
$env:OA_AUTH_COOKIE_SECURE = 'false'
$env:OA_ATTACHMENT_DIR = Join-Path $env:LOCALAPPDATA 'OA-System/test-attachments'
mvn -B -ntp '-DskipTests' '-Dspring-boot.run.profiles=local,leave,travel' '-Dspring-boot.run.arguments=--server.port=8080' spring-boot:run
```

另开 PowerShell，在前端工作区的 `frontend` 目录设置进程环境变量后启动。现有 `.env.development` 配置 Mock，优先级高于 `.env.local`，因此需要显式设置真实模式：

```powershell
$env:VITE_API_MODE = 'real'
$env:VITE_ENABLE_DEMO_ACCOUNTS = 'false'
$env:OA_API_PROXY_TARGET = 'http://127.0.0.1:8080'
npm.cmd run dev -- --host localhost --port 5173 --strictPort
```

访问 `http://localhost:5173`。前后端保持运行；结束时分别按 Ctrl+C。代理目标可用 127.0.0.1，浏览器地址仍须使用 localhost 才与 Origin 一致。

签名密钥须为至少 32 个随机字节的 Base64 编码，保存在受保护的位置；多实例需一致。重启沿用密钥可保持已有令牌的签名有效；更换密钥将使旧 Access Token 失效，也可能使刷新凭证的重试派生失效，用户可能需重新登录。附件目录必须位于静态资源目录以外且仅服务账号可访问；上述路径只适用于本机测试，正式环境另行配置持久存储、备份和访问权限。正式环境应使用 HTTPS、Secure Cookie 和同源反向代理；本机 HTTP 才能关闭 Secure。生产密钥轮换和会话撤销流程须上线前另行确定。

## 首次安装与连通性检查

首次启动前在 `frontend/` 运行 `npm.cmd ci` 安装锁文件中的依赖。后端启动后打开 [Actuator 健康检查](http://127.0.0.1:8080/actuator/health)，确认整体和数据库状态均为 UP。用已初始化的 E003（登录名 `demo.engineer`）在前端登录，账号密码来自本机初始化步骤。健康检查通过但业务查询报告缺表或缺列时，核对后端实际连接的库名和该功能的迁移编号。

## 浏览器验收

使用隔离测试账号登录，检查本人信息；刷新页面验证恢复登录，退出后确认受保护页面不可访问。普通员工访问管理员员工列表应被拒绝，管理员应可访问。错误密码返回 401；来源或专用请求头不匹配返回 403；服务异常应为 500。前端 Access Token 仅保存内存，登录、刷新及退出携带 `X-OA-CSRF: 1`。不要将凭据写入日志或截图。

## 刷新机制与风险

刷新后，旧凭证在 15 秒内可重试获得相同的新凭证，帮助处理响应丢失和并发；旧凭证泄露时攻击者在窗口内也可重放。窗口后旧凭证无效，若客户端没有收到新 Cookie，需要重新登录。退出撤销当前设备会话，不影响其他设备；前端仍需协调跨标签页刷新。建议目前保留既定机制，待负责人确认风险后再决定是否调整。

目前代码未发现登录失败限速、锁定或告警实现。上线前应评估网关或应用限速及审计，并考虑误锁定、代理地址、多实例一致性；本次不引入新基础设施。

## 独立审查重点

请 DSH 审查响应丢失及并发刷新、旧凭证重放、退出竞态和跨标签页同步；核对前端 Origin、代理及 Cookie 配置，检查敏感值未落入浏览器持久存储或日志。确认 401、403、500 不被统一当作密码错误。

## 2026-11-06 隔离库验证

只读核实连接到本机 `oa_auth_test`，会话表和必要字段存在；使用隔离账号执行 `mvn -B -ntp verify`，共 19 项、通过 19、失败 0、跳过 0，其中 HTTP 数据库测试 4 项、会话映射数据库测试 1 项。实际覆盖登录、刷新后的旧凭证重试、两次并发刷新、刷新与退出竞争、多设备单独退出，以及会话轮换、窗口过期和撤销；窗口过期通过测试事务内修改测试会话时间验证。测试运行在 JDK 25，不代表重新进行 JDK 21 验收。偶发登录 401 未复现，根因仍未定位；当前结果不能排除偶发环境问题。未执行浏览器验收或 DSH 独立审查。
