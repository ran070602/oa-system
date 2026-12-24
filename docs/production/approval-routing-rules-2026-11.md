# 七类业务审批规则（2026-11-22）

本文件记录负责人本次确认的审批路径，优先于旧文档中的「请假 72 小时分级」「差旅报销单级」规则。旧文档正在由其他会话修改，本批不覆盖其未提交内容。

## 审批路径

下表只列审批人，不含申请人；箭头表示先后顺序。编号是演示组织中的员工编号。

| 申请人 | 出差 | 差旅报销 / 费用报销 | 请假 / 加班 | 转正 / 离职 |
|---|---|---|---|---|
| E001 | 禁止提交 | 禁止提交 | 禁止提交 | 禁止提交 |
| E002 | E001 | E001 → E012 | E001 | E001 → E009 |
| E003 | E002 → E001 | E002 → E012 | E002 | E002 → E009 |
| E004 | E001 | E001 → E012 | E001 | E001 → E009 |
| E005 | E001 | E001 → E012 | E001 | E001 → E009 |
| E006 | E002 → E001 | E002 → E012 | E002 | E002 → E009 |
| E007 | E002 → E001 | E002 → E012 | E002 | E002 → E009 |
| E008 | E002 → E001 | E002 → E012 | E002 | E002 → E009 |
| E009 | E001 | E001 → E012 | E001 | E001 |
| E010 | E009 → E001 | E009 → E012 | E009 | E009 → E001 |
| E011 | E009 → E001 | E009 → E012 | E009 | E009 → E001 |
| E012 | E001 | E001 → E013 | E001 | E001 → E009 |
| E013 | E012 → E001 | E012 → E014 | E012 | E012 → E009 |
| E014 | E012 → E001 | E012 → E013 | E012 | E012 → E009 |
| E015 | E001 | E001 → E012 | E001 | E001 → E009 |

## 解析与异常处理

- 统一入口为 `ApproverDirectory.resolveApprovers(applicantId, ApprovalType)`，支持 BUSINESS_TRIP、TRAVEL_EXPENSE、EXPENSE、LEAVE、OVERTIME、REGULARIZATION、RESIGNATION。
- 首级从申请人的部门开始：负责人为空或负责人就是申请人时继续查上级。筹备部 E004/E015 因此到总部；不改变筹备部的组织负责人数据。
- 已指定负责人但该员工离职、登录账号停用、缺少 `leave.decide` 权限时安全拒绝，不静默交给别人。组织断链、循环、缺少必要财务/人事负责人同样拒绝。
- 总部负责人依据部门树根负责人识别；不能自审，返回 `APPLICANT_APPROVAL_UNSUPPORTED`。其他无法解析的情况返回 `APPROVER_UNAVAILABLE`。
- 出差追加总部负责人，按员工身份去重。请假与加班固定一级，时长不参与审批分级；原有时间、重叠、意见等表单和办理校验不变。
- 财务负责人依据 FIN 部门读取。财务负责人是申请人或已在第一级时，从配置的财务复核员工顺序中排除申请人和一级办理人，选取第一名。默认 E013、E014；候选必须属于 FIN 且有效。不因候选失效自动切换未确认人员。
- 转正/离职通常追加 HR 部门负责人；HR 负责人本人申请只经总部，HR 负责人已在一级则由总部复核。

## 生效及现有业务边界

- 新规则作用于新发起的申请。提交时确定审批人并写入 Flowable 实例变量，后续不根据最新组织关系重算。
- 旧实例、历史、已提交单据和幂等重试均保留原流程。旧请假二级流程仍能继续办理/撤回，旧报销单级流程仍能结束；本批不迁移运行中的实例。
- 代码中现有完整业务入口是请假、出差、差旅报销，这三类已经接入本规则。
- 费用报销目前只有其他会话未提交的表单草稿；加班、转正、离职没有现成业务接口。四类审批路径已在公共解析器实现并测试，但没有擅自创建业务表单、申请接口或变更在职状态。后续业务服务必须调用上述对应类型，不得复用请假的一级路径。
  > 2026-11-28 状态标注（提交 `ff95bd8`、`4989b36`、`c663781`，不改上文）：上两条已全部被代码取代——加班、转正、离职于 `ff95bd8`／`4989b36` 落地，费用报销（`EXPENSE`）于 `c663781` 落地。**七类业务现均已有业务入口**，详见文末「2026-11-28 复核」。
- 本批不修改 BPMN 图、现有数据库结构、前端、真实人员账号或生产配置。

## 财务复核权限

演示库 E013/E014 原先仅是普通员工，需具有 `leave.decide` 才能办理本人任务。`database/23_approval_finance_reviewers.sql` 只针对 oa_auth_test，为这两位 FIN 部门在职员工补充已有 APPROVER 角色，可重复执行；不改密码、不删除旧角色。

先确保 01/02/04 演示组织与角色已存在，再执行 23；已有业务库按现有迁移顺序准备 05—15 的认证/审批表，23 不依赖尚未完成的 22 费用报销脚本。**不要为执行本脚本重跑初始化或重建现有库。** 正式部署必须由管理员审核实际复核人后配置 RBAC，不执行演示脚本。
  > 2026-11-28 状态标注（提交 `c663781`，不改上文）：「尚未完成的 22 费用报销脚本」已不存在——`database/22_expense_application.sql` 已提交（费用报销申请主表），同批新增 `database/26_expense_application_event.sql` 与 `database/25_approval_operations.sql`。23 的执行前提与内容未变，仍未列入任何默认初始化路径。

可覆盖配置 `oa.approval.routing.finance-alternate-employee-nos`（对应环境变量 `OA_APPROVAL_ROUTING_FINANCE_ALTERNATE_EMPLOYEE_NOS`），值为有序工号列表。配置只用于后续新流程，变更前核对所属部门和权限。

## 2026-11-24 复核（提交 `ff95bd8`、`4989b36`）

上节「生效及现有业务边界」中「代码中现有完整业务入口是请假、出差、差旅报销」「加班、转正、离职没有现成业务接口」的判断已被提交 `ff95bd8`（后端）与 `4989b36`（前端）取代，原文按原样保留，以下为按当前已提交代码的更正：

- 加班、转正、离职三类已有完整业务入口：模块 `backend/src/main/java/com/yuma/oa/modules/personnel/`，控制器 `StaffApplicationController`（前缀 `/api/v1/staff-applications/{type}`，`type` 为 `overtime`／`regularization`／`resignation`），流程定义 `backend/src/main/resources/approval-processes/staff-application-v1.bpmn20.xml`（key `oaStaffApplicationV1`），迁移 `database/24_staff_applications.sql`（新增 `oa_staff_application`、`oa_staff_application_event` 两表）。契约与验证记录见 [加班、转正、离职申请接口 V1](../api/staff-applications-v1.md)、[加班、转正、离职后端验证记录](../testing/staff-applications-v1.md)；前端申请页路由 `/apply/overtime`、`/apply/regularization`、`/apply/resignation`（`frontend/src/router/index.ts:36-38`）。
- 三类仍按本文上表执行既定路径：加班（`OVERTIME`）固定一级；转正、离职（`REGULARIZATION`／`RESIGNATION`）为直属审批人 → HR 部门负责人，HR 负责人本人申请只经总部、已在一级时由总部复核（`backend/src/main/java/com/yuma/oa/modules/organization/infrastructure/OrganizationApproverDirectory.java:51-60`）；业务类型到解析类型的映射见 `backend/src/main/java/com/yuma/oa/modules/personnel/domain/StaffApplicationType.java:8-10`，提交时解析并写入流程实例变量见 `backend/src/main/java/com/yuma/oa/modules/personnel/application/StaffApplicationService.java:64-75`。
- **费用报销（`EXPENSE`）仍未实现**：其业务代码与迁移脚本均未提交（截至本日 `git ls-files` 不含 `backend/src/main/java/com/yuma/oa/modules/expense/`、`approval-processes/expense-v1.bpmn20.xml` 及费用报销相关迁移），本文件不将其计入已落地业务入口，上表「费用报销」列仍只有解析器实现。
  > 2026-11-28 更正（提交 `c663781`，不改上文）：本条已被代码取代。**费用报销（`EXPENSE`）已实现**：`backend/src/main/java/com/yuma/oa/modules/expense/` 已提交（`ExpenseController.java`／`ExpenseService.java`／`ExpenseRequest.java`），端点 `/api/v1/expense-applications`，流程定义 `backend/src/main/resources/approval-processes/expense-v1.bpmn20.xml`（`:3`，key `oaExpenseV1`），迁移 `database/22_expense_application.sql`、`database/26_expense_application_event.sql`。**上表「差旅报销 / 费用报销」列对 `EXPENSE` 已从「只有解析器实现」变为与差旅报销同规则的已落地业务**，逐人路径不变。

## 2026-11-28 复核（提交 `c663781`，按已提交 HEAD `86b2b80`）

- **七类业务全部已有业务入口**，本节上表与「解析与异常处理」的路径规则经代码核对**仍然成立、无需修订**：请假/加班固定一级，出差为直属审批人 → 总部负责人，差旅报销与费用报销为直属审批人 → 财务复核，转正/离职为直属审批人 → HR 部门负责人。费用报销的落地位置见上条更正；其提交时把整条路径写入实例变量（`backend/src/main/java/com/yuma/oa/modules/expense/application/ExpenseService.java:64-66`，启动 `oaExpenseV1` 见 `:66`），路径解析调用同一公共入口（同文件 `:56`），**预算部门不改变审批路径**（`backend/src/main/java/com/yuma/oa/modules/expense/domain/ExpenseRequest.java:11-29` 只校验字段格式与 `requestId` 幂等）。
- **`EXPENSE` 的目标资格与去重口径同差旅报销**：`backend/src/main/java/com/yuma/oa/modules/organization/infrastructure/OrganizationApproverDirectory.java:50`（`case TRAVEL_EXPENSE, EXPENSE -> result.add(financeReviewer(applicantId, first))`），财务复核选取规则见同文件 `:65-77` 与 `ApprovalRoutingProperties.java:13`（默认 E013、E014）。上文「财务复核权限」一节（脚本 23）对费用报销同等适用。
- **扩展动作不改变审批路径**：转办、前加签、后加签、回退已实现（提交 `c663781`），入口 `/api/v1/approval-operations/{businessType}/tasks/{taskId}`，`businessType` 覆盖本文全部七类（`backend/src/main/java/com/yuma/oa/modules/approval/application/ApprovalBusiness.java:8-14`）。回退只退回**上一业务节点实际作出同意的业务办理人**（跳过加签人），首个业务节点无上一节点（`backend/src/main/java/com/yuma/oa/modules/approval/application/ApprovalOperations.java:175-179`、`:86-96`）；因此回退后重审的仍是本文上表中的既定审批人，规则见 [通用审批扩展与费用报销实现](../api/approval-operations-implementation.md)。
- 上文第 55-58 条引用的行号经 HEAD 复核仍然有效（`OrganizationApproverDirectory.java:51-60`、`StaffApplicationType.java:8-10`、`StaffApplicationService.java:64-75`、`frontend/src/router/index.ts:36-38`）。本文件未重新执行测试。
