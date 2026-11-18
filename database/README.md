# OA 数据库

> 下文的 01–03 和“提交和处理约定”描述第一阶段独立 OA 审批表的历史设计，不是 Flowable 请假 V1 当前实现。当前审批人按申请部门负责人及总部负责人解析，无有效负责人时安全拒绝；不会向上寻找替代负责人。审批任务与执行状态以 Flowable 为准。请假 V1 的已确认补充见 [业务规则补充](../docs/production/leave-v1-rules-addendum.md)。

## 数据库名称

| 名称 | 项目用途 |
|---|---|
| `oa_auth_test` | 当前本机完整 OA 联调库，存放组织、业务单据、认证和业务 Flowable 表。 |
| `oa_system` | 唯一正式业务库，存放业务表、组织认证数据及 Flowable 引擎表。 |
| `oa_flowable_test` | 仅供 `flowable-test` 验证引擎，单独存放测试流程。 |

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
| 16 | OA 自有表和重点字段的中文注释。仅依赖 01–12，可独立执行 |

4. 在仓库根目录用 PowerShell 7 运行下列命令，为隔离库中的测试员工初始化密码。凭据保存在当前 Windows 用户的 DPAPI 加密文件中。首次初始化使用默认参数，无需重置。

   ```powershell
   ./backend/tools/Initialize-DemoPasswords.ps1 -Database oa_auth_test
   ```

5. 准备 Flowable 7.2.0 引擎表。对本机专用测试库，可按[请假集成测试说明](../docs/api/leave-v1-implementation.md)设置数据库和四名测试员工的凭据，在 `backend/` 显式执行 `mvn -B -ntp '-Dtest=LeaveDatabaseIT' test`。确认报告中用例实际执行且通过。该测试会创建缺失的引擎表、部署流程并留下测试申请和会话。常规启动关闭自动建表。正式环境由 DBA 审阅同版本 Flowable MySQL 脚本后执行。
6. 按[联调说明](../docs/testing/auth-runtime-review.md)启动。除了健康检查，还要实际登录并查询业务页面，以核对账号、权限和对应业务表。

## 已有库升级与脚本入库

迁移脚本让每个人的数据库都能随代码升级。例如 15 只给现有员工表加两个可空列，老员工仍然保留。升级前核对目标库、备份、上次成功的脚本编号和现有表结构，然后按顺序执行缺少的脚本，记录库名、编号、代码提交和结果。MySQL DDL 会隐式提交，中途失败时先用 `SHOW CREATE TABLE` 检查已完成的变更，再决定如何续跑。已有库不要重跑建库和种子脚本。

Git 只分发已提交的文件。仓库用 `.gitignore` 默认忽略 SQL 导出，并逐个放行经过审查的迁移文件。新增脚本时，用 `git ls-files -- database` 核对提交范围，用 `git check-ignore -v -- database/文件名.sql` 排查遗漏。缺少当前功能需要的脚本时，应先补全对应提交。真实员工数据、数据库备份和本机凭据留在各自环境。

## 表与关系

| 表 | 用途与关联 |
|---|---|
|sys_user|登录名、密码摘要、账号启用状态|
|org_employee|员工归属一个部门，可关联岗位和唯一登录账号|
|org_department|parent_id 指向上级，manager_id 指向负责人员工，可暂缺|
|org_position|员工岗位字典|
|sys_role|角色字典|
|sys_permission|权限点字典|
|sys_user_role|用户与角色多对多|
|sys_role_permission|角色与权限多对多|
|oa_leave_application|申请员工、请假起止时间、原因|
|oa_approval_instance|以唯一的业务类型与业务 ID 定位流程，保存当前状态|
|oa_approval_task|一级流程每个实例一个任务，保存提交时选定的审批人员工 ID|
|oa_approval_history|按实例追加操作人、动作、时间和意见，触发器拒绝更新和删除|
|sys_notification|按接收账号保存站内消息、可选审批实例和已读时间|

## 第一阶段历史提交和处理约定（不适用于 Flowable V1）

负责人身份按所属部门的 manager_id 判断。普通员工只检查本部门，负责人本人沿父部门链选择最近的有效负责人。每次检查在职、账号启用且非本人，记录走过的部门以终止环路。无有效人时阻止提交并提示管理员。维护部门父子关系时也应拒绝成环。

提交事务中校验组织关系与账号状态，写入申请、LEAVE 实例、任务、提交历史和通知。多态 business_id 无通用外键，服务应在事务内验证目标存在。审批时核对任务审批人，撤回时核对申请人。仅允许从 PENDING 条件更新，影响一行后才在同一事务追加历史和通知。驳回重提使用新申请。外键默认限制删除。运行账号不应有 DDL 权限。

## 第一阶段历史待确认项（不代表当前请假 V1 状态）

假别、计假单位、节假日和重叠申请处理，提交后审批人离职或停用时如何处理，跨部门兼任负责人的维护规则，以及通知保留期限。未初始化真实员工或生产配置。

## 中文 COMMENT 注释（迁移 17）

当前 OA 自有持久表共 20 张、130 个字段，建表脚本及新增列的定义都包含 MySQL COMMENT。Flowable 的 ACT_* 表由引擎维护。

- 全新建库按原顺序执行结构脚本。执行 16 后继续执行 17，使最终注释与当前定义一致。
- 已有库先确认 01、05–15 的表和列已具备，再执行 17；16 可已执行。请勿重跑原始建表或 ADD COLUMN 语句。
- 在客户端明确选择目标库，先执行 SELECT DATABASE() 并核对 SHOW CREATE TABLE，再运行 17_oa_schema_comments.sql。MySQL DDL 隐式提交，遇错停止并检查已完成部分。
- 17 保留列类型、默认值、可空性、自增、索引和约束，仅补全注释。重复执行结果相同；已有数据保留。不要将旧历史审批表当成当前审批状态来源。

执行后可在 IDEA 刷新表结构，通过 DDL 或下列只读查询查看注释（先选中目标库）。

```sql
SELECT TABLE_NAME, TABLE_COMMENT
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND (LEFT(TABLE_NAME, 3) = 'oa_'
       OR LEFT(TABLE_NAME, 4) IN ('org_', 'sys_'))
ORDER BY TABLE_NAME;

SELECT TABLE_NAME, COLUMN_NAME, COLUMN_COMMENT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND (LEFT(TABLE_NAME, 3) = 'oa_'
       OR LEFT(TABLE_NAME, 4) IN ('org_', 'sys_'))
ORDER BY TABLE_NAME, ORDINAL_POSITION;
```

2026-11-18 使用独立临时 MySQL 8.0.45 实例验证了旧结构升级、新建库完整脚本及迁移重复执行。两条路径均得到 20 条表注释、130 条字段注释；去除 COMMENT 后的 SHOW CREATE TABLE 完全一致，15 人种子数据和各表数据在迁移后保持一致。本次未对既有 oa_auth_test、oa_system 或 oa_demo 执行 DDL。
