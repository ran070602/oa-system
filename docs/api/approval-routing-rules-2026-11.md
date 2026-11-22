# 七类审批路径变更：后端接入说明

规则以 `docs/production/approval-routing-rules-2026-11.md` 为准。

## 已有 HTTP 接口

不更改 URL、JSON 字段、字符串 ID、Bearer 认证、分页和 ApiResponse 结构。

- `POST /api/v1/leave-applications/preview`：71、72、73 小时均返回一个预计审批节点。E003 返回技术负责人，E004/E015 返回总部负责人。
- `POST /api/v1/leave-applications`：与预览使用同一解析器；真实任务以 Flowable 为准。
- `POST /api/v1/business-trips`：不再按 72 小时切换，普通员工任何时长都走直属负责人→总部；首次审批已是总部时不再重复。
- `POST /api/v1/travel-expenses`：JSON 草稿提交和 multipart 直接提交均走直属负责人→财务复核。原第一级同意后仍为 PENDING，财务同意后才为 APPROVED。
- 差旅报销的 `/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw` 沿用已有地址。E013/E014 必须有办理权限，且只能办理实际分配给自己的任务；授予角色不等于可办理所有任务。

## 错误与兼容

- 总部负责人申请：HTTP 422 / `APPLICANT_APPROVAL_UNSUPPORTED`。
- 必要审批人缺失/失效/缺少办理权限：HTTP 422 / `APPROVER_UNAVAILABLE`。
- 越权办理：HTTP 403；重复办理仍按原业务错误返回 HTTP 409。
- 不变更幂等键语义。同键重试原单不会按新规则再开一个流程。
- 前端不应硬编码二级人数、72 小时提示或“一级通过即完成”；应展示接口给出的预计节点、当前任务、历史和最终状态。

## 尚无业务入口的四类

费用报销、加班、转正、离职的规则调用方式分别为 `resolveApprovers(id, EXPENSE/OVERTIME/REGULARIZATION/RESIGNATION)`。这是内部 Java 契约，本批没有声称提供其不存在的 HTTP 申请和办理接口。业务服务接入时应在与业务写入相同事务内解析、把有序员工编号写入 Flowable，并保留申请人鉴权与幂等锁。

## 本地验证命令

在 backend 目录：

```powershell
mvn -o -B -ntp verify
mvn -o -B -ntp '-Dtest=OrganizationApproverDirectoryTest' test
mvn -o -B -ntp '-Doa.it.mysql.port=33361' '-Dtest=ApprovalRoutingDatabaseIT,LeaveDatabaseIT,TravelDatabaseIT,TravelExpenseDatabaseIT' test
```

默认 verify 不包含 `*IT`；认证数据库测试未启用时显示跳过。显式数据库测试要求 `OA_LEAVE_IT=1`，以及 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`、`OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD`。密码分别属于隔离库连接及 E003/E002/E001/E005 测试账号，只通过当前进程安全设置，不写入文档/代码。

目标固定为本机 oa_auth_test，端口由 `oa.it.mysql.port` 指定（默认 3306）。仅在核对隔离环境和脚本后运行。此次使用单独启动的临时 MySQL 8 实例，端口 33361；未连接既有 3306 数据库。测试实例在完成后停止，文件保留在被 Git 忽略的 target 下。
