# 通用审批扩展与费用报销后端

2026-11-24。实现契约优先于旧扩展草案中的“通过 complete 发起扩展动作”。旧草案正在其他会话修改，本批不覆盖。

## 独立可选操作

前缀 `T=/api/v1/approval-operations/{businessType}/tasks/{taskId}`。
businessType 为 leave、business-trip、travel-expense、expense、overtime、regularization、resignation。
所有请求使用现有 Bearer 认证和 ApiResponse。操作人来自认证上下文，taskId 使用服务器最新返回的不透明字符串。

| 方法 / 路径 | 请求 |
|---|---|
| GET T/candidates | action=TRANSFER / ADD_SIGN_BEFORE / ADD_SIGN_AFTER；keyword 可选；page 从1开始，size默认20、最大100 |
| POST T/transfer | `{ "targetEmployeeId":"员工内部ID", "comment":"原因" }` |
| POST T/add-sign | `{ "targetEmployeeId":"员工内部ID", "position":"BEFORE或AFTER", "comment":"原因" }` |
| POST T/return-previous | `{ "comment":"原因" }` |

三个 POST 成功均为200、data=null，客户端重新读取列表与详情。候选 data 为 page/size/total/records；每项 employeeId、employeeNo、employeeName、departmentName。
意见必填，最多500 Unicode码点。目标仅一名。候选排除申请人、当前操作人、下一业务审批人、停用或离职员工；转办还要求目标具有 leave.decide。

- 同意/驳回仍走各业务原 complete，只接受 APPROVE/REJECT；驳回意见必填。
- 前加签：加签人先处理，同意后回到原办理人；原办理人仍需单独作出决定。
- **后加签不等于同意**：独立登记加签人后，仍由原办理人单独同意，才交给加签人；加签同意后进入下一业务节点或完成整单。原办理人驳回则整单结束。
- 转办：原办理人失去当前任务权限，接收人处理；不得把转办记为同意。
- 回退：仅二级业务节点可退回上一级实际作出同意的业务办理人，跳过加签人；重审后再次进入后续节点。目标资格失效时保留当前待办。
- 每节点每轮转办一次，前后加签合计一次；转办和前加签返回不重置额度，回退开启新一轮。
- 加签任务仅允许实际加签人同意或驳回。普通员工可处理指定加签，不获得其他审批权限。
- 所有操作替换为新 taskId，防止旧页面迟到请求消费新一轮。超时先重读，不盲目重发。
- 加签驳回结束整单；申请人可在加签期间通过原 withdraw 撤回。

各业务详情 allowedActions 增加 TRANSFER、ADD_SIGN_BEFORE、ADD_SIGN_AFTER、RETURN_PREVIOUS。历史新增可空 targetEmployeeId、targetEmployeeName、taskKind；taskKind 为 BUSINESS、ADD_SIGN_BEFORE、ADD_SIGN_AFTER。已办包含转办、加签安排、回退操作，保留独立动作语义。

错误：400 INVALID_ARGUMENT（data.fieldErrors），401 UNAUTHENTICATED，403 FORBIDDEN，409 TASK_ALREADY_PROCESSED / APPLICATION_STATE_CHANGED，**422 APPROVER_UNAVAILABLE**（保留现有状态码，不采用旧草案的409），500 INTERNAL_ERROR。新动作不得放进 complete。

## 费用报销

前缀 `/api/v1/expense-applications`。
POST 提交、POST /preview、GET 本人列表、GET /todo、GET /done、GET /{id}、POST /tasks/{taskId}/complete、POST /{id}/withdraw。

提交与预览字段：budgetDepartmentId（必填有效部门ID）、requestedAmount（人民币元，大于0、最多两位小数、最大9999999999999999.99）、expenseType（必填自由文本，最多64码点）、requestId（规范小写UUID）。不提供关联记录，不新增费用明细、支付或预算扣减机制；本批普通费用报销不提供附件接口。

审批路径为申请人直属负责人 → 财务复核，使用公共解析器 EXPENSE；预算部门不改变审批路径。幂等范围“申请人+requestId”，同键同规范化内容返回原回执，同键换内容409 IDEMPOTENCY_KEY_REUSED。

提交成功 data={applicationId,submittedAt}；预览 data={estimatedNodes:[{nodeKey,nodeName,assigneeName}]}。
列表分页沿用 page/size/total/records，默认20、最大100，提交时间和ID倒序。
摘要字段 applicationId、businessType=expense、applicantId、applicantName、departmentName、budgetDepartmentId、budgetDepartmentName、expenseType、requestedAmount、status、submittedAt、currentNode、taskId。
**金额响应使用十进制字符串**，避免浏览器大金额精度丢失；ID为字符串，时间带+08:00。状态为 PENDING/APPROVED/REJECTED/WITHDRAWN。
详情 data={application,history,currentTaskId,allowedActions}；已办 records 项为 {application,taskId,action,handledAt,comment}。
申请人、当前办理人、历史参与办理人、SYSTEM_ADMIN可查看；不存在404，不可见403。提交需leave.submit，撤回需leave.withdraw，普通业务任务办理需leave.decide；加签按实际任务授予最小范围访问。

## 实现与迁移

新增 ApprovalBusiness（受控业务表适配）、ApprovalOperations（公共引擎操作）、ApprovalOperationStore（业务锁、人员资格与审计）、ApprovalOperationsController；已有七类业务的办理、详情与已办接入公共能力。新费用报销位于 modules/expense。
Flowable 仍负责实际任务和流程推进；使用公共 changeActivityState API生成新的任务，任务局部变量保存操作额度及加签上下文。没有新增 OA 审批执行状态机，不直接更新引擎表。

隔离库已执行22（费用报销申请）、25（通用操作审计）、26（费用报销事件），不重跑初始化、不删数据。部署其他环境前先核对基础表、迁移24及这三表状态；DDL隐式提交，不可盲目重跑。新费用流程 oaExpenseV1，其余实例不迁移。

本批不修改前端、不替换8080运行服务。前端接入时使用最新详情taskId和allowedActions分别展示按钮；完成后必须重新拉取。独立审查与真实浏览器验收另行执行。

## 前端接入与人工验收顺序

1. 先部署上述迁移与本批后端，确认 OpenAPI 出现独立操作端点；仅本地构建不会更新正在运行的8080进程。
2. 提交一笔费用报销，核对本人列表、直属负责人待办及详情的金额、预算部门和审批路径。响应丢失时保留原requestId重试，不产生第二笔。
3. 当前办理人选择转办候选并填写原因，成功后重新读取详情。原taskId再次调用返回409，新办理人可处理；其他员工不得查看或操作。
4. 前加签给一名普通员工，该员工只可同意/驳回；同意后原办理人获得新taskId，还需单独审批。不可沿用加签前的taskId。
5. 后加签安排成功后，原办理人仍有同意/驳回按钮；同意后才出现加签待办。任何阶段驳回均结束整单。
6. 到第二业务节点后回退，核对待办回到上一节点的实际办理人，而非加签人；重审通过后再次进入第二节点。
7. 两个页面同时对同一taskId发起操作，最多一个成功；409时刷新。申请人撤回后原待办不可再办理，历史仍可查询。
8. 核对已办和历史能区分 TRANSFER（转办）、ADD_SIGN_BEFORE（前加签）、ADD_SIGN_AFTER（后加签）、RETURN_PREVIOUS（回退），不得显示成“已同意”。

普通费用报销与差旅报销是不同端点和数据表。前端本批尚未接入这些新增端点；以上为待执行的人工验收步骤，不是浏览器已通过记录。
