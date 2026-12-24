# 请假 V1 已确认规则补充

- 总部普通员工请假达到或超过 72 小时时，若部门负责人和总部负责人是同一名员工，按员工身份去重，只生成一次审批任务。预计路径与启动时实际分配使用相同的解析逻辑。
- 无有效部门负责人、总部负责人或部门关系异常时，安全拒绝；普通员工不能因本部门负责人无效而自动向上回退。申请人是总部负责人时，本期安全拒绝。
- 其余规则沿用产品负责人维护的[《请假审批 V1 业务规则》](请假审批V1业务规则.md)。本文件只记录本批确认的补充；原文已合并进本仓库，不再涉及未提交的其他工作区。
- 以上补充与实现一致：去重、自审拒绝与无有效负责人时的拒绝见 `backend/src/main/java/com/yuma/oa/modules/organization/infrastructure/OrganizationApproverDirectory.java:40-57`（申请人本人任总部负责人时拒绝在第 45 行，管理本部门时只生成总部审批、并再次去重在第 46-54 行）。

> 2026-11-22 复核：上述解析逻辑与行号经当前代码核对仍然有效，本批补充未变。
>
> 2026-11-22 路由复核（提交 `0460c80`）：上条引用的行号已随该提交变动，现行位置为——申请人本人任总部负责人时拒绝 `backend/src/main/java/com/yuma/oa/modules/organization/infrastructure/OrganizationApproverDirectory.java:33-35`，向上寻找首个有效负责人在 `:38-43`，按员工身份去重 `:94-96`，已指定但失效的负责人安全拒绝 `:98-103`，组织断链/环路拒绝 `:79-92`。**第 1 条的「达到或超过 72 小时」前提已失效**：请假与加班现固定一级、时长不参与审批分级（同文件 `:47-48`，`resolveLeaveApprovers` 的 `durationHours` 仅为签名兼容，`:20-22`、`backend/src/main/java/com/yuma/oa/modules/organization/application/ApproverDirectory.java:12-13`），因此不再存在需要与总部负责人去重的第二级。去重、自审拒绝与无效负责人安全拒绝这三条结论本身不变，并已扩展到全部七类审批路径，见 [七类业务审批规则](approval-routing-rules-2026-11.md)。
>
> 2026-11-24 补充（提交 `ff95bd8`、`4989b36`）：转正、离职两类人事申请自此有业务入口（`POST /api/v1/staff-applications/regularization|resignation`，见 [加班、转正、离职申请接口 V1](../api/staff-applications-v1.md)），其审批路径即本文同源的解析与例外规则在 `REGULARIZATION`／`RESIGNATION` 上的应用——直属审批人 → HR 部门负责人，HR 负责人本人申请只经总部、已在一级时由总部复核（`backend/src/main/java/com/yuma/oa/modules/organization/infrastructure/OrganizationApproverDirectory.java:51-60`）。去重与安全拒绝结论不变，本文无需修订。
>
> 2026-11-28 复核（提交 `c663781`，按已提交 HEAD `86b2b80`）：**七类业务现已全部有业务入口**——费用报销（`EXPENSE`）由提交 `c663781` 落地（`backend/src/main/java/com/yuma/oa/modules/expense/`，端点 `/api/v1/expense-applications`），其审批路径复用本文同源解析器，见 `backend/src/main/java/com/yuma/oa/modules/organization/infrastructure/OrganizationApproverDirectory.java:50`（`case TRAVEL_EXPENSE, EXPENSE -> result.add(financeReviewer(applicantId, first))`，即直属审批人 → 财务复核）。另：前加签、后加签、转办与回退已实现（`/api/v1/approval-operations/{businessType}/tasks/{taskId}`，见 [通用审批扩展与费用报销实现](../api/approval-operations-implementation.md)），**不改变**本文的去重、自审拒绝与安全拒绝三条结论——扩展动作仍是同一任务上的办理方式，不新增审批层级。上文 2026-11-22 与 2026-11-24 引用的 `OrganizationApproverDirectory.java` 行号经 HEAD 复核仍然有效（`:33-35`、`:38-43`、`:47-48`、`:51-60`、`:79-92`、`:94-96`、`:98-103`）。
