# 出差与差旅报销开发说明

本文件描述开发中的实现，不代表正式上线验收。下文记录出差、差旅报销草稿与附件，以及差旅报销提交审批（草稿提交与「单据 + 附件一次提交」两个入口）。

差旅报销 V1 的审批路径是**两级**：直属负责人 → 财务复核（FIN 部门负责人）（`OrganizationApproverDirectory.java:50,65-77`）。隔离库集成测试 `TravelExpenseDatabaseIT` 覆盖普通员工提交 71、72、73 小时的报销申请：三笔都先由部门负责人办理，随后生成财务复核待办（演示库为 E012），财务同意后流程才结束（`TravelExpenseDatabaseIT.java:71,93,96,107`）；有活跃任务即 `PENDING`，因此一级同意后单据仍为审批中（`TravelExpenseQueryRepository.java:15,95`），历史依次为 `SUBMIT`、`APPROVE`、`APPROVE`。本文件早期「只解析上一级负责人、一级同意即结束」的口径自 2026-11-22（提交 `0460c80`）起作废，取而代之的规则全文见 [七类审批路径后端接入说明](approval-routing-rules-2026-11.md)。该测试通过业务服务提交和办理，浏览器联调另行验收。

## 前置条件

- 仅在经确认的隔离库按顺序审查并执行 09–14；MySQL DDL 隐式提交、脚本不可盲目重复执行。请假提交现在依赖 09；差旅报销提交审批还依赖 13（把草稿关联到 Flowable 实例）和 14（`oa_travel_expense_event` 操作记录，见 `database/README.md` 的脚本表）。财务复核待办要求办理人具备 `leave.decide`；演示库用 `database/23_approval_finance_reviewers.sql` 为 FIN 部门的 E013/E014 补发已有 APPROVER 角色（只针对 `oa_auth_test`、可重复执行，正式环境须由管理员审核实际复核人）；该脚本在 2026-11-22 的验证中**尚未执行**，E013/E014 仍只有 EMPLOYEE 角色，当前演示库的财务复核实际由已有 APPROVER 的 FIN 部门负责人 E012 承担（见提交 `834f671` 的说明）。
- 后端使用 `local` 配置，`OA_ATTACHMENT_DIR` 指向服务端受保护、非静态公开目录；缺少该配置时附件上传和下载不可用。正式环境需独立确定持久化、备份与恢复机制。
- 当前出差接口复用 `leave.submit`、`leave.decide`、`leave.withdraw` 权限，是否拆分权限点须后续评审。**2026-11-24（提交 `c663781`）**：`leave.decide` 不再写在 `/todo` 与办理端点的 `@PreAuthorize` 上，改由服务层以「在职且启用 + 具备 `leave.decide`」判定（`ApprovalOperationStore.java:33-39`、`ApprovalOperations.java:159`），效果对普通业务任务等价，但加签任务按实际分配放行。不同员工的申请、任务和附件在服务端校验身份及归属。

## 出差接口

- `POST /api/v1/business-trips` 提交并启动 Flowable；请求包括 `businessType`、`departureCity`、`destinationCity`、`startTime`、`endTime`、`estimatedAmount`、`purpose`、`remark`、`requestId`。时间使用整点 `+08:00`，请求标识使用 UUID，同键同内容返回原申请。
- `GET /api/v1/business-trips` 查询本人申请；`GET /api/v1/business-trips/todo` 查询本人待办；`GET /api/v1/business-trips/done` 查询本人已办，均支持 `page`、`size`。
- `GET /api/v1/business-trips/{id}` 查看授权详情与历史；`POST /api/v1/business-trips/tasks/{taskId}/complete` 办理；`POST /api/v1/business-trips/{id}/withdraw` 撤回。驳回意见必填。
- 出差与请假共用员工行锁和时段检查；历史结果未知的记录保守阻止重叠。审批状态以 Flowable 为准。
- **2026-11-24 复核（提交 `c663781`）**：`/todo` 与 `POST /tasks/{taskId}/complete` 上的 `@PreAuthorize("hasAuthority('leave.decide')")` 已移除，改由服务层判定（`BusinessTripController.java:45,63-69`；`ApprovalOperations.java:128-134,159`）——普通业务任务仍等效需要 `leave.decide`，本人被分配的前/后加签任务也可访问。同批为出差新增独立扩展端点 `/api/v1/approval-operations/business-trip/tasks/{taskId}`（`GET /candidates`、`POST /transfer`、`POST /add-sign`、`POST /return-previous`），详情 `allowedActions` 增加 `TRANSFER`／`ADD_SIGN_BEFORE`／`ADD_SIGN_AFTER`／`RETURN_PREVIOUS`（第二节点才有回退），`history` 新增可空 `targetEmployeeId`／`targetEmployeeName`／`taskKind`；契约与差异见 [审批任务扩展接口契约 V1](审批任务扩展接口契约.md)，实现口径见 [通用审批扩展与费用报销实现](approval-operations-implementation.md)。`TravelDatabaseIT.java:84` 已把首节点 `allowedActions` 断言改为 `APPROVE`、`REJECT`、`TRANSFER`、`ADD_SIGN_BEFORE`、`ADD_SIGN_AFTER`（首节点无 `RETURN_PREVIOUS`；**本轮未执行该用例**）。

## 差旅报销草稿

- `GET /api/v1/travel-expense-drafts` 查询本人最近 100 条草稿；`POST` 创建草稿，请求字段为 `businessType`、`startTime`、`endTime`、`requestedAmount`、`purpose`、`requestId`（`TravelExpenseDraftService.java:26`），使用 `requestId` 防止相同请求重复创建。`businessType` 沿用出差枚举，`purpose` 必填，金额可选且必须大于 0、最多两位小数，时间同样要求整点 `+08:00`；报销对应已发生的行程，允许过去时间（`TravelRules.java:15-21`、`TravelExpenseRequest.java:24`）。
- `GET /api/v1/travel-expense-drafts/{draftId}/attachments` 列出本人草稿附件；`POST` 同一路径上传单个附件；`GET /api/v1/travel-expense-drafts/attachments/{id}` 由本人下载。只允许 PDF、PNG、JPG，最多 5 个、每个不超过 10 MiB；服务端检查文件头和扩展名。
- 附件以随机 ID 存储，下载使用附件形式并禁止浏览器嗅探；数据库事务回滚时尝试删除本次新写文件。进程异常退出可能产生孤儿文件，正式部署前需制定安全盘点与清理方案，不得盲目删除文件。

## 差旅报销提交审批

报销单有两种提交入口：草稿提交（JSON，先经草稿接口建单）和一次提交（`multipart/form-data`，在同一请求内建单、存附件并启动流程）。草稿提交只做「草稿 → 审批中」的一次性状态跃迁，业务字段从草稿行读取并复核；一次提交由服务端按请求内容直接建单，单据行、附件元数据与流程实例同事务。两者共用草稿表、附件表和流程 `oaTravelExpenseV1`，实例 businessKey 为 `expense:<draftId>`，并显式写入 `secondApprover`：两级时写财务复核人工号，只有一级时才写 `null`（`TravelExpenseSubmissionService.java:105-111`）。回执 `applicationId` 就是单据（草稿）ID。

- `POST /api/v1/travel-expenses`（`application/json`）请求体只有 `draftId`、`requestId`（`TravelExpenseController.java:40,44-45`），业务字段由服务端从草稿行还原并复核（`TravelExpenseSubmissionService.java:82-83,101`），草稿不属于当前员工时返回 404 `NOT_FOUND`（`TravelExpenseSubmissionService.java:81`）。
- `POST /api/v1/travel-expenses`（`multipart/form-data`）用 `request` JSON part 与可选、可重复的 `files` part 一次完成建单、存附件与提交，需 `leave.submit`（`TravelExpenseController.java:50-57`、`TravelExpenseSubmissionService.java:49-72`），口径见 [差旅报销一次提交接口](travel-expense-direct-submission.md)。
- 幂等：同键同内容返回原回执；同标识换内容返回 409 `IDEMPOTENCY_KEY_REUSED`；草稿已提交后换请求标识返回 409 `APPLICATION_STATE_CHANGED`（`TravelExpenseSubmissionService.java:85-100`，该 409 在 `:91` 抛出）；一次提交的内容指纹还包含附件顺序、文件名与内容摘要（`TravelExpenseSubmissionService.java:55-56`）。
- 审批人为直属负责人 + 财务复核人两级（`TravelExpenseSubmissionService.java:106` 调用 `ApproverDirectory.resolveApprovers(..., TRAVEL_EXPENSE)`，两级解析见 `OrganizationApproverDirectory.java:50,65-77`）；财务负责人是申请人或已在一级时，按配置 `oa.approval.routing.finance-alternate-employee-nos`（默认 `E013`、`E014`）在 FIN 部门内顺次选取，取不到即 422（`ApprovalRoutingProperties.java:11-13`）。
- `GET /api/v1/travel-expenses` 查询本人已提交的报销单；`GET /api/v1/travel-expenses/todo` 查询本人待办；`GET /api/v1/travel-expenses/{id}` 查看授权详情，含 `requestedAmount`、`history`、`currentTaskId`、`allowedActions`（`TravelExpenseQueryRepository.java:37-38`）；`GET /api/v1/travel-expenses/done` 查询本人已办；`POST /api/v1/travel-expenses/tasks/{taskId}/complete` 办理，`action` 取 `APPROVE` 或 `REJECT`，驳回意见必填，同意与驳回均为最多 500 个 Unicode 码点；`POST /api/v1/travel-expenses/{id}/withdraw` 撤回（需 `leave.withdraw`）。
- **2026-11-24 权限与扩展动作复核（提交 `c663781`）**：`GET /todo` 与 `POST /tasks/{taskId}/complete` 上的 `@PreAuthorize("hasAuthority('leave.decide')")` 已移除，改由服务层判定——`/todo` 走 `requireTodoAccess`，办理走公共上下文（普通业务任务仍等效需要 `leave.decide`，本人被分配的前/后加签任务也放行），见 `TravelExpenseController.java:69,87-93`、`ApprovalOperations.java:128-134,159`。同批新增独立扩展端点 `/api/v1/approval-operations/travel-expense/tasks/{taskId}` 的 `GET /candidates`、`POST /transfer`、`POST /add-sign`、`POST /return-previous`（出差为 `business-trip`）；后加签**不等于同意**（`ApprovalOperations.java:53-57,80-84`），旧 taskId 再次提交返回 409 `TASK_ALREADY_PROCESSED`（`:209-213`）。详情 `allowedActions` 相应增加四个动作，`history` 新增可空 `targetEmployeeId`／`targetEmployeeName`／`taskKind`（`TravelExpenseQueryRepository.java:28-35,80`）。契约见 [审批任务扩展接口契约 V1](审批任务扩展接口契约.md) 与 [通用审批扩展与费用报销实现](approval-operations-implementation.md)。该批还要求隔离库先执行 `database/25_approval_operations.sql`（`ApprovalOperationStore.java:61-66,82-91`），缺少该表时详情与已办会报服务端错误。
- 分页与请假、出差一致：`page` 从 1 开始，`size` 默认 20、上限 100（`TravelExpenseQueryRepository.java:51,86`），按提交时间及 ID 倒序（`TravelExpenseQueryMapper.java:52`）；只有已提交（已关联流程实例）的报销单出现在列表、待办和已办中（`TravelExpenseQueryMapper.java:30`）。状态：有活跃任务即 `PENDING`，流程结束后取 `leaveOutcome`（`TravelExpenseQueryRepository.java:15,95`）。

## 错误码

出差与差旅报销接口共用的业务错误码（2026-11-22 对照 `ErrorCode.java` 复核；**2026-11-24 行号更正（提交 `c663781`）**：该提交未改动任何 `ErrorCode`，但把办理/撤回收敛到 `ApprovalOperations`，下表原引用 `TravelExpenseActionService.java`、`BusinessTripController.java` 的行号已大幅漂移，现按当前代码重写）：

| HTTP | code | 触发条件 |
| --- | --- | --- |
| 400 | `INVALID_ARGUMENT` | 请求字段（`BusinessTripService.java:84`）、`action` 非 `APPROVE`/`REJECT`、意见超过 500 码点或驳回意见全空白（`ApprovalOperations.java:40` 经 `StaffApplicationRequest.comment`）、扩展动作的 `comment` 非法或 `position` 非法（`ApprovalOperations.java:71,164`） |
| 403 | `FORBIDDEN` | 缺 `leave.submit`/`leave.withdraw`（`BusinessTripController.java:30,73`、`TravelExpenseController.java:45,51,97`），或任务不属于当前办理人、办理人不是在职启用员工、加签任务被无资格者访问（`ApprovalOperations.java:149,152,157,159`，撤回非申请人 `:100`） |
| 404 | `NOT_FOUND` | 草稿不属于当前员工（`TravelExpenseSubmissionService.java:81`）或单据不存在（`ApprovalOperations.java:99`；查询侧 404 由 `TravelExpenseQueryRepository.java:66,73` 抛出） |
| 409 | `IDEMPOTENCY_KEY_REUSED` | 同一 `requestId` 对应不同内容（`TravelExpenseSubmissionService.java:63,90,99`） |
| 409 | `APPLICATION_STATE_CHANGED` | 草稿已提交后再换请求标识提交（`TravelExpenseSubmissionService.java:91`），撤回时流程已结束、办理时流程内任务数不为 1、本轮转办/加签额度已用尽或无上级可回退（`ApprovalOperations.java:101,160,165`，统一构造在 `:219`） |
| 409 | `TASK_ALREADY_PROCESSED` | 任务已被本人办理、已随撤回结束，或转办/加签/回退消费后旧 taskId 被再次提交（`ApprovalOperations.java:209-213`） |
| 422 | `APPROVER_UNAVAILABLE` | 找不到可用审批人：组织断链/成环、部门或负责人缺失、已指定负责人离职/账号停用/缺 `leave.decide`、财务复核候选不可用，以及转办目标不具备 `leave.decide`、目标为申请人本人/操作人本人/下一业务审批人/已排期加签人（`OrganizationApproverDirectory.java:44,53,67,73,76,84,86,90,99` 经 `:105`；`ApprovalOperations.java:185,189,192,220`） |
| 422 | `APPLICANT_APPROVAL_UNSUPPORTED` | 申请人是部门树根（总部）负责人，不能自审（`OrganizationApproverDirectory.java:33-35`） |
| 500 | `INTERNAL_ERROR` | 服务端错误 |

两项 422 的默认文案相同（「无法确定审批人，请联系管理员」，`ErrorCode.java:13-14`），客户端须按 `code` 而非 `message` 分支；前端自提交 `834f671` 起为两码分别给出「无法确定有效审批人」与「该情形暂不支持」提示，真实环境触发记录见该提交说明（其中 `E001` 提交报销返回 `APPLICANT_APPROVAL_UNSUPPORTED`）。

2026-11-24 行号更正：提交 `ff95bd8` 在 `ErrorCode.java` 末尾新增人事申请用的 `OVERTIME_TIME_OVERLAP`、`STAFF_APPLICATION_EXISTS`（现为 `:11-12`），两项 422 由 `:11-12` 移到 `:13-14`，上文引用已按当前代码改写。出差与差旅报销的路径、权限与错误语义未变，其余结论不变。

**2026-11-24 公共操作复核（提交 `c663781`）**：该提交**没有**新增或改动任何 `ErrorCode`（仍为 `:4-14`），但把办理与撤回统一收敛到 `modules/approval` 的 `ApprovalOperations`／`ApprovalOperationStore`，出差与差旅报销的 ActionService 只剩委托（`BusinessTripActionService.java:9-21`、`TravelExpenseActionService.java:9-21`）。因此本文件 2026-11-22 复核里对这两个 ActionService 的行号引用（如 `:28-30,75`、`:57`、`:60`、`:68-69`、`:73`）与对控制器 `@PreAuthorize` 行号的引用（`BusinessTripController.java:29,42,62,71`、`TravelExpenseController.java:44,50,66,86,95`）自本提交起均失效，上表已按当前代码重写。错误码取值集合与 422／409 归属未变。

## 验证边界

隔离库集成测试需要环境变量 `OA_LEAVE_IT=1`、`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`，分别显式运行 `TravelDatabaseIT` 和 `TravelExpenseDatabaseIT`；默认 `mvn verify` 不会执行名称为 `*IT` 的测试。测试包含并发提交并保留标有 fixture 的申请，不得把测试库数据当作正式数据。不要记录凭据或令牌。
