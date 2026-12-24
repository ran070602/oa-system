# 后端集成测试数据库

认证、请假、出差、差旅报销、审批路径、加班/转正/离职和即时通讯的数据库测试固定连接 `127.0.0.1:33361/oa_integration_test`。只允许通过 `-Doa.it.mysql.port=<端口>` 调整端口。连接用户名和密码分别通过 `OA_DB_IT_USERNAME`、`OA_DB_IT_PASSWORD` 提供。建议使用仅获该库权限的本机测试账号。

## 准备测试库

在本机测试 MySQL 上使用全新的 `oa_integration_test`，仅加载合成数据。用临时副本执行下列 SQL，先把 `01_schema.sql` 的建库名和 `USE` 目标从 `oa_system` 改为 `oa_integration_test`，将 `02_init_data.sql`、`04_seed_15_employees.sql`、`23_approval_finance_reviewers.sql` 中的 `oa_auth_test` 改为 `oa_integration_test`。未修改的演示脚本会切回联调库。

按序执行 01、02、04、05 至 15、18 至 21、23、24。每次执行前核对连接的服务器与 schema，遇错停止。使用 BCrypt 为测试库中的演示账号设置测试密码。流程用例可在该库生成 Flowable 表，建议先执行请假或审批路径测试，再运行要求引擎表已存在的人事、即时通讯测试。

## 运行

进入 `backend`，先设置专用数据库凭据。按需设置对应套件开关：

| 开关 | 用例 | 登录测试所需环境变量 |
| --- | --- | --- |
| `OA_AUTH_IT=1` | `AuthHttpDatabaseTest`、`AuthSessionDatabaseTest` | `OA_AUTH_IT_EMP_PASSWORD`（E003） |
| `OA_LEAVE_IT=1` | `LeaveDatabaseIT`、`TravelDatabaseIT`、`TravelExpenseDatabaseIT`、`ApprovalRoutingDatabaseIT` | `OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD`（E003、E002、E001、E005）；审批路径用例也用员工测试密码登录 E013、E014 |
| `OA_STAFF_IT=1` | `StaffApplicationDatabaseIT` | 无 |
| `OA_IM_IT=1` | `ImDatabaseIT` | 无 |

```powershell
mvn -B -ntp '-Dtest=AuthHttpDatabaseTest,AuthSessionDatabaseTest,LeaveDatabaseIT,TravelDatabaseIT,TravelExpenseDatabaseIT,ApprovalRoutingDatabaseIT' test
mvn -B -ntp '-Dtest=StaffApplicationDatabaseIT,ImDatabaseIT' test
```

`mvn verify` 会发现认证的两个 `*Test`，未启用 `OA_AUTH_IT` 时跳过。其余 `*IT` 需要显式指定。可重复使用专用库，但部分用例会留下测试行和会话。

Flowable 沙箱已有启动校验，只接受 `FLOWABLE_TEST_DB_URL=jdbc:mysql://127.0.0.1:3306/oa_flowable_test`。执行 `mvn -B -ntp '-Dtest=FlowableSandboxIT' test` 另需 `FLOWABLE_TEST_DB_USERNAME`、`FLOWABLE_TEST_DB_PASSWORD`。个人中心、任务协同继续使用各自的专用测试库。

浏览器真实联调测试通过前端地址访问正在运行的后端。执行前需另行启动连接 `oa_integration_test` 的后端，并将两个测试站点的代理指向该进程，避免使用日常联调进程。后端测试配置不会改变现有进程使用的库。
