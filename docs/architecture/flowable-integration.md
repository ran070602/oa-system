# Flowable 审批集成设计 · 实施前评审

> **实施状态（按已提交代码核对，2026-11-28 复核）**：本文是接入 Flowable 前的评审稿，**保留历史属性**，正文里的「未来」「拟」「建议」都是当时的方案，不描述现状；实际落地的是其中的简化子集，阅读时以代码为准。本文写于 `collaboration`、`im`、`notification`、`search` 四个模块落地之前，正文对模块数量的表述（第 17 行「共 8 个」）按当时口径保留，现状见 [OA 架构 v1](architecture-v1.md)。本文的「现状」一律指已提交代码（HEAD = `86b2b80`），工作区未提交的在建改动不计入。
>
> - Flowable 已引入：`backend/pom.xml` 依赖 `org.flowable:flowable-spring-boot-starter-process:7.2.0`（`pom.xml:31-33`）。
> - 已部署流程定义五个（2026-11-28 更新）：`oaLeaveV1`、`oaBusinessTripV1`、`oaTravelExpenseV1`、`oaStaffApplicationV1`、`oaExpenseV1`（`backend/src/main/resources/approval-processes/leave-v1.bpmn20.xml:3`、`business-trip-v1.bpmn20.xml:3`、`travel-expense-v1.bpmn20.xml:3`、`staff-application-v1.bpmn20.xml:3`、`expense-v1.bpmn20.xml:3`；`ff95bd8` 新增 `oaStaffApplicationV1`，`c663781` 新增 `oaExpenseV1`），由 `flowable.process-definition-location-prefix=classpath:/approval-processes/` 在启动时自动部署（`application.yml:32`）。`19`–`21` 号脚本新增表未改变模块清单；`ff95bd8` 新增的 `personnel` 与 `c663781` 新增的 `expense` 使已跟踪模块增至 13 个，见第 17 行现状补注。
> - 落地形态是**线性审批**：一级由申请部门负责人办理；请假与出差时长 ≥72 小时时追加总部负责人为二级，差旅报销只有一级（`OrganizationApproverDirectory.resolveLeaveApprovers`、`TravelExpenseSubmissionService` 显式写入 `secondApprover=null`）。本文详述的前加签、后加签、转办、回退**当时均未实现**。**2026-11-28 更正**：这四项已由 `c663781` 在 `approval` 模块实现为通用审批扩展动作（`ApprovalOperations.transfer`、`addSign`、`returnPrevious`），HTTP 入口为 `/api/v1/approval-operations/{businessType}/tasks/{taskId}` 下的 `/transfer`、`/add-sign`、`/return-previous`（`ApprovalOperationsController:14`、`:27`、`:31`、`:35`），每次动作都写 `oa_approval_operation_event`（`25` 脚本），契约见 [通用审批扩展与费用报销实现](../api/approval-operations-implementation.md)。
> - **审批路径变更（2026-11-22，提交 `0460c80`）**：上一条描述的「请假与出差按 ≥72 小时追加二级、差旅报销单级」已被七类业务路由策略取代——请假与加班固定一级，出差为直属负责人 → 总部负责人，差旅报销与费用报销为直属负责人 → 财务复核，转正与离职为直属负责人 → HR 负责人；统一入口是 `ApproverDirectory.resolveApprovers(applicantId, ApprovalType)`（`ApproverDirectory.java:6`、`:9`），财务复核顺序由 `ApprovalRoutingProperties` 配置（默认 E013、E014）。请假保留时长入参但不再分级（`LeaveSubmissionService:70`），出差与报销提交已改用新入口（`BusinessTripService:53`、`TravelExpenseSubmissionService:106`，引擎启动分别在 `:63`、`:111`）。本文其余内容仍是接入前的评审稿，历史属性不变；验收记录见 [七类审批规则验证记录](../testing/approval-routing-2026-11.md)。**2026-11-24 补**：`ff95bd8` 的加班/转正/离职同样走该统一入口——`StaffApplicationService:64` 解析、`:75` 以 `oaStaffApplicationV1` 启动。
> - 独立沙箱已建成：`flowable-test` profile + `oa_flowable_test` 库 + `/api/dev/flowable/**` 调试接口，仅技术验证用途（`FlowableDebugController`、`SandboxConfiguration`）。
> - 业务模块在事务内直接调用引擎 `startProcessInstanceByKey`（`LeaveSubmissionService:79`、`BusinessTripService:63`、`TravelExpenseSubmissionService:111`、`StaffApplicationService:75`、`ExpenseService:66`），没有经过 approval 应用接口启动流程；本文设想的独立关联记录、绑定表、命令回执与事件表都没有建立，改为在业务表上直接保存 `process_instance_id`（`07`、`09`、`13`、`22` 脚本，`24` 由应用层回填），操作记录用各自模块的 `oa_*_event` 表（`08`、`10`、`14`、`24`、`26` 脚本；`24` 的 `oa_staff_application_event`、`26` 的 `oa_expense_application_event` 与 `20` 的 `oa_work_task_event` 一样**没有只追加触发器**）。`c663781`（`25` 脚本）另建了跨业务共用的操作审计表 `oa_approval_operation_event`，由 `approval.infrastructure.ApprovalOperationStore` 对七类业务统一写入，但仍不建关联/绑定/回执表。`19`–`21` 号脚本新增的 7 张表与审批无关，也没有建关联、绑定、回执或事件表；`24` 的 2 张表由 `personnel` 自持（申请 + 操作记录），`22`、`26` 的 2 张表由 `expense` 自持（申请 + 业务审计），同样不写 approval 的关联/绑定/回执表。
> - 引擎表自动升级在默认配置已关闭（`application.yml:28` 的 `database-schema-update: "false"`），但 BPMN **自动部署未关闭**，与下文「关闭自动部署」的设想不同。

依据仓库建表脚本、架构 V1、审批 V2 旧稿及《OA系统接手指南》中的 Flowable 方案。已确认前后加签的顺序、转办后的办理权、回到上一审批节点重新审批。以下技术选型及首期范围供验证。

## 工程与兼容性

backend/pom.xml 构建单个 oa-backend JAR。system、organization、approval、leave、travel、attendance、notification、integration 是同一工程的包（共 8 个；评审稿当时漏列了 travel）。**现状补注（2026-11-28）**：当时未列出的 `collaboration`、`im`、`search` 三个包其后加入，`ff95bd8` 又新增 `personnel`、`c663781` 再新增 `expense`，`modules` 下现有 13 个模块目录、13 个都有已跟踪进库的源文件（`git ls-files` 逐目录核对，`expense` 已于 `c663781` 入库），本节数字按评审稿口径保留。当时写的是「未来仅在此 POM 引入」`org.flowable:flowable-spring-boot-starter-process:7.2.0`，该依赖现已引入。原文设想「Flowable Java API 封装在 approval.infrastructure，其他模块经 approval 的应用接口调用」；**现状**是引擎 API 由 leave/travel/personnel/expense 的 application 服务直接调用**启动流程**，而 `approval` 已不只是沙箱：`c663781` 之后它另有 `application`（`ApprovalBusiness`、`ApprovalOperations`）与 `interfaces`（`ApprovalOperationsController`），办理、撤回、加签、转办、回退统一走 approval。

7.2.0 的官方发布基线是 Spring Boot 3.5.4，Flowable 7 要求 Java 17 或以上。仓库固定 Boot 3.5.16、Java release 21，属于同一 Boot 次版本，Java 21 满足引擎要求。8.0 已转向 Boot 4 并移除 Boot 3 支持。上述依据支持选择 7.2.0 做验证，尚无本工程精确组合的运行验收。保留 Boot 父 POM 的依赖管理，在 JDK 21 检查有效依赖树中 Spring、MyBatis/MyBatis-Plus、Jackson 的解析版本，并实测两套持久层共用事务。[7.2.0 发布说明](https://github.com/flowable/flowable-engine/releases/tag/flowable-7.2.0) · [Java 基线](https://github.com/flowable/flowable-engine/tree/flowable-7.2.0) · [8.0 发布说明](https://github.com/flowable/flowable-engine/releases/tag/flowable-8.0.0)

## 定义、绑定与记录归属

OA 提供页面、表单、待办入口、身份、选人、动作许可和业务审计。Flowable 管理 BPMN、执行位置、任务分配与生命周期及技术历史。业务模块拥有申请原文。仅向引擎传递关联标识和路由所需的白名单变量。

- 发布者审核串行 BPMN、节点到业务节点的映射、选人策略版本和表单版本。禁止任意脚本和未审核的监听器。通过 RepositoryService 部署，记录制品摘要、deploymentId、processDefinitionId、key 和引擎版本号。按发布标识及摘要去重。部署成功并校验后才原子切换业务类型的活动绑定。部署后绑定失败则旧绑定继续有效，重试复用已部署版本。
- 提交时锁定或一致读取绑定，保存不可变版本快照，按具体 processDefinitionId 启动。切回旧绑定只影响新申请。在途流程继续引用原部署，保留相关定义、表单及策略。
- 当时库里有 13 张表（`01_schema.sql`），其中 oa_leave_application 持有表单，oa_approval_instance 的 (business_type,business_id) 唯一。拟用独立关联记录将 OA 实例 ID 和引擎 processInstanceId 双向唯一绑定，并保存定义 ID。启动时用 OA 实例 ID 的规范字符串作 businessKey；唯一性由 OA 保证。保留现有通知对实例的外键。实例 status 是 OA 业务结果摘要，在同事务内随引擎结果更新。**现状**：独立关联记录没有建立，业务表直接持有 `process_instance_id` 唯一键（`07`、`09`、`13`、`22` 脚本；`22`、`24` 的该列由应用层回填，`ExpenseService:67`、`StaffApplicationMapper.link`）；businessKey 用的是业务前缀加主键（`"leave:"+id`、`"trip:"+id`、差旅报销 `"expense:"+draftId` 与普通费用报销 `"expense:"+id` 共用同一前缀但流程定义不同（`TravelExpenseSubmissionService:111`、`ExpenseService:66`），`personnel` 用业务类型名即 `"overtime:"+id` 等，`StaffApplicationService:75`），不是 OA 实例 ID；当前库另有 `05`–`14` 新增的表、`19`–`21` 新增的 7 张表（IM 三张、任务协同三张、个人日程一张，均与审批无关）、`24` 新增的 2 张表（`oa_staff_application`、`oa_staff_application_event`），以及 `c663781` 新增的 3 张表（`oa_expense_application`、`oa_approval_operation_event`、`oa_expense_application_event`，分别是普通费用报销申请、通用审批操作审计与费用报销业务审计）。
- 新实例的待办通过 TaskService 按认证员工的稳定 ID 查询活动任务，再经关联批量取有权查看的业务摘要。分页使用稳定排序；详情及按钮重新检查活动任务与业务权限。旧 oa_approval_task.instance_id 唯一，仅用于旧流程。新流程不向其写任务，不采纳旧稿解除唯一键和维护节点表的方案。
- 技术排障通过 HistoryService 查询活动、任务与实例历史，验证历史级别能保留这些记录。OA 时间线按实例事件序号展示业务事实。旧 history 的动作枚举仅四种，且触发器禁止更新和删除。拟新增独立只追加事件记录，关联业务实例、定义、引擎实例、业务节点及轮次、任务 ID、实际员工、来源应用、申请人、前后办理人、原因、时间及命令 ID；一次命令可产生多条有序事件。旧历史原样读取。引擎历史清理不能破坏 OA 审计。
- 新增关联、绑定、命令回执和事件均为逻辑设计，物理结构另审。切换前盘点旧实例并明确归属，建议旧实例走原路径至结案，新实例显式标记引擎来源；缺关联的异常新实例禁止按旧流程接管。引擎表由其 API 独占，部署前单独审核建表权限和脚本，关闭 Flowable 自动建表升级及自动部署，不能仅依赖 Spring SQL 初始化开关。**现状**：`sql.init.mode=never` 与 `database-schema-update: "false"` 已落实，但 `process-definition-location-prefix` 仍会在启动时自动部署 classpath 下的 BPMN（`application.yml:32`、`application-flowable-test.yml:14`），自动部署并未关闭。

## 一个业务节点内的动作

建议以预建 BPMN 模板表达每个串行业务节点。主审批 userTask 按动作进入排他网关，可进入前签 userTask 后循环回主审批，或完成主审批后进入后签 userTask 再离开节点。每次进入主审批都创建真实的新任务。前签请求结束最初引擎任务的技术等待，但 OA 只记“请求前签”，不得记为同意。正常路径始终只有一个可办理任务。

| 命令 | 办理人、推进和记录 |
|---|---|
| 前加签 | 当前办理人 A 选择 B。保存本轮恢复人 A，B 得到前签待办，A 暂无办理权。B 同意后在同一业务节点给 A 创建新主任务；A 同意才可离开。 |
| 后加签 | 建议“同意并后加签”作为原子命令。A 的同意立即审计，B 接手本节点后签任务；B 同意才进入下一节点或通过结案。末节点同样等待 B。 |
| 转办 | 在允许转办的阶段，对原 taskId 调用 TaskService.setAssignee。保留任务 ID、节点、轮次及阶段，记录 A→B、原因和通知。提交后只有 B 能办理，A 刷新前的页面也必须被拒绝。B 完成后按本阶段正常出边推进，无返还给转出人的步骤。 |
| 回退 | 只允许传当前任务及预期修订号，由服务端计算目标。从当前有效串行路径找紧邻的上一已完成业务审批节点，忽略前后签子步骤、转办、网关及已作废的路径。首节点无目标，隐藏按钮，直接调用返回冲突。 |

回退示例：A→B→C，C 回退后创建 B 的新轮次；此时 B 再回退应到 A。按轮次保存有效前驱引用；回退到 B 时新 B 的前驱继承旧 B 的前驱，旧 B 和被中止的 C 仍可追溯。B 重新同意后重新进入 C，不能复用原 C 的办理结果。

在同一事务对唯一活动 execution 使用 RuntimeService.createChangeActivityStateBuilder，按该执行 ID 移到目标业务节点的主审批入口并 changeState。发布校验要求该入口每次激活均执行选人；不依赖被跳过的连线监听器。当前任务终止，上一节点已完成任务保留，新任务使用新 ID。OA 记录来源轮次、目标旧轮次、新轮次和任务关系，明确区分中止与同意。保留业务键、定义及表单引用；路由决定、签署目标和恢复人按轮次隔离，新轮次清空并重算。持久化的表单不随执行位置回滚。仅接受无并行、无跨作用域、无不可逆外部副作用的路径；目标或执行不唯一即拒绝。

**2026-11-28 现状补注**：`c663781` 落地的实现基本采用本节机制——`ApprovalOperations.replace` 用 `RuntimeService.createChangeActivityStateBuilder().moveExecutionToActivityId(…).changeState()` 回到同一业务节点的 `firstApproval`/`secondApproval`，再对新任务 `setAssignee` 并写入本轮任务局部变量（`ApprovalOperations:197`–`:207`，旧任务作废、新任务使用新 ID）。与本文设计仍有差异：转办、后加签不是 `TaskService.setAssignee` 原任务，而是同样换新任务（`transfer`、`addSign`，`:63`–`:85`）；回退只允许从 `secondApproval` 退回上一名「已同意的一级审批人」并按实际办理人重审，一级节点无目标时抛 `APPLICATION_STATE_CHANGED`（`previous`、`returnPrevious`，`:86`–`:96`、`:175`–`:179`）；同一任务只允许一次转办与一次加签（任务局部变量 `oa.transferUsed`、`oa.signUsed`，`:29`、`:170`–`:171`）；本文设想的「轮次/修订号」与命令回执表没有建立，操作事实改由 `oa_approval_operation_event`（`25` 脚本）记录。

## 授权、事务及故障处理

认证身份映射为在职员工，同时检查账号、动作权限、调用方 scope、任务所属实例和实时 assignee。目标员工须满足组织范围、在职及账号启用等选人规则。申请人撤回单独检查归属与状态。客户端不能指定回退目标、冒充办理人或提交引擎变量。引擎 REST 和管理操作不向业务客户端开放。

提交、办理、撤回使用同一 Spring 事务管理器和同一数据源。按实例串行化写入，再读引擎任务、轮次和修订号；提交前以业务唯一键防双启动。事务覆盖表单变更、引擎命令、关联、审计、回执及站内通知。外部通知或考勤事件使用同事务 outbox，消费者按事件 ID 去重。监听器不得在提交前调用外部服务。

命令回执按来源应用、员工及请求键唯一，保存规范化载荷摘要（含动作、目标、实例、预期任务或业务引用）和结果。先校验身份与回执归属，同键同内容返回已提交结果，同键异内容拒绝。其余请求在锁内校验当前状态。转办与同意、回退与撤回争同一锁；过期任务或引擎乐观锁冲突回滚，提示刷新。禁止把失败命令自动套用到新任务。

选人失败、审计写入失败或引擎异常使整个命令回滚；服务崩溃后按原键查询回执再重试。定期按关联比对引擎运行/历史、OA 摘要和事件。缺关联、多活动任务或终态不一致时隔离实例写入，管理员依据历史及回执核对，受审计地重建展示数据；禁止直接修改引擎表或盲目重启实例。外部投递失败可独立重试。

## 待业务评审

首期假设为线性审批、一次加签一人、仅主审批阶段开放加签和回退。需确认是否允许连续或嵌套加签、加签中转办或回退、加签人不同意时终结还是交回，以及后加签是否与同意合并。未确认的组合暂不开放。回退重审采用上一轮实际办理人还是按固定版本策略重新选人？曾转办、人员失效、是否重做加签、申请表能否修改均会影响此选择。还需确定选人快照时点、管理员干预权限、原因必填范围及两类历史的留存期。

## 下一里程碑及验收

先在独立 MySQL 测试库用真实 JDK 21 验证两级串行 BPMN、同库事务和版本兼容性，记录解析后的依赖树与运行结果，再决定业务接入。**现状**：两级串行 BPMN 与同库事务回滚已在 `oa_flowable_test` 沙箱验证（`FlowableSandboxIT`，断言 `SELECT DATABASE()` = `oa_flowable_test`），过程记录见 [Flowable 冒烟测试](../testing/flowable-smoke-test.md) 与 [JDK 21 验证记录](../testing/jdk21-verification.md)。下表场景涉及加签、转办、回退与版本切换。**2026-11-28 更正**：加签、转办、回退已由 `c663781` 实现（`ApprovalOperations`），并有已提交的 `StaffApplicationDatabaseIT` 用例代码覆盖（用例内含前加签、后加签、转办、回退与并发断言，启用条件 `OA_STAFF_IT=1`，本次仅静态核对、未执行）；版本切换所依赖的绑定机制（本文设想的 `oa_flow_*` 表）仍未建立。下表各场景按本文的验收口径**均未执行**。

| 场景 | 必须观察到的结果 |
|---|---|
| 部署 v1、启动、切换 v2 并重试提交 | 原实例仍按 v1，后续新申请按 v2，每份申请只有一个引擎实例 |
| 普通两级审批及首末节点前后签 | 唯一待办按预期顺序出现，前签后回原办理人，末节点后签前不能结案 |
| 转办后原人用旧页面提交，另一个用户伪造任务 ID | 原人、越权人均不能推进，目标员工可完成同一任务 |
| 首节点回退、C 回 B、再回 A、重走 B/C | 首节点拒绝，其余各轮任务 ID 不同，旧决定保留且不触发新路由 |
| 双击、同键异载荷、转办与同意竞争、回退与撤回竞争 | 每次有效迁移只有一组事件、一份通知；冲突端可刷新 |
| 强制审计失败、下一节点无人、提交后响应丢失、异常关联 | 前两者业务和引擎一同回滚；丢响应可重放回执；异常实例被隔离 |
| 混合旧数据与新实例、引擎历史与 OA 时间线核对 | 旧记录可读；前签请求和回退中止均不会显示为同意 |
