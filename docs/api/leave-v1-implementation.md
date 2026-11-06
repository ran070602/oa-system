# 请假 V1 第一批接口

启用 `local,leave` Profile；需先在目标测试库审查并执行 `database/07_leave_flowable_v1.sql`，并准备与 Flowable 7.2.0 匹配的引擎表。应用不会自动建库或更新引擎表。隔离库 `oa_auth_test` 已执行该迁移，并在隔离测试中初始化引擎表；旧数据保留。迁移是一次性 MySQL DDL，不可盲目重跑，失败后检查列和索引。未关联流程的旧记录不在新列表中显示；它们的重叠时段保守阻止提交，不猜测历史状态，须单独完成历史数据核查。

业务和引擎使用同一数据源、事务管理器。流程定义按开发配置部署；后续办理、驳回和撤回实现必须在 Flowable 中写入 `leaveOutcome`（`APPROVED`、`REJECTED`、`WITHDRAWN`）后结束流程。已结束但缺少可识别结果的记录不在列表中猜测状态，时段保守占用。办理、撤回、已办和详情接口不在本批。

所有接口需要 Bearer；提交和预览需要 `leave.submit`，待办需要 `leave.decide` 且任务实际分配给当前员工。统一响应为 `code`、`message`、`data`、`traceId`；请假相关 BIGINT 和任务 ID 以字符串返回。请求时间为带 `+08:00` 的 ISO 8601 整点，时长为自然小时；部署需确保 JVM、JDBC 和数据库会话时间配置一致并校验北京时间。`requestId` 是规范小写 UUID，同一申请重试复用，表单变化或重新申请应使用新 UUID。

总部普通员工的部门负责人和总部负责人为同一人时，按员工身份去重，只产生一个预计节点和一个实际任务。负责人无效时拒绝，不回退到上级。`leave` Profile 将 MySQL Connector/J 连接时区及会话固定为 `+08:00`；请假时间以 `DATETIME` 的北京时间读取，任务创建时间按实际瞬时转换为 `+08:00`。

## 自动化验证

在 `backend` 下运行 `mvn -B -ntp verify`；默认包含常规单测与按条件启用的认证数据库 `*Test`，未设置 `OA_AUTH_IT=1` 时认证数据库测试会跳过。默认命令不包含 `LeaveDatabaseIT` 和 `FlowableSandboxIT`。审批人单测可单独运行 `mvn -B -ntp '-Dtest=LeaveApproverDirectoryTest' test`。

显式运行 `LeaveDatabaseIT` 需要进程环境变量 `OA_LEAVE_IT=1`、`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`、`OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD`；最后四个分别对应隔离库中的 E003、E002、E001、E005。只写变量名，不要把值写进脚本或日志。确认隔离库和数据归属后运行 `mvn -B -ntp '-Dtest=LeaveDatabaseIT' test`；模拟 UTC JVM 可额外设置 `OA_LEAVE_IT_EXPECT_UTC=1` 并传入 `-Duser.timezone=UTC`。测试会初始化缺少的 Flowable 表并保留部分 fixture 和会话，不删除已有数据。

该测试的提交与并发场景会产生持久 fixture；随机未来时间并不能保证永不与其他测试或人工数据冲突。建议后续使用专门获授权的独立测试库与唯一测试运行标记；清理只能针对确认归属的测试数据制定方案并经授权，不能清空或删除现有共享数据。当前测试代码固定 `oa_auth_test`，尚不支持每次自动切换新库。

2026-11-06 在基线提交 `3a39fc621a8f36f3f70a4679111322c8df064b15` 加本批变更上验证：`mvn -B -ntp verify` 共 26 项，20 通过、6 项认证数据库测试未启用而跳过；`LeaveApproverDirectoryTest` 显式运行 2 项通过；`LeaveDatabaseIT` 显式运行 6 项通过、0 跳过，使用 `oa_auth_test`。UTC JVM 测试确认会话偏移 +08:00、申请时段往返、提交时间、任务创建时间及认证刷新。默认 verify 不运行这 6 项请假集成测试。

下面是隔离库真实 HTTP 测试（2026-11-06）的记录；ID、时间和 traceId 每次不同。预览的结果不是实际任务分配保证。

```http
POST /api/v1/leave-applications/preview
Content-Type: application/json
Authorization: Bearer <accessToken>

{"leaveType":"PERSONAL","startTime":"2048-10-22T16:00:00+08:00","endTime":"2048-10-25T16:00:00+08:00"}
```

```json
{"code":"OK","message":"成功","data":{"durationHours":72,"estimatedNodes":[{"nodeName":"一级审批","assigneeName":"技术部负责人"},{"nodeName":"二级审批","assigneeName":"总部负责人"}]},"traceId":"f6169079-ac2e-455c-b369-e80d81070988"}
```

```http
POST /api/v1/leave-applications
Content-Type: application/json
Authorization: Bearer <accessToken>

{"leaveType":"PERSONAL","startTime":"2048-10-22T16:00:00+08:00","endTime":"2048-10-25T16:00:00+08:00","reason":"integration fixture","requestId":"9c6fed53-dfd3-43c7-a808-da809a143434"}
```

```json
{"code":"OK","message":"成功","data":{"applicationId":"15","submittedAt":"2026-11-06T16:47:49.702+08:00"},"traceId":"7ecca802-f9ae-4154-b743-b628eec58381"}
```

`GET /api/v1/leave-applications?page=1&size=20` 仅查询本人；`GET /api/v1/approval-tasks?scope=todo&page=1&size=20` 仅查询实际指派给本人的任务。分页从 1 开始，默认 20，最大 100，按申请创建时间及申请 ID 倒序。真实测试的本人列表单条记录如下（列表外层另含 `page`、`size`、`total`、`records`）：

```json
{"applicationId":"15","businessType":"leave","leaveType":"PERSONAL","applicantId":"3","applicantName":"技术部员工","departmentName":"技术部","startTime":"2048-10-22T16:00+08:00","endTime":"2048-10-25T16:00+08:00","durationHours":72,"reason":"integration fixture","status":"PENDING","submittedAt":"2026-11-06T16:47:49.702+08:00","currentNode":{"nodeKey":"firstApproval","nodeName":"一级审批","assigneeName":"技术部负责人"},"allowedActions":[],"taskId":null,"taskCreatedAt":null}
```

对应的待办记录同样包含申请摘要，实际 `applicationId` 为 `15`、`taskId` 为 `bf0a9010-d9be-11f1-ba01-40c2bacfc81c`；本人申请列表不泄露可办理的任务 ID。本批没有办理与撤回能力，`allowedActions` 返回空数组。

| HTTP | code | 含义 |
| --- | --- | --- |
| 400 | `INVALID_ARGUMENT` | 参数无效；请假表单错误的 `data.fieldErrors` 按字段给出提示 |
| 400 | `START_TIME_IN_PAST` | 开始时间早于提交时服务器时间 |
| 401 | `UNAUTHENTICATED` | 认证无效 |
| 403 | `FORBIDDEN` | 权限不足 |
| 409 | `LEAVE_TIME_OVERLAP` | 时段已占用或历史状态无法确认 |
| 409 | `IDEMPOTENCY_KEY_REUSED` | 同一用户的同一 requestId 对应不同内容 |
| 422 | `APPROVER_UNAVAILABLE` | 无有效审批人或组织关系异常 |
| 422 | `APPLICANT_APPROVAL_UNSUPPORTED` | 总部负责人本人申请暂不支持 |
| 500 | `INTERNAL_ERROR` | 服务端错误；前端保留申请数据并提示用户 |

可用假别为 `PERSONAL`、`ANNUAL`、`SICK`、`COMPENSATORY`。同键同内容提交返回原回执；同一员工提交通过员工行锁串行化，重叠校验使用左闭右开区间。集成测试在隔离库创建了带 `fixture` 标识的模拟申请和流程，为避免删除数据而保留。
