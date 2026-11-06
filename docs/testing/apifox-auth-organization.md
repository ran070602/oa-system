# Apifox 验证登录与 15 人组织

> 本文下方保留历史记录，**所有操作步骤均已过期，不可执行**。当前启动和浏览器验收步骤见 `docs/testing/auth-runtime-review.md`；接口以 `docs/api/auth-organization-v1.md` 为准。不要按本文操作修改 oa_demo。

本机以 local Profile 启动，数据库指向 oa_demo。需要 DB_URL、DB_USERNAME、DB_PASSWORD 和 AUTH_JWT_SECRET 四个环境变量。JWT 密钥须为至少 32 随机字节的 Base64 编码，账号密码从本机 DPAPI 文件读取。凭据不要保存到 Apifox 云端示例。

## 准备

在 D:\workspace\oa-system-auth\backend 下运行 `mvn verify`。首次在正确的 oa_demo 库上运行数据库/04_seed_15_employees.sql，需选择“遇错停止”。随后运行 `pwsh -File .\tools\Initialize-DemoPasswords.ps1 -Database oa_demo`。重复执行不会更改已有密码；确需重置时显式传 -Reset。启动后端前设置专用数据库环境变量和 AUTH_JWT_SECRET，启用 local Profile。Swagger UI 位于 http://127.0.0.1:8080/swagger-ui/index.html，OpenAPI JSON 位于 http://127.0.0.1:8080/v3/api-docs。

在 backend 目录用 PowerShell 临时启动时可执行下列命令。密钥每次重新生成会使上次的 Token 失效，Apifox 重新登录即可。不要把密钥或数据库密码粘贴到聊天或提交文件。

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_demo'
$env:DB_USERNAME = Read-Host 'Local MySQL username'
$env:DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local MySQL password' -AsSecureString)).Password
$env:AUTH_JWT_SECRET = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
java -jar .\target\oa-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=local
```

获取一个账号的密码到本机剪贴板，下面以 E003 为例。E001 对应 demo.director，E002 对应 demo.techlead，E003 对应 demo.engineer。其他编号的登录名为 demo.e005 等。

```powershell
$encrypted = (Get-Content -Raw "$env:LOCALAPPDATA\OA-System\oa_demo-passwords\E003.dpapi").Trim()
Set-Clipboard ([Net.NetworkCredential]::new('', (ConvertTo-SecureString $encrypted)).Password)
```

## 请求顺序

Apifox 新建本地环境，base_url 设为 http://127.0.0.1:8080，通过该环境的 /v3/api-docs 导入。发送 POST {{base_url}}/api/v1/auth/login，请求 JSON 为 `{"loginName":"demo.engineer","password":"粘贴本机生成的密码"}`。响应 data.accessToken 是新的访问令牌。将它填入 Apifox 的 Auth → Bearer Token，或加请求头 Authorization: Bearer <token>。GET /api/v1/auth/me 应返回 E003、TECH、EMPLOYEE。GET /api/v1/departments/tree 应返回一棵以 HQ 为根、四个子部门的树。GET /api/v1/employees 应返回 403。更换为 E001 登录后，/auth/me 应包含 SYSTEM_ADMIN 和 organization.manage；员工列表 total=15，查询 ?departmentCode=TECH 应为 5，/employees/3 应返回 E003。E002 登录后应有 APPROVER，但访问员工列表仍为 403。

错误密码和未知用户名返回 401。去掉或伪造 Bearer Token 返回 401，超过 1800 秒的 Token 返回 401。若管理员在隔离测试库禁用账号或把员工置为 LEFT，该账号的新登录及旧 Token 均应返回 401；恢复测试状态后再继续。实际测试时不要修改真实员工资料。密码摘要不应出现在任何响应中。

前端只需保存当前 Token 并在请求头传 Bearer，使用 /auth/me 建立页面身份。服务端不采用传入的 employeeNo 作为认证依据。
