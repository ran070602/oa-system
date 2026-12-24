# 认证运行与安全复查

## 本地启动

仅使用已准备好的隔离测试库 `oa_auth_test`。首次联调请先按[数据库准备指南](../../database/README.md)完成 OA 迁移、测试账号密码初始化和 Flowable 引擎表准备。前端以 `http://localhost:5173` 提供页面，通过 Vite 代理 `/api` 到 `http://127.0.0.1:8080`，即本机后端。浏览器实际 Origin 必须与 `OA_AUTH_WEB_ORIGIN` 完全一致，包括主机名及端口；`localhost` 与 `127.0.0.1` 不是同一浏览器 Origin。

在 `backend` 运行 `mvn verify`。认证数据库用例（`AuthHttpDatabaseTest`、`AuthSessionDatabaseTest`）只在设置 `OA_AUTH_IT=1` 时执行，且需要提供隔离库 `oa_auth_test` 的 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD` 与测试账号密码 `OA_AUTH_IT_EMP_PASSWORD`，未设置时这些用例会被跳过。随后在同一 PowerShell 会话中：

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_auth_test'
$env:DB_USERNAME = Read-Host 'Local test MySQL username'
$env:DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local test MySQL password' -AsSecureString)).Password
$env:AUTH_JWT_SECRET = [Net.NetworkCredential]::new('', (Read-Host 'Base64 signing key' -AsSecureString)).Password
$env:OA_AUTH_WEB_ORIGIN = 'http://localhost:5173'
$env:OA_AUTH_COOKIE_SECURE = 'false'
$env:OA_ATTACHMENT_DIR = Join-Path $env:LOCALAPPDATA 'OA-System/test-attachments'
mvn -B -ntp '-DskipTests' '-Dspring-boot.run.profiles=local' '-Dspring-boot.run.arguments=--server.port=8080' spring-boot:run
```

另开 PowerShell，在前端 `frontend` 目录直接启动即可：前端固定调用真实接口，`/api` 由 Vite 代理到后端（默认 `http://127.0.0.1:8080`，可用 `OA_API_PROXY_TARGET` 覆盖）：

```powershell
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

只读核实连接到本机 `oa_auth_test`，会话表和必要字段存在；使用隔离账号执行 `mvn -B -ntp verify`，共 19 项、通过 19、失败 0、跳过 0，其中 HTTP 数据库测试 4 项、会话映射数据库测试 1 项。实际覆盖登录、刷新后的旧凭证重试、两次并发刷新、刷新与退出竞争、多设备单独退出，以及会话轮换、窗口过期和撤销；窗口过期通过测试事务内修改测试会话时间验证。测试运行在 JDK 25，不代表重新进行 JDK 21 验收。偶发登录 401 未复现，根因仍未定位；当前结果不能排除偶发环境问题。未执行浏览器验收或 DSH 独立审查。（本节为当日快照：19 项是当次实际执行的用例数，此后测试类与用例已扩充，当前清单以 `backend/src/test/java` 与 `backend/pom.xml` 为准；结论与日期按原样保留。）

## 2026-11-22 测试类与启用条件复核

按 `backend/src/test/java`（`git ls-files` 计 21 个测试类）复核数据库用例的启用条件；**未重新执行测试**，上文 19 项 / 19 通过仍为 2026-11-06 当次结果：

- `AuthHttpDatabaseTest`、`AuthSessionDatabaseTest`：`OA_AUTH_IT=1`，连接 `oa_auth_test`，凭据 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`，另需测试账号密码 `OA_AUTH_IT_EMP_PASSWORD`。
- `LeaveDatabaseIT`（另需 `OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD`）、`TravelDatabaseIT`、`TravelExpenseDatabaseIT`：`OA_LEAVE_IT=1`，连接 `oa_auth_test`（可用 `oa.it.mysql.port` 覆盖端口，默认 3306）。
- `ImDatabaseIT`：`OA_IM_IT=1`，连接 `oa_auth_test`。
- `CollaborationDatabaseIT`：`OA_COLLAB_IT=1`，只允许连接 `127.0.0.1:33360/oa_collaboration_test`，凭据 `OA_COLLAB_IT_USERNAME`、`OA_COLLAB_IT_PASSWORD`。
- `PersonalCenterDatabaseIT`：`OA_PERSONAL_CENTER_IT=1`，只允许连接 `127.0.0.1:33358/oa_personal_center_test`，凭据 `OA_PERSONAL_CENTER_IT_USERNAME`、`OA_PERSONAL_CENTER_IT_PASSWORD`。
- `backend/pom.xml` 至今未配置 Failsafe，命名为 `*IT` 的用例不由默认 `mvn verify` 执行，需用 `-Dtest=<类名>` 显式运行；`AuthHttpDatabaseTest`、`AuthSessionDatabaseTest` 落在 Surefire 的 `*Test` 匹配范围内，但未设置 `OA_AUTH_IT=1` 时被条件禁用（跳过）。

### 2026-11-22 补充（提交 `0460c80` 后）

同日后段提交 `0460c80` 新增集成测试 `ApprovalRoutingDatabaseIT`，`git ls-files backend/src/test/java` 的已提交测试类由 21 增至 **22**（工作区另有未提交的 `modules/expense/` 测试文件不计入）。该用例不新增环境变量：与其他数据库 `*IT` 一样要求 `OA_LEAVE_IT=1` 并连接 `oa_auth_test`（`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`，端口可用 `oa.it.mysql.port` 覆盖），另需 `OA_LEAVE_IT_EMP_PASSWORD` 用于 E013/E014 财务复核路径的真实 HTTP 办理验证（开关与数据源见 `backend/src/test/java/com/yuma/oa/modules/organization/infrastructure/ApprovalRoutingDatabaseIT.java:28`、`:46-53`，财务路径断言见 `:129-150`）。上节「21 个」为该日更早时刻的统计，保留不改；当前数量以 22 为准。

## 2026-11-24 测试类数量复核（提交 `ff95bd8` 后）

按 `git ls-files backend/src/test/java` 复核，已提交测试类由 22 增至 **24** 个（其中 `*IT` 9 个）；**未重新执行测试**，上文各节的历史执行结果保持不变：

- 增量为提交 `ff95bd8` 新增的 `StaffApplicationDatabaseIT`、`StaffApplicationRequestTest`（`git show --stat ff95bd8`）。上节「22」为该日更早时刻的统计，保留不改；当前数量以 **24** 为准。工作区另有未提交的 `backend/src/test/java/com/yuma/oa/modules/expense/` 测试文件与已跟踪测试类的未提交扩展，不计入。
- `StaffApplicationDatabaseIT`：`@EnabledIfEnvironmentVariable(named="OA_STAFF_IT", matches="1")`（`backend/src/test/java/com/yuma/oa/modules/personnel/StaffApplicationDatabaseIT.java:40`），连接隔离库 `oa_auth_test`，凭据 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`（同文件 `:57-59`，按已提交版本 HEAD `ca563f7`）。已提交版本含 13 个 `@Test`，与 [加班、转正、离职后端验证记录](staff-applications-v1.md) 的「13 项」一致；工作区版本正被其他会话追加扩展用例（`@Test` 数量随时间变化），未提交，不计入本节数量。
- `StaffApplicationRequestTest` 为纯单元测试，随默认 `mvn verify` 执行（类名匹配 Surefire `*Test`）。
- `backend/pom.xml` 至今未配置 Failsafe Plugin，命名为 `*IT` 的用例仍不由默认 `mvn verify` 执行，需 `-Dtest=<类名>` 显式运行；本节结论与上节一致。

## 2026-11-28 测试类数量复核（提交 `c663781` 后，按已提交 HEAD `86b2b80`）

按 `git -c core.quotepath=false ls-files backend/src/test/java` 复核，**已提交测试类为 25 个**（其中 `*IT` **9 个**）；**未重新执行测试**，上文各节的历史执行结果（19 项 / 19 通过等）保持不变：

- 相对上节「24 个」，增量为提交 `c663781` 新增的 `ExpenseRequestTest`（`backend/src/test/java/com/yuma/oa/modules/expense/domain/ExpenseRequestTest.java`，45 行；`git show --stat c663781` 同时显示该提交改写了 `StaffApplicationDatabaseIT`、`TravelDatabaseIT`、`TravelExpenseDatabaseIT` 并新增费用报销与通用审批操作的**主代码**）。`ExpenseRequestTest` 是纯单元测试：2 个 `@Test` + 1 个 `@ParameterizedTest`，**不含环境变量开关**，类名匹配 Surefire `*Test`，随默认 `mvn verify` 执行。
- **`*IT` 9 个**（与上节一致）：`PersonalCenterDatabaseIT`、`FlowableSandboxIT`、`CollaborationDatabaseIT`、`ImDatabaseIT`、`LeaveDatabaseIT`、`ApprovalRoutingDatabaseIT`、`StaffApplicationDatabaseIT`、`TravelDatabaseIT`、`TravelExpenseDatabaseIT`。`AuthHttpDatabaseTest` 与 `AuthSessionDatabaseTest` 以 `Test` 结尾、落在 Surefire 范围内，但由 `OA_AUTH_IT=1` 条件禁用，**不计入 `*IT`**。
- **上节两处引用已随本提交过期，按 HEAD 更正**：`StaffApplicationDatabaseIT` 的 `@EnabledIfEnvironmentVariable(named="OA_STAFF_IT", matches="1")` 在 `backend/src/test/java/com/yuma/oa/modules/personnel/StaffApplicationDatabaseIT.java:40` ✓（上节引用正确）；但其**隔离库与凭据位置不再是 `:57-59`**——`:57` 现为 `@Autowired ExpenseService`，凭据在 `:188-191`（`:189` 固定连接 `127.0.0.1:3306/oa_auth_test`，`:190`／`:191` 读 `OA_AUTH_IT_USERNAME`／`OA_AUTH_IT_PASSWORD`）。同文件在 HEAD 已有 **22 个 `@Test`**（上节记「13 个 `@Test`」是 `ff95bd8` 时点的数目，已被 `c663781` 追加的扩展操作、费用报销与回退用例取代；`staff-applications-v1.md` 的「13 项」同理，属当时快照）。
- **工作区与 HEAD 的行号差异（不影响本节数量）**：工作区中 `StaffApplicationDatabaseIT`、`ApprovalRoutingDatabaseIT`、`LeaveDatabaseIT`、`TravelDatabaseIT`、`TravelExpenseDatabaseIT`、`ImDatabaseIT`、`AuthHttpDatabaseTest`、`AuthSessionDatabaseTest` 共 8 个已跟踪测试类存在**其他会话的未提交改动**，且引入了**未跟踪**的 `backend/src/test/java/com/yuma/oa/testsupport/IntegrationDatabase.java`。本节所有行号均取自**已提交 HEAD**，不采用工作区行号；未跟踪的 `testsupport/`（含 `IntegrationDatabaseTest.java`）与未提交改动不计入 25。
- 环境变量名依 HEAD 复核无变化：`OA_AUTH_IT`、`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`、`OA_AUTH_IT_EMP_PASSWORD`、`OA_LEAVE_IT`、`OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD`、`OA_IM_IT`、`OA_COLLAB_IT`／`OA_COLLAB_IT_USERNAME`／`OA_COLLAB_IT_PASSWORD`、`OA_PERSONAL_CENTER_IT`／`OA_PERSONAL_CENTER_IT_USERNAME`／`OA_PERSONAL_CENTER_IT_PASSWORD`、`OA_STAFF_IT`，以及端口覆盖 `oa.it.mysql.port`。**未新增变量**：`c663781` 的通用审批操作与费用报销用例复用 `OA_LEAVE_IT`／`OA_STAFF_IT` 与 `oa_auth_test`。
- `backend/pom.xml` 仍未配置 Failsafe Plugin，`*IT` 依旧不由默认 `mvn verify` 执行。费用报销与通用审批操作的执行证据（163 项、157 通过、6 跳过、0 失败；显式 `*IT` 42 项通过）见 [通用审批操作和费用报销验证记录](approval-operations-progress.md)，该结果由后端会话报告，本节未重新执行。
