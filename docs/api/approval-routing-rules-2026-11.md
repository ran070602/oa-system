# 七类审批路径变更：后端接入说明

规则以 `docs/production/approval-routing-rules-2026-11.md` 为准。

## 已有 HTTP 接口

不更改 URL、JSON 字段、字符串 ID、Bearer 认证、分页和 ApiResponse 结构。

- `POST /api/v1/leave-applications/preview`：71、72、73 小时均返回一个预计审批节点。E003 返回技术负责人，E004/E015 返回总部负责人。
- `POST /api/v1/leave-applications`：与预览使用同一解析器；真实任务以 Flowable 为准。
- `POST /api/v1/business-trips`：不再按 72 小时切换，普通员工任何时长都走直属负责人→总部；首次审批已是总部时不再重复。
- `POST /api/v1/travel-expenses`：JSON 草稿提交和 multipart 直接提交均走直属负责人→财务复核。原第一级同意后仍为 PENDING，财务同意后才为 APPROVED。
- 差旅报销的 `/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw` 沿用已有地址。E013/E014 必须有办理权限，且只能办理实际分配给自己的任务；授予角色不等于可办理所有任务。
- 2026-11-24 补充（对照提交 `ff95bd8`）：加班、转正、离职已有业务入口 `POST /api/v1/staff-applications/{type}`（`type` 取 `overtime`、`regularization`、`resignation`），以及 `/preview`、本人 `/`、`/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw`；提交与预览需 `leave.submit`、待办与办理需 `leave.decide`、撤回需 `leave.withdraw`（`StaffApplicationController.java:27,32,37,42,48,53,59,67` 与 `:28,33,43,60,68`，为 `ff95bd8` 当时行号，现已被 `c663781` 下移）。三类仍统一走本节同一解析器 `resolveApprovers`（`StaffApplicationService.java:44,64`）：加班为固定一级，转正/离职为直属负责人 → HR（`OrganizationApproverDirectory.java:48,51-60`）；流程 `oaStaffApplicationV1` 显式写入 `firstApprover`／`secondApprover`（`StaffApplicationService.java:72-73`）。接口与字段口径见 [加班、转正、离职申请后端 V1](staff-applications-v1.md)。
- 2026-11-24 补充（对照提交 `c663781`）：**费用报销（EXPENSE）已有 HTTP 入口** `POST /api/v1/expense-applications`（另有 `/preview`、本人 `GET`、`/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw`），走 `resolveApprovers(id, EXPENSE)` 的同一解析分支（`ExpenseService.java:56`、`OrganizationApproverDirectory.java:50,65-77`），即直属负责人 → 财务复核；流程 `oaExpenseV1` 写入 `firstApprover`／`secondApprover`（`ExpenseService.java:64-66`，`expense-v1.bpmn20.xml:3,6,8-10`）。七类业务的路径与权限总表见 [后端 README](../../backend/README.md)，完整口径见 [通用审批扩展与费用报销实现](approval-operations-implementation.md)。
- 2026-11-24 补充（对照提交 `c663781`）：上条 2026-11-24 补充中「待办与办理需 `leave.decide`」的说法已由该提交改为**服务层判定**——`/todo` 调用 `requireTodoAccess`，办理在公共上下文里校验，普通业务任务仍等效需要 `leave.decide`，但本人被分配的前/后加签任务也可访问（`ApprovalOperations.java:128-134,159`）。人事三类的 `@PreAuthorize("hasAuthority('leave.decide')")` 已从 `/todo` 与 `/complete` 移除（`StaffApplicationController.java:43,61`），请假、出差、差旅报销同样处理。

## 错误与兼容

- 总部负责人申请：HTTP 422 / `APPLICANT_APPROVAL_UNSUPPORTED`。
- 必要审批人缺失/失效/缺少办理权限：HTTP 422 / `APPROVER_UNAVAILABLE`。
- 越权办理：HTTP 403；重复办理仍按原业务错误返回 HTTP 409。
- 不变更幂等键语义。同键重试原单不会按新规则再开一个流程。
- 前端不应硬编码二级人数、72 小时提示或“一级通过即完成”；应展示接口给出的预计节点、当前任务、历史和最终状态。

## 尚无业务入口的四类

费用报销、加班、转正、离职的规则调用方式分别为 `resolveApprovers(id, EXPENSE/OVERTIME/REGULARIZATION/RESIGNATION)`。这是内部 Java 契约，本批没有声称提供其不存在的 HTTP 申请和办理接口。业务服务接入时应在与业务写入相同事务内解析、把有序员工编号写入 Flowable，并保留申请人鉴权与幂等锁。

> **2026-11-24 日期化补正（上段结论保留原貌，不改写）**：加班、转正、离职自提交 `ff95bd8` 起**已有 HTTP 申请与办理入口**，不再是「尚无业务入口」，其地址、权限与审批路径见本文上一节「已有 HTTP 接口」的 2026-11-24 补充及 [加班、转正、离职申请后端 V1](staff-applications-v1.md)；上段关于「与业务写入同事务解析、把有序员工编号写入 Flowable、保留申请人鉴权与幂等锁」的要求，已由该实现满足（`StaffApplicationService.java:51` 事务、`:64` 同事务内解析、`:72-73` 写入 `firstApprover`／`secondApprover`、`:55-61` 员工行锁与幂等键）。
> 因此本节标题所述的「四类」现只剩**费用报销（EXPENSE）**一类确实没有 HTTP 入口：其代码（`backend/src/main/java/com/yuma/oa/modules/expense/`）与迁移（`database/22_expense_application.sql`）在本仓库仍未提交，沿用原结论；`EXPENSE` 的解析分支已存在于 `OrganizationApproverDirectory.java:50`。已提交的迁移脚本为 01–21、23、24。
>
> **2026-11-24 二次补正（提交 `c663781`；上一段的「仍未提交」与「只剩费用报销」当时正确，此后作废，保留原貌）**：费用报销的代码与迁移 `database/22_expense_application.sql`、`database/25_approval_operations.sql`、`database/26_expense_application_event.sql` 已随该提交入库，`EXPENSE` 也有了 HTTP 入口（`backend/src/main/java/com/yuma/oa/modules/expense/interfaces/ExpenseController.java:17`，`POST /api/v1/expense-applications`），其提交在 `ExpenseService.java:56` 于写库同事务内调用 `resolveApprovers(..., EXPENSE)`、把两级工号写入 Flowable（`:64-66`）、并以员工行锁与 `requestId` 幂等键保护（`:47-53`）。本节标题的「尚无业务入口的四类」至此**四类全部已实现**，标题仅在历史语境下保留。已提交的迁移脚本现为 **01–26**（含 22、23、24、25、26）。

## 本地验证命令

在 backend 目录：

```powershell
mvn -o -B -ntp verify
mvn -o -B -ntp '-Dtest=OrganizationApproverDirectoryTest' test
mvn -o -B -ntp '-Doa.it.mysql.port=33361' '-Dtest=ApprovalRoutingDatabaseIT,LeaveDatabaseIT,TravelDatabaseIT,TravelExpenseDatabaseIT' test
```

默认 verify 不包含 `*IT`；认证数据库测试未启用时显示跳过。显式数据库测试要求 `OA_LEAVE_IT=1`，以及 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`、`OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD`。密码分别属于隔离库连接及 E003/E002/E001/E005 测试账号，只通过当前进程安全设置，不写入文档/代码。

目标固定为本机 oa_auth_test，端口由 `oa.it.mysql.port` 指定（默认 3306）。仅在核对隔离环境和脚本后运行。此次使用单独启动的临时 MySQL 8 实例，端口 33361；未连接既有 3306 数据库。测试实例在完成后停止，文件保留在被 Git 忽略的 target 下。

2026-11-24 补充（提交 `c663781`）：转办/前加签/后加签/回退与费用报销的覆盖在 `StaffApplicationDatabaseIT`（`@EnabledIfEnvironmentVariable(named="OA_STAFF_IT", matches="1")`，`StaffApplicationDatabaseIT.java:40`），运行前隔离库须已执行 `database/22_expense_application.sql`、`25_approval_operations.sql`、`26_expense_application_event.sql`：

```powershell
mvn -o -B -ntp '-Doa.it.mysql.port=33361' '-Dtest=StaffApplicationDatabaseIT' test
```

同一提交把 `TravelDatabaseIT.java:84` 与 `TravelExpenseDatabaseIT.java:87` 的 `allowedActions` 断言扩为 `APPROVE`、`REJECT`、`TRANSFER`、`ADD_SIGN_BEFORE`、`ADD_SIGN_AFTER`（首节点无 `RETURN_PREVIOUS`）。以上显式用例**本轮未执行**，仅核对代码与断言文本；实际执行结果须由运行者按上述命令记录。
