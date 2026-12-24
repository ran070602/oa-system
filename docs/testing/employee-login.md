# 从登录请求到当前员工

> 历史记录：本文描述已停用的 Session 方案和旧接口，不适用于现有 JWT 登录。旧启动脚本已禁用，请使用 [当前本地启动说明](auth-runtime-review.md)；不要执行本文中的初始化命令。

本批使用本机 18081 端口、local,auth-only Profile 和独立库 oa_auth_test。现有 Flowable 调试环境使用自己的端口和数据库。身份接口不会出现在 flowable-test 中。

## 1. 准备两种身份

初次在 Windows PowerShell 7、JDK 21 和 Maven 环境下，从仓库根目录运行以下命令。交互输入的是本机 MySQL 用户名和密码。脚本会先构建后端，再将 V1 表结构和演示数据载入新库，仅给两个合成账号设置 BCrypt 密码摘要。建库语句在同名库存在时会失败，避免覆盖。以后启动省略 -Initialize；修改代码后先在 backend 执行 mvn verify。

```powershell
pwsh -File .\backend\tools\Start-AuthDemo.ps1 -Initialize
```

| 登录名 | 对应员工 | 权限检查 |
|---|---|---|
| demo.engineer | E003 技术部员工 | 无 leave.decide，返回 403 |
| demo.techlead | E002 技术部负责人 | 有 leave.decide，返回 200 |

密码各自随机生成，脚本把它们用当前 Windows 用户的 DPAPI 加密保存到用户目录。要在 Apifox 本机调试中粘贴密码，可在同一 Windows 用户的 PowerShell 中执行下面的命令；把登录名换为当前测试账号。避免保存或同步带真实密码的请求示例。使用后清空剪贴板。

```powershell
$login = 'demo.engineer'
$encrypted = Get-Content "$env:LOCALAPPDATA\OA-System\auth-demo\$login.dpapi"
$secret = ConvertTo-SecureString $encrypted
Set-Clipboard ([Net.NetworkCredential]::new('', $secret).Password)
```

## 2. 按顺序操作 Apifox

设置本地环境前置 URL 为 http://127.0.0.1:18081，打开 Cookie 管理。全程使用同一主机名。GET 无需 Body，POST 使用 Body → JSON。

1. 清除本机旧会话 Cookie，发送 GET /api/v1/employees/me。预期 HTTP 401，code=UNAUTHENTICATED。
2. 发送 POST /api/v1/auth/login，JSON 字段为 loginName 和 password，例如 `{"loginName":"demo.engineer","password":"在此粘贴本机生成的密码"}`。预期 200、code=OK。查看 Set-Cookie，客户端会保存 JSESSIONID。数据库账号和 OA 账号在这里承担不同职责。
3. 再发 GET /api/v1/employees/me，查看 data.employeeNo=E003 和所属部门 TECH。即使 URL 后加 ?employeeNo=E002，结果仍应是 E003。
4. 同一会话发 GET /api/v1/auth/approval-access。预期 403、code=FORBIDDEN。这个只读端点只检查权限，不创建或办理审批。
5. 使用 demo.techlead 及其独立密码重复登录。再次查本人应为 E002，权限检查为 200、data=leave.decide。登录会使当前客户端的旧会话失效。重启后端或会话空闲 30 分钟后需要重新登录。

## 3. 对照代码理解结果

- EmployeeLoginController 接收 JSON 并校验格式。EmployeeLoginService 用 LoginAccountMapper 查启用账号，BCrypt 比对密码，然后通过 EmployeeDirectory 确认有在职员工。未找到账号、错误密码及不符合员工条件统一返回 401。
- 登录成功时，服务端创建新会话，仅在会话内保存用户 ID；浏览器持有 HttpOnly、SameSite=Strict 的会话标识。前端无需保存密码、员工 ID 或把令牌放进 localStorage。
- 查本人时从会话取用户 ID，复查账号启用与员工在职状态，沿 org_employee.user_id 查到员工，最后从所属部门取名称。客户端提供的员工编号不参与选人。
- 审批权限检查再沿 sys_user_role → sys_role_permission → sys_permission 查 leave.decide。因此登录成功与具备审批权是两个独立条件。未来办理具体任务还必须核对实际办理人。
- PC 前端联调建议用开发服务器反向代理 /api 到本机 18081，让浏览器在同一来源发带 Cookie 的请求。避免在 localhost 和 127.0.0.1 之间切换。本阶段未接入前端页面。

验收可以从上述业务入口重放。自动化测试位于 FoundationTest，可在 backend 下运行 mvn verify；模拟仓储用例验证会话和鉴权边界，真实 MySQL 联调验证查询、密码摘要及数据库角色映射。
