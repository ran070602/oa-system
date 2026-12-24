# Flowable 自动化回归

此文件保留技术验证的自动化测试入口；日常联调使用统一的 `local` 后端，不再单独启动模拟操作人的调试服务。

`FlowableSandboxIT` 保留两级流程和同事务回滚验证，不由默认 `mvn verify` 执行。需要显式指定独立的本机 `oa_flowable_test` 和测试账号环境变量 `FLOWABLE_TEST_DB_URL`、`FLOWABLE_TEST_DB_USERNAME`、`FLOWABLE_TEST_DB_PASSWORD` 后，在 `backend` 执行：

```powershell
mvn -B -ntp '-Dtest=FlowableSandboxIT' test
```

测试会写入隔离测试库中的流程实例与历史，并在需要时创建事务探针表；不会清空数据库。确认库地址和测试数据归属后再执行。正式业务的请假验证另见 [接口说明](../api/leave-v1-implementation.md)。

同批的 `LeaveDatabaseIT`、`TravelDatabaseIT`、`TravelExpenseDatabaseIT` 同样不由默认 `mvn verify` 执行（`*IT` 不在 Surefire 默认 includes 内），它们要求 `OA_LEAVE_IT=1` 并连接隔离库 `oa_auth_test`（`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`）；其中 `LeaveDatabaseIT` 还需 `OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD` 等账号密码变量。可用 `mvn -B -ntp '-Dtest=LeaveDatabaseIT' test` 逐个显式执行。

（2026-11-22 补充）其后新增的数据库用例同样只按显式命令执行：`ImDatabaseIT` 需 `OA_IM_IT=1` 并连接 `oa_auth_test`；`CollaborationDatabaseIT` 需 `OA_COLLAB_IT=1`，且只允许连接 `127.0.0.1:33360/oa_collaboration_test`（`OA_COLLAB_IT_USERNAME`、`OA_COLLAB_IT_PASSWORD`）；`PersonalCenterDatabaseIT` 需 `OA_PERSONAL_CENTER_IT=1`，且只允许连接 `127.0.0.1:33358/oa_personal_center_test`（`OA_PERSONAL_CENTER_IT_USERNAME`、`OA_PERSONAL_CENTER_IT_PASSWORD`）。`backend/pom.xml` 未配置 Failsafe，上述 `*IT` 均不在默认 `mvn verify` 内。

（2026-11-22 补充二，提交 `0460c80`）`ApprovalRoutingDatabaseIT` 同为显式执行的数据库用例，条件与 `LeaveDatabaseIT` 一致：`OA_LEAVE_IT=1`、连接隔离库 `oa_auth_test`（`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`，端口可用 `oa.it.mysql.port` 覆盖），并需 `OA_LEAVE_IT_EMP_PASSWORD`（用于 E013/E014 财务复核路径的真实 HTTP 办理断言）。它用回滚事务逐项验证七类审批路径，并断言申请记录与引擎历史均无残留。可用 `mvn -B -ntp '-Dtest=ApprovalRoutingDatabaseIT' test` 显式执行，执行结果见 [七类审批规则验证记录](approval-routing-2026-11.md)。

（2026-11-24 补充，提交 `ff95bd8`）`StaffApplicationDatabaseIT`（加班、转正、离职三类申请）同样不由默认 `mvn verify` 执行，其开关是**独立的** `OA_STAFF_IT=1`（`backend/src/test/java/com/yuma/oa/modules/personnel/StaffApplicationDatabaseIT.java:40`，注意不是 `OA_LEAVE_IT`），连接隔离库 `oa_auth_test`，凭据 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`（同文件 `:57-59`，按已提交版本 HEAD `ca563f7`）；同批新增的 `StaffApplicationRequestTest` 是单元测试，随默认 `mvn verify` 执行。可用 `mvn -B -ntp '-Dtest=StaffApplicationDatabaseIT' test` 显式执行，执行结果见 [加班、转正、离职后端验证记录](staff-applications-v1.md)。`backend/pom.xml` 至今未配置 Failsafe，上述 `*IT` 均不在默认 `mvn verify` 内，该结论不变。

（2026-11-28 补充，提交 `c663781`，按已提交 HEAD `86b2b80`）**无新增环境变量**，通用审批扩展动作与费用报销的用例复用既有开关与隔离库：

- `StaffApplicationDatabaseIT` 的启用开关仍为 `OA_STAFF_IT=1`（`backend/src/test/java/com/yuma/oa/modules/personnel/StaffApplicationDatabaseIT.java:40` ✓），但上条引用的凭据位置 `:57-59` 在本提交后**已失效**——HEAD 中凭据在 **`:188-191`**（`:189` 固定 `jdbc:mysql://127.0.0.1:3306/oa_auth_test`，`:190`／`:191` 读 `OA_AUTH_IT_USERNAME`／`OA_AUTH_IT_PASSWORD`）。该文件在 HEAD 已含 **22 个 `@Test`**（上条所在的 `ff95bd8` 时点为 13 个），覆盖加签/转办/回退、费用报销幂等与财务复核、竞争与回滚。
- 新增 **`ExpenseRequestTest`**（`backend/src/test/java/com/yuma/oa/modules/expense/domain/ExpenseRequestTest.java`）：纯**单元**测试，无环境变量开关，随默认 `mvn verify` 执行。
- 上条标注的「同批新增的 `StaffApplicationRequestTest` 是单元测试」仍然成立。`backend/pom.xml` 依旧未配置 Failsafe，`*IT` 仍不在默认 `mvn verify` 内。
- 本批的实际执行结果（默认 `mvn -B -ntp verify` 163 项 157 通过 6 跳过 0 失败；显式 `-Dtest=LeaveDatabaseIT,TravelDatabaseIT,TravelExpenseDatabaseIT,StaffApplicationDatabaseIT` 42 项全部通过）见 [通用审批操作和费用报销验证记录](approval-operations-progress.md)；本文件未重新执行这些用例。
