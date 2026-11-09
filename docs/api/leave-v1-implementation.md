# 请假审批 V1 接口（第一批 + 第二批）

启用 `local,leave` Profile；需先在目标测试库审查并执行 `database/07_leave_flowable_v1.sql`，并准备与 Flowable 7.2.0 匹配的引擎表。应用不会自动建库或更新引擎表。隔离库 `oa_auth_test` 已执行该迁移，并在隔离测试中初始化引擎表；旧数据保留。迁移是一次性 MySQL DDL，不可盲目重跑，失败后检查列和索引。未关联流程的旧记录不在新列表中显示；它们的重叠时段保守阻止提交，不猜测历史状态，须单独完成历史数据核查。

业务和引擎使用同一数据源、事务管理器。流程定义按开发配置部署；后续办理、驳回和撤回实现必须在 Flowable 中写入 `leaveOutcome`（`APPROVED`、`REJECTED`、`WITHDRAWN`）后结束流程。已结束但缺少可识别结果的记录不在列表中猜测状态，时段保守占用。办理、撤回、已办和详情接口由第二批补齐，见下文「第二批」一节。

所有接口需要 Bearer；提交和预览需要 `leave.submit`，待办需要 `leave.decide` 且任务实际分配给当前员工。统一响应为 `code`、`message`、`data`、`traceId`；请假相关 BIGINT 和任务 ID 以字符串返回。请求时间为带 `+08:00` 的 ISO 8601 整点，时长为自然小时；部署需确保 JVM、JDBC 和数据库会话时间配置一致并校验北京时间。`requestId` 是规范小写 UUID，同一申请重试复用，表单变化或重新申请应使用新 UUID。

总部普通员工的部门负责人和总部负责人为同一人时，按员工身份去重，只产生一个预计节点和一个实际任务。负责人无效时拒绝，不回退到上级。`leave` Profile 将 MySQL Connector/J 连接时区及会话固定为 `+08:00`；请假时间以 `DATETIME` 的北京时间读取，任务创建时间按实际瞬时转换为 `+08:00`。

## 自动化验证

在 `backend` 下运行 `mvn -B -ntp verify`；默认包含常规单测与按条件启用的认证数据库 `*Test`，未设置 `OA_AUTH_IT=1` 时认证数据库测试会跳过。默认命令不包含 `LeaveDatabaseIT` 和 `FlowableSandboxIT`。审批人单测可单独运行 `mvn -B -ntp '-Dtest=LeaveApproverDirectoryTest' test`。

显式运行 `LeaveDatabaseIT` 需要进程环境变量 `OA_LEAVE_IT=1`、`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`、`OA_LEAVE_IT_EMP_PASSWORD`、`OA_LEAVE_IT_MANAGER_PASSWORD`、`OA_LEAVE_IT_DIRECTOR_PASSWORD`、`OA_LEAVE_IT_HQ_PASSWORD`；最后四个分别对应隔离库中的 E003、E002、E001、E005。只写变量名，不要把值写进脚本或日志。确认隔离库和数据归属后运行 `mvn -B -ntp '-Dtest=LeaveDatabaseIT' test`；模拟 UTC JVM 可额外设置 `OA_LEAVE_IT_EXPECT_UTC=1` 并传入 `-Duser.timezone=UTC`。测试会初始化缺少的 Flowable 表并保留部分 fixture 和会话，不删除已有数据。

该测试的提交与并发场景会产生持久 fixture；随机未来时间并不能保证永不与其他测试或人工数据冲突。建议后续使用专门获授权的独立测试库与唯一测试运行标记；清理只能针对确认归属的测试数据制定方案并经授权，不能清空或删除现有共享数据。当前测试代码固定 `oa_auth_test`，尚不支持每次自动切换新库。

2026-11-06 在基线提交 `3a39fc621a8f36f3f70a4679111322c8df064b15` 加第一、二批变更上验证：`mvn -B -ntp verify` 共 26 项，20 通过、6 项认证数据库测试未启用而跳过；`LeaveApproverDirectoryTest` 显式运行 2 项通过；`LeaveDatabaseIT` 显式运行 **10 项通过、0 跳过**，使用 `oa_auth_test`；其中「同意与撤回并发」用例单独复跑 4 次均稳定通过。UTC JVM 测试确认会话偏移 +08:00、申请时段往返、提交时间、任务创建时间及认证刷新。默认 verify 不运行这 10 项请假集成测试。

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

对应的待办记录同样包含申请摘要，实际 `applicationId` 为 `15`、`taskId` 为 `bf0a9010-d9be-11f1-ba01-40c2bacfc81c`；本人申请列表不泄露可办理的任务 ID。**本人申请列表的 `allowedActions` 固定为空数组**，撤回入口必须以详情返回值为准。

## 第二批：详情、办理、撤回、已办

第二批在第一批之上补齐四个接口，复用同一提交入口、同一流程定义与同一事务边界，不新增业务规则。

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/v1/leave-applications/{applicationId}` | 申请人、当前实际办理人、历史办理人、`ROLE_SYSTEM_ADMIN` | 返回 `application`、`currentNode`、`history`、`currentTask`、`allowedActions`；申请不存在返回 404，无查看权限返回 403 |
| `POST /api/v1/approval-tasks/{taskId}/complete` | 需 `leave.decide`，且必须是该任务当前实际办理人 | JSON `action` 取 `APPROVE` 或 `REJECT`，`comment` 见下；成功返回空 `data`，客户端须重新读取列表与详情 |
| `POST /api/v1/leave-applications/{applicationId}/withdraw` | 需 `leave.withdraw`，且必须是申请人 | 空请求体；流程结束前可撤回，**包含二级待办期间** |
| `GET /api/v1/approval-tasks?scope=done` | 登录员工 | 返回申请摘要，另含 `taskId`、`action`、`handledAt`、`comment` |

- **意见规则**：长度按 Unicode 码点计，同意与驳回上限均为 **500**；同意可留空，**驳回必填且不能全为空白**。违反时返回 400 `INVALID_ARGUMENT`，并在 `data.fieldErrors.comment` 给出字段级提示。`action` 只接受 `APPROVE`、`REJECT`。
- **状态来源**：驳回与撤回分别写入 `leaveOutcome=REJECTED/WITHDRAWN` 后结束引擎实例；同意在末节点写入 `APPROVED`。`status` 仍由引擎结果派生，未另建状态机。`history` 由提交记录与独立追加表 `oa_leave_event` 合并后按时间与稳定次序返回。
- **`allowedActions` 由服务端实时计算**：仅当前实际办理人可得 `APPROVE`/`REJECT`；仅申请人在流程未结束时可 `WITHDRAW`。`currentTask` 仅对当前实际办理人非空，其他查看者（含管理员与历史办理人）为 `null`。
- **冲突语义**：同一任务只能成功办理一次；重复办理，或任务已随撤回/驳回结束，返回 409 `TASK_ALREADY_PROCESSED`。撤回时流程已结束返回 409 `APPLICATION_STATE_CHANGED`。非实际办理人返回 403，且不产生任何业务或引擎写入。
- **办理与撤回并发**：两个请求在 `oa_leave_application` 行锁上串行化，只有一个成功、另一个返回 409。办理侧在取得行锁后使用**锁定读**复查任务，避免读到本事务快照中的旧任务后继续写引擎（该场景此前会以 500 结束）。

隔离库真实 HTTP 记录（2026-11-06，ID 每次不同）：提交 72 小时后 `currentNode.nodeKey=firstApproval`、申请人详情 `allowedActions=[WITHDRAW]`、`currentTask=null`；办理人详情 `allowedActions=[APPROVE,REJECT]` 且 `currentTask.nodeKey=firstApproval`；一级同意后 `currentNode.nodeKey=secondApproval`；同任务再次办理返回 409 `TASK_ALREADY_PROCESSED`；空白驳回 400、501 码点驳回 400、合法驳回 200 且终态 `REJECTED`（历史 3 条）；二级待办期间撤回 200 且终态 `WITHDRAWN`（历史 3 条），重复撤回 409 `APPLICATION_STATE_CHANGED`；非申请人撤回 403；已办列表按办理人返回 `action`、`handledAt`、`comment`。

| HTTP | code | 含义 |
| --- | --- | --- |
| 400 | `INVALID_ARGUMENT` | 参数无效；请假表单错误的 `data.fieldErrors` 按字段给出提示 |
| 400 | `START_TIME_IN_PAST` | 开始时间早于提交时服务器时间 |
| 401 | `UNAUTHENTICATED` | 认证无效 |
| 403 | `FORBIDDEN` | 权限不足 |
| 409 | `LEAVE_TIME_OVERLAP` | 时段已占用或历史状态无法确认 |
| 409 | `IDEMPOTENCY_KEY_REUSED` | 同一用户的同一 requestId 对应不同内容 |
| 409 | `TASK_ALREADY_PROCESSED` | 任务已被办理，或已随撤回/驳回结束 |
| 409 | `APPLICATION_STATE_CHANGED` | 撤回时流程已结束 |
| 422 | `APPROVER_UNAVAILABLE` | 无有效审批人或组织关系异常 |
| 422 | `APPLICANT_APPROVAL_UNSUPPORTED` | 总部负责人本人申请暂不支持 |
| 500 | `INTERNAL_ERROR` | 服务端错误；前端保留申请数据并提示用户 |

可用假别为 `PERSONAL`、`ANNUAL`、`SICK`、`COMPENSATORY`。同键同内容提交返回原回执；同一员工提交通过员工行锁串行化，重叠校验使用左闭右开区间。集成测试在隔离库创建了带 `fixture` 标识的模拟申请和流程，为避免删除数据而保留。
