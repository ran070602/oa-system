# 加班、转正、离职申请后端 V1

日期：2026-11-23。负责人授权本批自主确定字段和规则，后端实现；前端由 DSH 后续接入。
审批路径沿用 [七类业务审批规则](../production/approval-routing-rules-2026-11.md)。本文件为本批新增接口契约，不改其他业务接口。

## 业务规则

| 业务类型 | 必填 | 选填 | 审批 |
|---|---|---|---|
| overtime（加班） | overtimeType、startTime、endTime、reason | 无 | 直属审批人一次 |
| regularization（转正） | effectiveDate、workSummary | 无 | 直属审批人 → HR，执行公共解析器例外规则 |
| resignation（离职） | effectiveDate、reason | handoverPlan | 直属审批人 → HR，执行公共解析器例外规则 |

- 每次提交必填 `requestId`，规范小写 UUID。申请人取认证上下文，禁止代他人提交。
- 加班类型：`WORKDAY` 工作日、`REST_DAY` 休息日、`PUBLIC_HOLIDAY` 法定节假日。员工自行选择，V1 无节假日日历，不自动判断或计算加班费、调休余额。
- 起止时间必须带 `+08:00`，分钟、秒、纳秒为 0；结束晚于开始，开始不得早于服务端当前时刻。不允许补提。
- 时长为起止间自然小时，由服务端计算；左闭右开 `[start,end)`，相邻时段允许。同一员工的审批中、已同意加班不得重叠；驳回、撤回释放占用。V1 不新增跨请假/出差的时段互斥规则。
- 期望转正/离职日期使用 `yyyy-MM-dd`，不能早于北京时间当天；员工档案已有入职日期时不能早于入职日期。不自行规定试用期或离职提前通知期限。
- 转正和离职各自只允许一张审批中或已同意的申请；驳回或撤回后可以新请求重新提交。V1 不支持重复入职场景下的多次转正/离职，请先完成人事模型后再扩展。
- `reason` 最多 500 Unicode 码点；`workSummary`、`handoverPlan` 最多 2000。去首尾普通空白后保存；必填文本不能全为空白；选填空白按 null 处理。不适用的字段必须省略或为 null，不能静默带入其他业务字段。
- 不新增附件、草稿、考勤计算、工资结算或交接任务功能。
- 现有员工档案仅有 ACTIVE/LEFT，尚无“试用/正式”身份；本批不能自动核验试用资格。审批人负责转正资格核验。
- **审批同意仅表示申请获批，不自动更新员工在职状态、停用账号或标记转正。** 实际人事手续与生效处理是后续独立功能。
- 同意意见选填，驳回意见必填，均最多 500 Unicode 码点。驳回结束整单。流程结束前（含二级待办）申请人可撤回，无需撤回原因。

## 接口

统一前缀：`/api/v1/staff-applications/{type}`，`type` 仅支持 `overtime`、`regularization`、`resignation`，其他值 404。
所有接口使用现有 Bearer Access Token、ApiResponse，禁止客户端传入操作人；账号停用、员工离职由现有认证链拦截。

| 方法 | 相对路径 | 能力 / 额外权限 |
|---|---|---|
| POST | 空 | 提交并启动流程，`leave.submit` |
| POST | `/preview` | 预计路径与时长，`leave.submit`；接受与提交相同表单（含 requestId），只读、不保留名额 |
| GET | 空 | 本人申请；`page=1&size=20` |
| GET | `/todo` | 本人实际分配任务，`leave.decide` |
| GET | `/done` | 本人已同意或驳回记录，不含撤回 |
| GET | `/{id}` | 详情、历史、当前任务和可执行动作 |
| POST | `/tasks/{taskId}/complete` | 办理，`leave.decide` + 实际任务分配给本人 |
| POST | `/{id}/withdraw` | 撤回，`leave.withdraw` + 本人申请 |

沿用当前全业务 `leave.*` 权限点命名，未改 RBAC；以后如拆分业务权限须统一迁移。

提交示例（日期仅作格式示例，实际提交须选择未来日期）：

```json
{
  "overtimeType": "WORKDAY",
  "startTime": "2030-01-02T18:00:00+08:00",
  "endTime": "2030-01-02T21:00:00+08:00",
  "reason": "版本发布保障",
  "requestId": "9c907432-9b10-4e7b-bdae-8d911fd574cc"
}
```

```json
{
  "effectiveDate": "2030-01-02",
  "workSummary": "试用期间工作成果与自我评价",
  "requestId": "2d385bd2-f6cb-4b66-b834-e5f70ed0de00"
}
```

```json
{
  "effectiveDate": "2030-01-02",
  "reason": "个人原因",
  "handoverPlan": "待交接事项说明",
  "requestId": "b0138c8d-5565-4fef-873b-a184a5b6b997"
}
```

成功 HTTP 200，`data={applicationId:string, submittedAt:string}`，`code=OK`。提交、表单、审批与日期状态由服务端最终判断。
预览 `data={durationHours:number|null,estimatedNodes:[{nodeKey,nodeName,assigneeName}]}`，仅作预计，提交重新解析。

幂等键范围为“员工 + 业务类型 + requestId”，不自动过期。规范化文本后同键同内容返回原回执，包括原申请已结束或日期已过去；同键换内容返回 409 `IDEMPOTENCY_KEY_REUSED`。不同新申请使用新键，超时重试保留原键和内容。

## 查询结构

分页 `data={page,size,total,records}`，页码从 1 开始，size 1～100。本人/待办按提交时间和 ID 倒序，已办按办理时间和事件 ID 倒序。申请、员工、任务 ID 均为字符串；不适用字段返回 null。

`Summary` 字段：

- `applicationId`、`businessType`、`applicantId`、`applicantName`、`departmentName`
- `overtimeType`、`startTime`、`endTime`、`durationHours`（仅加班有值）
- `effectiveDate`（仅转正/离职有值）、`reason`（转正为 null）
- `status`：PENDING 审批中 / APPROVED 已同意 / REJECTED 已驳回 / WITHDRAWN 已撤回
- `submittedAt`、`currentNode:{nodeKey,nodeName,assigneeName}|null`
- `taskId`：待办列表有值；本人/已办内摘要为 null；详情仅当前任务办理人有值。

时间响应带 `+08:00`（秒/毫秒精度可变），日期是无时区日期。前端固定北京时间展示，不应直接按浏览器本地时区解释。

详情 `data={application:Summary,workSummary:string|null,handoverPlan:string|null,history:Event[],currentTaskId:string|null,allowedActions:string[]}`。
`Event={action,actorName,nodeName:string|null,occurredAt,comment:string|null}`；包含 SUBMIT 提交、APPROVE 同意、REJECT 驳回、WITHDRAW 撤回。

申请人、当前办理人、历史实际办理人、SYSTEM_ADMIN 可查看详情；不存在返回 404，不可见返回 403。管理员无全量列表，可通过详情 ID 访问；管理角色本身不授予办理资格。完整表单对有详情权限的人员可见。
`allowedActions` 为 APPROVE/REJECT/WITHDRAW 的实时子集，不按前端状态猜测。服务端每次办理重新授权，因此页面打开后动作仍可能返回 409。
`done.records[] = {application:Summary,taskId,action,handledAt,comment}`，摘要 status 是申请当前结果；无重复 finalStatus 字段。

办理请求 `{"action":"APPROVE|REJECT","comment":"意见"}`；撤回空请求体。成功均为 HTTP 200、`data=null`，客户端重新拉取列表及详情。已处理任务再次调用返回 409，不伪装再次成功。

## 错误

| HTTP | code | 行为 |
|---|---|---|
| 400 | INVALID_ARGUMENT | `data.fieldErrors` 为字段名到文案的映射，含 comment / effectiveDate 等；表单就地显示 |
| 400 | START_TIME_IN_PAST | 加班开始早于当前时间，修改开始时间 |
| 401 | UNAUTHENTICATED | 使用现有认证恢复流程 |
| 403 | FORBIDDEN | 没权限或不属于本人任务；不显示单据内容 |
| 404 | NOT_FOUND | 类型或单据不存在 |
| 409 | OVERTIME_TIME_OVERLAP | 同员工加班时段已被占用 |
| 409 | STAFF_APPLICATION_EXISTS | 同类转正/离职已有审批中或同意的申请 |
| 409 | IDEMPOTENCY_KEY_REUSED | 同键不同内容 |
| 409 | TASK_ALREADY_PROCESSED | 刷新列表与详情 |
| 409 | APPLICATION_STATE_CHANGED | 撤回时流程已结束，刷新 |
| 422 | APPROVER_UNAVAILABLE / APPLICANT_APPROVAL_UNSUPPORTED | 组织审批路径不可用，沿用既有错误 |
| 500 | INTERNAL_ERROR | 保留输入，不当成未登录；重试提交保持原幂等键 |

## 实现、迁移与验证

- 新模块 `backend/src/main/java/com/yuma/oa/modules/personnel/`；新流程 `backend/src/main/resources/approval-processes/staff-application-v1.bpmn20.xml`。
- `database/24_staff_applications.sql` 仅创建 `oa_staff_application`、`oa_staff_application_event`，不含 UPDATE/DELETE，不改变现有员工档案。事件表应用层仅追加，尚无数据库只追加触发器。
- 部署前依照 `database/README.md` 确认既有组织、认证及 Flowable 基础表和员工 `hire_date` 字段；无需执行未完成的费用报销 22。先确认目标库及两表不存在，再执行 24；MySQL DDL 隐式提交，部分成功后必须核对，禁止盲目重跑。
- 本批仅允许在隔离测试库验证；不自动部署或重启既有 8080 服务。
- 新流程不改变旧流程实例。业务行锁与 Flowable 任务锁控制重复办理和撤回竞争；申请和引擎共用 Spring 事务。`leaveOutcome` 沿用既有结果变量名，不另建状态机。
- 常规构建：`mvn -B -ntp verify`。数据库用例默认不包含在 verify 中，必须显式设置 `OA_STAFF_IT=1`、本机安全注入 `OA_DB_IT_USERNAME` / `OA_DB_IT_PASSWORD`，然后执行 `mvn -B -ntp -Dtest=StaffApplicationDatabaseIT test`。
- 数据库用例固定连接本机 `oa_integration_test`，禁用引擎自动 DDL；测试前断言库名。每条用例新增独立 `staff-it-<UUID>` 模拟员工，密码随机，不改 15 个原账号。测试记录保留，不执行清理；仅模拟员工会在停用测试中被停用。
- 用例覆盖真实 Spring Security/HTTP 控制器/Flowable/MySQL；属于后端集成验证，不代替真实浏览器验收。前端、本批上线部署和独立 DSH 审查均单独跟踪。

前端接入顺序：按 type 增加 API → 表单与字段错误 → 本人/待办/已办列表 → 详情和动作 → 用不同员工真实浏览器验收。不要把这些接口当成已自动接入现有审批中心。

准备步骤见 [后端集成测试数据库](../testing/integration-database.md)。
