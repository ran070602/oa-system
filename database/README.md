# OA 数据库

> 下文的 01–03 和“提交和处理约定”描述第一阶段独立 OA 审批表的历史设计，不是 Flowable 请假 V1 当前实现。当前审批人由 `ApproverDirectory.resolveApprovers` 按七类业务路径解析：负责人未设置或负责人本人申请时向上查找，已指定但失效的负责人不会被静默替换，无有效审批人时安全拒绝；请假与加班为一级，出差追加总部负责人，报销追加财务复核，转正与离职追加 HR 负责人（`0460c80`）。七类业务的完整路径见 [七类业务审批规则](../docs/production/approval-routing-rules-2026-11.md)。审批任务与执行状态以 Flowable 为准。请假 V1 的已确认补充见 [业务规则补充](../docs/production/leave-v1-rules-addendum.md)。
>
> **2026-11-24 补（`ff95bd8`）**：`24_staff_applications.sql` 只新增 `oa_staff_application`（加班/转正/离职申请）与 `oa_staff_application_event`（申请操作记录）两表，业务入口在同时新增的 `personnel` 模块（提交前 `StaffApplicationService:64` 调 `ApproverDirectory.resolveApprovers`，`:75` 以 `oaStaffApplicationV1` 启动引擎实例）。加班走一级、转正与离职走「直属负责人 → HR 负责人」，与上段路径一致。
>
> **2026-11-28 补（`c663781`）**：`22_expense_application.sql`、`25_approval_operations.sql`、`26_expense_application_event.sql` 三支此前未提交的脚本已入库，各自只 `CREATE TABLE` 一张表：`oa_expense_application`（普通费用报销申请及流程关联）、`oa_approval_operation_event`（通用审批操作审计，供七类业务共用）、`oa_expense_application_event`（费用报销业务审计，依赖 `22`）。三支都不含 `IF NOT EXISTS`、`USE`、`ALTER`、`DROP` 或 `CREATE TRIGGER`（`Select-String -Pattern 'IF NOT EXISTS|^USE |CREATE TRIGGER|DROP |ALTER '` 无命中），**不可重复执行**，须先核对目标库与表不存在；都自带表级 `COMMENT=` 与全部列注释（9 + 15 + 9 = 33 条列注释），都不建只追加触发器，也不改动既有业务数据。业务入口在同时提交的 `expense` 模块：`ExpenseService:56` 调 `ApproverDirectory.resolveApprovers(…, EXPENSE)`，`:66` 以 `oaExpenseV1` 启动（`backend/src/main/resources/approval-processes/expense-v1.bpmn20.xml:3`）。

## 数据库名称

| 名称 | 项目用途 |
|---|---|
| `oa_auth_test` | 当前本机完整 OA 联调库，存放组织、业务单据、认证和业务 Flowable 表。 |
| `oa_system` | 唯一正式业务库，存放业务表、组织认证数据及 Flowable 引擎表。 |
| `oa_flowable_test` | 仅供 `flowable-test` 验证引擎，单独存放测试流程。连接串由环境变量注入（`application-flowable-test.yml:3` 的 `url: ${FLOWABLE_TEST_DB_URL}`），该 profile 下 `database-schema-update: "true"` 会自动建引擎表，`FlowableSandboxIT` 另断言 `SELECT DATABASE()` 必须是 `oa_flowable_test`（`FlowableSandboxIT.java:71`）；指错库会污染被指向的库并让断言失败。 |

## 正式业务库首次安装

1. 仅在目标实例没有 `oa_system` 时运行 01，创建库及基础表。在同一连接执行 `SELECT DATABASE();` 核对当前库，再运行 05 起与所交付版本匹配的结构迁移。02–04 是本机测试数据和验证脚本，正式库跳过。
2. 在同一业务库按 Flowable 7.2.0 的 MySQL 建库脚本准备引擎表。正式组织、账号、角色和权限应按实际授权初始化；02、04 中的模拟员工及角色绑定仅供测试。
3. 应用通过 `DB_URL=jdbc:mysql://<数据库主机>:3306/oa_system` 连接。测试库仅在运行对应测试或本机演示时准备。

已有实例仍按原连接串运行。若旧库有需要保留的业务数据，先备份，在新库恢复完整的 OA 和 Flowable 数据、索引及触发器，核对行数、账号权限、待办和申请关联，再切换连接串。01 只用于新安装。

## 从干净克隆准备本机联调库

以下步骤针对本机 MySQL 8.0.16 或以上版本的全新隔离库 `oa_auth_test`。在 Navicat 或 IDEA Database 中使用 UTF-8、具有建库建表和创建触发器权限的本机账号，按编号逐个执行完整脚本，遇错停止。

1. 先查询 `SHOW DATABASES LIKE 'oa_auth_test';`。库名已存在时，先按下文核对迁移记录。对于新库，在编辑器中打开 01 的临时副本，将其中的 `CREATE DATABASE oa_system` 和 `USE oa_system` 改为目标库名 `oa_auth_test`。02–04 已显式选择测试库，保留原字符集与排序规则。仅在客户端切换默认库无法覆盖脚本里的 `USE`。
2. 执行 01 建表，再执行 02 写入四人初始数据，随后执行 03 验证。预期第一组有 13 个 OK，最后五行均为 PASS。03 检查的是这个阶段的结构与数据，应在扩充员工前运行。
3. 同一连接执行 `USE oa_auth_test;` 和 `SELECT DATABASE();`，确认返回目标库名，再依次执行 04 至当前代码所需的最后一个脚本。每次换连接均重新确认目标。下表可与当前提交中的文件核对。

| 编号 | 用途 |
|---|---|
| 04 | 将四人初始数据扩充为 15 名模拟员工及对应组织权限 |
| 05、06 | 建立认证会话表，增加刷新重试字段 |
| 07、08 | 为请假申请关联 Flowable 实例，建立请假操作记录 |
| 09、10 | 建立出差申请和操作记录 |
| 11、12 | 建立差旅报销草稿、附件及幂等字段 |
| 13、14 | 差旅报销审批关联及操作记录，交付报销审批时需要 |
| 15 | 为员工增加可空电话、邮箱，交付依赖这些字段的通讯录时需要 |
| 16 | OA 自有表和重点字段的中文注释。仅依赖 01–12，可独立执行（不含 13、14、15 新增的表与列，这三支脚本的对象在此脚本中未被注释） |
| 17 | 补全 OA 自有表与列的中文注释，只改 COMMENT、保留字段类型与索引，可重复执行；已有库在 16 之后执行以与当前定义一致，详见下文「中文 COMMENT 注释（迁移 17）」 |
| 18 | 为 `org_employee` 增加可空 `hire_date`、`direct_manager_id` 及指向自身的外键，个人中心资料查询需要；仅加列，无需补写历史数据 |
| 19 | 建立即时通讯单聊三表 `im_conversation`、`im_member`、`im_message`；私聊会话按两个员工 ID 的固定大小序唯一，消息按会话内序号唯一并带发送幂等键。无只追加触发器 |
| 20 | 建立任务协同三表 `oa_daily_report`、`oa_work_task`、`oa_work_task_event`；日报按「作者 + 日期」唯一，协作任务带状态检查约束。`oa_work_task_event` 是操作记录表，但**没有**只追加触发器，靠应用层只插入 |
| 21 | 建立个人日程表 `oa_personal_schedule`；带 `end_at > start_at` 检查约束和 `owner_id` 外键，无只追加触发器 |
| 22 | 建立普通费用报销表 `oa_expense_application`；`UNIQUE(applicant_id, request_id)` 是提交幂等键、`UNIQUE(process_instance_id)` 保证一条申请只关联一个流程实例，`ck_expense_application_amount` 要求 `requested_amount > 0`，`fk_expense_application_employee`、`fk_expense_application_department` 分别指向 `org_employee`、`org_department`；自带表级 `COMMENT=` 与全部 9 个列注释，无只追加触发器。只新增表，不改差旅报销表与历史申请数据（`22_expense_application.sql:1`、`:15`） |
| 23 | 为演示库 `oa_auth_test` 的 E013、E014 补授**已有** APPROVER 角色（`sys_user_role` 条件插入），使财务复核人具备 `leave.decide` 办理权限；脚本只对 `oa_auth_test` 生效并在事务内校验库名、部门、在职与权限基线，不改密码、表结构、其他员工或旧角色绑定，可重复执行。正式部署由管理员按实际复核人配置 RBAC，不执行该演示脚本 |
| 24 | 建立员工加班/转正/离职申请两表 `oa_staff_application`、`oa_staff_application_event`（`ff95bd8`）。申请按「申请人 + 业务类型 + 幂等键」唯一、`process_instance_id` 唯一，`ck_staff_form` 按 business_type 约束三类表单字段组合；事件表 `ck_staff_event_action` 限定 APPROVE/REJECT/WITHDRAW，`UNIQUE(task_id)` 保证一个引擎任务只落一条。**无只追加触发器**（靠应用层只插入），两表自带表级 `COMMENT=` 与全部列注释。只新增表，不改员工状态、账号或既有业务数据，也不依赖任何在建迁移（`24_staff_applications.sql:4`、`:35`） |
| 25 | 建立通用审批操作审计表 `oa_approval_operation_event`；`UNIQUE(task_id)` 保证一个引擎任务只落一条操作（`WITHDRAW` 的 `task_id` 为空，MySQL 唯一索引允许多个 NULL），`idx_operation_application`、`idx_operation_actor` 分别支撑详情时间线与已办分页，两个未命名外键指向 `org_employee`（由 MySQL 生成名），`task_kind` 区分 BUSINESS / ADD_SIGN_BEFORE / ADD_SIGN_AFTER；自带表级 `COMMENT=` 与全部 15 个列注释，无只追加触发器。只新增审计表，不迁移旧实例、不改引擎表，七类业务共用 |
| 26 | 建立费用报销业务审计表 `oa_expense_application_event`（依赖 `22`）；`UNIQUE(task_id)` 保证一个引擎任务只落一条，外键指向 `oa_expense_application` 与 `org_employee`，`action` 注释限定 APPROVE / REJECT / WITHDRAW；自带表级 `COMMENT=` 与全部 9 个列注释，无只追加触发器。只新增表，不改差旅报销表 |

4. 在仓库根目录用 PowerShell 7 运行下列命令，为隔离库中的测试员工初始化密码。凭据保存在当前 Windows 用户的 DPAPI 加密文件中。首次初始化使用默认参数，无需重置。

   ```powershell
   ./backend/tools/Initialize-DemoPasswords.ps1 -Database oa_auth_test
   ```

5. 准备 Flowable 7.2.0 引擎表。对本机专用测试库，可按[请假集成测试说明](../docs/api/leave-v1-implementation.md)设置数据库和四名测试员工的凭据，在 `backend/` 显式执行 `mvn -B -ntp '-Dtest=LeaveDatabaseIT' test`。该用例还要求进程环境变量 `OA_LEAVE_IT=1`（`OA_LEAVE_IT` 不等于 1 时整个用例被跳过）。确认报告中用例实际执行且通过。该测试会创建缺失的引擎表、部署流程并留下测试申请和会话。常规启动关闭自动建表。正式环境由 DBA 审阅同版本 Flowable MySQL 脚本后执行。
6. 按[联调说明](../docs/testing/auth-runtime-review.md)启动。除了健康检查，还要实际登录并查询业务页面，以核对账号、权限和对应业务表。

## 已有库升级与脚本入库

迁移脚本让每个人的数据库都能随代码升级。例如 15 只给现有员工表加两个可空列，老员工仍然保留。升级前核对目标库、备份、上次成功的脚本编号和现有表结构，然后按顺序执行缺少的脚本，记录库名、编号、代码提交和结果。MySQL DDL 会隐式提交，中途失败时先用 `SHOW CREATE TABLE` 检查已完成的变更，再决定如何续跑。已有库不要重跑建库和种子脚本。

Git 只分发已提交的文件。仓库用 `.gitignore` 默认忽略 SQL 导出，并逐个放行经过审查的迁移文件。新增脚本时，用 `git ls-files -- database` 核对提交范围，用 `git check-ignore -v -- database/文件名.sql` 排查遗漏。缺少当前功能需要的脚本时，应先补全对应提交。`23` 内部 `USE oa_auth_test` 并在事务中校验当前库名，只用于演示/联调库；正式业务库 `oa_system` 不执行它，改由管理员按实际财务复核人员配置 RBAC。真实员工数据、数据库备份和本机凭据留在各自环境。

**2026-11-28 补**：已有库升级到 `c663781` 需要补执行 `22`、`25`、`26` 三支新入库脚本（`22` 建普通费用报销表、`25` 建通用审批操作审计表、`26` 建费用报销审计表且依赖 `22`；三支之间只有 26→22 的先后约束，`25` 可独立执行）。三支都不含 `IF NOT EXISTS`，执行前确认表不存在，不要重跑。

## 表与关系

下表前 13 行是 `01_schema.sql` 创建的第一阶段表；`07` 为 oa_leave_application 追加请假列，`11` 建报销草稿与附件表、`12`–`13` 再为其追加列，`15` 为员工表追加联系方式列，`18` 为员工表追加 `hire_date`、`direct_manager_id`。其余表由 `05` 起的迁移脚本创建，来源脚本与只追加触发器标注在用途里。`19`–`21` 在 `oa_`、`im_` 前缀下再建 7 张表，`22` 建 `oa_expense_application` 1 张，`24` 再建 `oa_staff_application`、`oa_staff_application_event` 2 张，`25` 建 `oa_approval_operation_event` 1 张，`26` 建 `oa_expense_application_event` 1 张，**这 12 张表均未创建只追加触发器**（`24`、`26` 的事件表与 `20` 的 `oa_work_task_event` 一样，只靠应用层只插入）：全库只追加触发器仍是 `01` 的 history_no_update / history_no_delete、`08` 的 leave_event_no_update / leave_event_no_delete、`10` 的 trip_event_no_update / trip_event_no_delete、`14` 的 expense_event_no_update / expense_event_no_delete 这 8 个（2026-11-28 用 `Select-String -Path database/*.sql -Pattern 'CREATE TRIGGER'` 复核，命中 8 处，`22`、`25`、`26` 三支无命中）。`23` 只向 `sys_user_role` 做条件插入，不建表、不加列、不建触发器；`22`、`24`、`25`、`26` 都只新增表、不改既有表，因此下表因这四支脚本新增 5 行。

| 表 | 用途与关联 |
|---|---|
|sys_user|登录名、密码摘要、账号启用状态|
|org_employee|员工归属一个部门，可关联岗位和唯一登录账号；`15` 追加可空电话、邮箱，`18` 追加可空 hire_date、direct_manager_id（自引用外键）|
|org_department|parent_id 指向上级，manager_id 指向负责人员工，可暂缺|
|org_position|员工岗位字典|
|sys_role|角色字典|
|sys_permission|权限点字典|
|sys_user_role|用户与角色多对多；`23` 为演示库 E013、E014 追加**已有** APPROVER 角色绑定（只插入缺失行，不删除旧角色）|
|sys_role_permission|角色与权限多对多|
|oa_leave_application|申请员工、请假起止时间、原因|
|oa_approval_instance|以唯一的业务类型与业务 ID 定位流程，保存当前状态|
|oa_approval_task|一级流程每个实例一个任务，保存提交时选定的审批人员工 ID|
|oa_approval_history|按实例追加操作人、动作、时间和意见，触发器 history_no_update、history_no_delete 拒绝更新和删除|
|sys_notification|按接收账号保存站内消息、可选审批实例和已读时间|
|sys_auth_session|可独立撤销的登录会话（`05` 建表，`06` 追加 rotated_at）|
|oa_leave_event|请假审批及撤回操作记录，只追加；`08` 建触发器 leave_event_no_update、leave_event_no_delete|
|oa_business_trip|出差申请及流程关联（`09`）|
|oa_business_trip_event|出差审批及撤回操作记录，只追加；`10` 建触发器 trip_event_no_update、trip_event_no_delete|
|oa_travel_expense_draft|差旅报销草稿（`11` 建表，`12` 追加幂等列，`13` 追加流程关联与 submitted_at）|
|oa_travel_expense_attachment|报销附件元数据，文件内容保存在附件目录（`11`）|
|oa_travel_expense_event|差旅报销审批及撤回操作记录，只追加；`14` 建触发器 expense_event_no_update、expense_event_no_delete|
|im_conversation|员工单聊会话（`19`）。direct_low/direct_high 保存两个员工 ID 的固定大小序，UNIQUE(direct_low, direct_high) 保证一对员工只有一条会话，CHECK(direct_low < direct_high) 固定顺序；last_sequence 是该会话已分配的最大消息序号；两列各指向 org_employee(id)|
|im_member|会话成员与已读位置（`19`），PRIMARY KEY(conversation_id, employee_id)，外键指向 im_conversation 与 org_employee；read_sequence 单调推进，不倒退|
|im_message|单聊消息（`19`）。UNIQUE(conversation_id, message_sequence) 保证会话内序号唯一；UNIQUE(conversation_id, sender_id, client_message_id) 是发送幂等键；content_hash BINARY(32) 保存请求指纹；复合外键 (conversation_id, sender_id) 指向 im_member，保证发送者是会话成员；recalled_at 非空表示已撤回（撤回窗口 120 秒，由 `ImMapper.recall` 的 SQL 判定）|
|oa_daily_report|工作日报（`20`）。UNIQUE(author_id, report_date) 保证每人每天一份；submitted_at 为空表示草稿；revision 用于乐观并发；无独立的日报操作记录表，提交动作不落事件行|
|oa_work_task|协作任务（`20`）。creator_id、assignee_id 均指向 org_employee；status CHECK 限定为 OPEN、IN_PROGRESS、COMPLETED、CANCELLED；索引 idx_work_task_creator、idx_work_task_assignee 分别支撑「我创建的」「我负责的」分页|
|oa_work_task_event|协作任务状态变更记录（`20`）。只由 `CollaborationMapper.recordTask` 插入，**无只追加触发器**，数据库层不阻止更新和删除|
|oa_personal_schedule|个人日程（`21`）。owner_id 指向 org_employee，CHECK(end_at > start_at)，cancelled_at 非空表示已取消；revision 用于乐观并发；索引 idx_schedule_owner_start 支撑按人按时间窗查询|
|oa_expense_application|普通费用报销申请与流程关联（`22`）。applicant_id、budget_department_id 分别外键指向 org_employee、org_department；`UNIQUE(applicant_id, request_id)` 是提交幂等键，`UNIQUE(process_instance_id)` 保证一条申请只关联一个流程实例，`ck_expense_application_amount` 要求 requested_amount > 0，request_fingerprint BINARY(32) 存规范化请求 SHA-256；process_instance_id 由应用层回填（`ExpenseService:67`），金额单位人民币元、精度 DECIMAL(18,2)|
|oa_staff_application|加班、转正、离职申请（`24`）。applicant_id 外键指向 org_employee；business_type 取值 overtime / regularization / resignation，`ck_staff_form` 按类型约束字段组合（加班必须有 overtime_type、start_at、end_at 且 end_at > start_at 和 reason；转正必须有 effective_date 与 work_summary；离职必须有 effective_date 与 reason，handover_plan 仅离职可填）；`UNIQUE(applicant_id, business_type, request_id)` 是提交幂等键，`UNIQUE(process_instance_id)` 保证一条申请只关联一个流程实例，request_fingerprint BINARY(32) 存规范化请求 SHA-256，process_instance_id 由应用层回填（`StaffApplicationMapper.link`）|
|oa_staff_application_event|员工申请操作记录（`24`）。只由应用层插入，**无只追加触发器**；`ck_staff_event_action` 限定 APPROVE / REJECT / WITHDRAW，`UNIQUE(task_id)` 保证一个引擎任务只落一条记录；application_id、actor_id 分别外键指向 oa_staff_application 与 org_employee；actor_name、node_name 是操作时快照|
|oa_approval_operation_event|通用审批操作审计（`25`）。`ApprovalOperationStore.record` 对七类业务的每次常规决定（APPROVE / REJECT / WITHDRAW）与扩展动作（TRANSFER / ADD_SIGN_BEFORE / ADD_SIGN_AFTER / RETURN_PREVIOUS）各写一行；`UNIQUE(task_id)` 保证一个引擎任务只落一条，索引 idx_operation_application、idx_operation_actor 分别支撑详情时间线与已办分页，task_kind 区分 BUSINESS / ADD_SIGN_BEFORE / ADD_SIGN_AFTER，target_employee_id/name 记录转办与加签目标；**无只追加触发器**，不保存审批执行状态（执行状态仍以引擎为准）|
|oa_expense_application_event|费用报销业务审计（`26`）。只由 `ApprovalOperationStore.record` 对 APPROVE / REJECT / WITHDRAW 插入，与 `oa_approval_operation_event` 同事务写；`UNIQUE(task_id)` 保证一个引擎任务只落一条，application_id、actor_id 分别外键指向 oa_expense_application 与 org_employee；**无只追加触发器**|

## 第一阶段历史提交和处理约定（不适用于 Flowable V1）

负责人身份按所属部门的 manager_id 判断。普通员工只检查本部门，负责人本人沿父部门链选择最近的有效负责人。每次检查在职、账号启用且非本人，记录走过的部门以终止环路。无有效人时阻止提交并提示管理员。维护部门父子关系时也应拒绝成环。

提交事务中校验组织关系与账号状态，写入申请、LEAVE 实例、任务、提交历史和通知。多态 business_id 无通用外键，服务应在事务内验证目标存在。审批时核对任务审批人，撤回时核对申请人。仅允许从 PENDING 条件更新，影响一行后才在同一事务追加历史和通知。驳回重提使用新申请。外键默认限制删除。运行账号不应有 DDL 权限。

## 第一阶段历史待确认项（不代表当前请假 V1 状态）

假别、计假单位、节假日和重叠申请处理，提交后审批人离职或停用时如何处理，跨部门兼任负责人的维护规则，以及通知保留期限。未初始化真实员工或生产配置。

## 中文 COMMENT 注释（迁移 17）

**先分清两类注释**：表级 `COMMENT='…'` 写在建表语句里（`01` 的 13 张 + `05`、`08`、`09`、`10`、`14` 各 1 张 + `11` 的 2 张 + `24` 的 2 张 + `22`、`25`、`26` 各 1 张 = 25 张，用 `Select-String -Pattern 'ENGINE=InnoDB.*COMMENT='` 核对，2026-11-28 按已提交脚本统计命中 25 处）；列级注释则由 `16`（19 条 `MODIFY COLUMN … COMMENT`）和 `17`（130 条）用 `ALTER TABLE … MODIFY COLUMN` 补齐，**16、17 都不写表级注释**。所以迁移 17 的覆盖范围是 20 张表、130 个字段的**列注释**，表级注释来自各建表脚本。此后 `18` 加了两个员工列，`19`–`21` 又建了 7 张表：这 7 张表既没有表级 `COMMENT=`，也没有任何列注释（见本节末条「覆盖范围」）。`23` 只写 `sys_user_role` 的角色绑定数据，不建表、不加列，也不含任何 COMMENT 语句。`24` 的两张新表是例外：建表语句里同时写了表级 `COMMENT=` 和全部 23 个列的注释（`24_staff_applications.sql:33`、`:51` 及各列），不依赖 16、17。同样自带注释的还有 2026-11-28 入库的 `22`、`25`、`26` 三支脚本：建表语句里同时写了表级 `COMMENT=` 与全部列注释（分别 9、15、9 条，共 33 条），也不依赖 16、17，不需要注释迁移。Flowable 的 ACT_* 表由引擎维护。

- 全新建库按原顺序执行结构脚本。执行 16 后继续执行 17，使最终注释与当前定义一致。
- 已有库先确认 01、05–15 的表和列已具备，再执行 17；16 可已执行。请勿重跑原始建表或 ADD COLUMN 语句。
- 在客户端明确选择目标库，先执行 SELECT DATABASE() 并核对 SHOW CREATE TABLE，再运行 17_oa_schema_comments.sql。MySQL DDL 隐式提交，遇错停止并检查已完成部分。
- 17 保留列类型、默认值、可空性、自增、索引和约束，仅补全注释。重复执行结果相同；已有数据保留。不要将旧历史审批表当成当前审批状态来源。
- **覆盖范围（2026-11-22 核对）**：16、17 的对象只到 `01`–`12` 新增的表与列。`13`、`14`、`15`、`18` 新增的表/列不在其中；`19`（im_conversation、im_member、im_message）、`20`（oa_daily_report、oa_work_task、oa_work_task_event）、`21`（oa_personal_schedule）这 7 张表在 16、17 中**没有**任何 COMMENT 语句（`Select-String -Path database/16_oa_schema_comments.sql,database/17_oa_schema_comments.sql -Pattern 'im_|oa_daily_report|oa_work_task|oa_personal_schedule'` 无输出），建表语句里也没有表级 `COMMENT=`。`23` 只授权、不建表不加列，同样不含任何 COMMENT 语句。**2026-11-24 补充核对**：`24`（oa_staff_application、oa_staff_application_event）与 16、17 的对象无关，但这两张表在建表语句里自带表级 `COMMENT=` 和全部列注释（23 个列注释，`Select-String -Path database/24_staff_applications.sql -Pattern 'COMMENT '` 命中 23 处），不需要注释迁移。是否补一支覆盖 13–15、18–21 的注释迁移脚本属于 schema 变更，留待单独任务决定。**2026-11-28 补充核对**：`22`、`25`、`26` 三支新入库脚本同样不在 16、17 的覆盖范围内，但它们自带表级与列注释（`Select-String -Path database/22_expense_application.sql,database/25_approval_operations.sql,database/26_expense_application_event.sql -Pattern 'COMMENT '` 分别命中 9、15、9 处，共 33 处），不需要注释迁移。

执行后可在 IDEA 刷新表结构，通过 DDL 或下列只读查询查看注释（先选中目标库）。

```sql
SELECT TABLE_NAME, TABLE_COMMENT
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND (LEFT(TABLE_NAME, 3) = 'oa_'
       OR LEFT(TABLE_NAME, 3) = 'im_'
       OR LEFT(TABLE_NAME, 4) IN ('org_', 'sys_'))
ORDER BY TABLE_NAME;

SELECT TABLE_NAME, COLUMN_NAME, COLUMN_COMMENT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND (LEFT(TABLE_NAME, 3) = 'oa_'
       OR LEFT(TABLE_NAME, 3) = 'im_'
       OR LEFT(TABLE_NAME, 4) IN ('org_', 'sys_'))
ORDER BY TABLE_NAME, ORDINAL_POSITION;
```

2026-11-18 使用独立临时 MySQL 8.0.45 实例验证了旧结构升级、新建库完整脚本及迁移重复执行。两条路径均得到 20 条表注释、130 条字段注释；去除 COMMENT 后的 SHOW CREATE TABLE 完全一致，15 人种子数据和各表数据在迁移后保持一致。本次未对既有 oa_auth_test、oa_system 或 oa_demo 执行 DDL。
