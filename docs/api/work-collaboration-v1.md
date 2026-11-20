# 任务协同后端 V1：日报与协作任务

使用 Bearer Access Token，员工身份从服务端会话解析。响应沿用 `ApiResponse`；成功为 HTTP 200，业务 ID 在响应中为字符串。列表使用 `page`（默认 1）、`size`（默认 20，上限 100），返回 `page,size,total,records`。日期为 YYYY-MM-DD，响应中的创建和提交时间是北京时间的本地日期时间，不带偏移。

| 方法与地址 | 请求与权限 |
| --- | --- |
| GET /api/v1/daily-reports | `scope=MINE`（默认）查本人，`TEAM` 查当前直属下属已提交的日报。按日报日期、ID 倒序。 |
| GET /api/v1/daily-reports/{id} | 本人或当前直属负责人可查；草稿仅本人可查。调岗后按当前汇报关系授权。 |
| POST /api/v1/daily-reports | 如 `{"reportDate":"2026-11-20","completed":"完成接口联调","nextPlan":"复查测试用例","blockers":""}`。创建草稿，允许补写历史日期，不接受未来日期。每人每天一份。 |
| PUT /api/v1/daily-reports/{id} | 本人保存草稿，传 `revision,completed,nextPlan,blockers`。三个内容字段各最多 4000 字符，省略表示清空。 |
| POST /api/v1/daily-reports/{id}/submit | 本人提交，传 `{"revision":0}`（以最新返回值为准）。今日完成不能为空，提交后只读；不进入审批。 |
| GET /api/v1/work-tasks | `scope=ASSIGNED`（默认）查分配给我，`CREATED` 查我发起的；按 ID 倒序。 |
| GET /api/v1/work-tasks/{id} | 发起人和负责人可读。 |
| POST /api/v1/work-tasks | 如 `{"assigneeId":"3","title":"检查测试账号权限","description":"复核部门访问范围","dueDate":"2026-11-24"}`。只可派给本人或启用账号的在职直属下属；标题必填，最多 160 字符，描述最多 4000 字符，截止日期可省略。 |
| POST /api/v1/work-tasks/{id}/status | 如 `{"status":"COMPLETED"}`。负责人可把 OPEN 改为 IN_PROGRESS 或 COMPLETED，把 IN_PROGRESS 改为 COMPLETED；发起人可取消未完成的任务。完成和取消后不可再变更。 |

日报返回 `id,authorId,authorName,reportDate,completed,nextPlan,blockers,submittedAt,revision`。草稿的 `submittedAt` 为 null；每次保存或提交使 `revision` 加一。任务返回 `id,creatorId,assigneeId,assigneeName,title,description,dueDate,status,createdAt`，创建和状态变更均记录操作者及时间。

错误：400 `INVALID_ARGUMENT`（参数无效），401 `UNAUTHENTICATED`（未登录），403 `FORBIDDEN`（不可指派或没有状态操作权），404 `NOT_FOUND`（明细不存在或对当前员工不可见），409 `CONFLICT`（重复日报、版本过期、已提交或任务状态冲突）。

部署前手工执行 [20_work_collaboration.sql](../../database/20_work_collaboration.sql) 一次，依赖 18 的直属负责人字段。只创建三张表，不补写既有业务记录；组织未维护直属负责人时，不开放跨员工指派和团队日报读取。日报转任务和提醒暂未实现。

## 我的待办与日程

| 方法与地址 | 参数与行为 |
| --- | --- |
| GET /api/v1/my-todos | `scope=ALL`（默认）、`WORK` 或 `APPROVAL`。仅当前员工被指派的未完成任务；审批另外需要 `leave.decide`，无此权限时审批范围为空。按来源、数值业务 ID 倒序、任务 ID 倒序分页。 |
| GET /api/v1/schedules | 必传 `from`、`to` 日期，北京时间，左闭右开，最长 93 天。返回与窗口有交集的未取消日程，按开始时间和 ID 升序。 |
| GET /api/v1/schedules/task-deadlines | 日期参数同上。返回分配给本人的未完成任务截止日标记：`taskId,title,dueDate,status`，按日期和 ID 升序。 |
| GET /api/v1/schedules/{id} | 查本人日程，包含已取消的记录。 |
| POST /api/v1/schedules | 如 `{"title":"写测试报告","description":"","startAt":"2026-11-23T14:00:00+08:00","endAt":"2026-11-23T15:00:00+08:00"}`。 |
| PUT /api/v1/schedules/{id} | 传创建字段与最新 `revision`，更新本人未取消的日程。 |
| POST /api/v1/schedules/{id}/cancel | 传最新 `revision`，保留记录并从日历移除。 |

待办记录返回 `source,id,taskId,title,applicantName,status,dueDate`；来源为 `WORK_TASK`、`LEAVE`、`BUSINESS_TRIP`、`TRAVEL_EXPENSE`。审批条目的 `id` 是业务申请 ID，`taskId` 是 Flowable 任务 ID；协作任务两者相同。待办只读，处理操作仍调用各来源的原接口。

接入约定：工作台可按 `WORK` 和 `APPROVAL` 分开读取；页面刷新或原业务办理成功后，重新请求对应范围。前端使用 `source + taskId` 作为列表标识，按 `source` 选择业务详情，不能把审批的 `taskId` 当成申请 ID。测试用的 `auth-only` 配置没有审批引擎，仅返回协作待办。

日程返回 `id,title,description,startAt,endAt,cancelledAt,revision`，时间输出统一为 `+08:00`。标题最多 160 字符，描述最多 4000 字符。结束时间须晚于开始时间，允许个人日程重叠。非法日期或时间返回 400，其他员工的日程返回 404；版本过期或已取消返回 409。列表沿用前述分页。共享、邀请、重复及提醒暂不提供。

日历应对同一个日期窗口分别请求日程和任务截止日，两者各自分页。查询 11 月时，传 `from=2026-11-01&to=2026-12-01`，跨月日程只要与窗口相交就会返回。编辑或取消请使用该条记录最新的 `revision`；收到 409 时重新查询，不自动覆盖。取消后详情仍可读，但日历列表不再出现。

## 数据库设计

| 数据来源 | 结构与用途 |
| --- | --- |
| `oa_daily_report` | 员工和日期唯一；`submitted_at` 区分草稿与已提交，`revision` 防止旧草稿覆盖。 |
| `oa_work_task`、`oa_work_task_event` | 任务关联发起人与负责人，任务表保存当前状态和截止日期，事件表保存状态变更记录。 |
| `oa_personal_schedule` | 新增表。以 `owner_id` 关联员工，保存标题、描述、开始和结束、取消时间及版本。区间有数据库约束；`(owner_id,cancelled_at,start_at,id)` 支持日历范围检索。时间按北京时间存为 `DATETIME(3)`。 |
| 我的待办、截止日标记 | 无独立表。协作待办和截止日实时读取任务表；审批待办从 Flowable 当前任务关联原业务单。截止日不占用日程时间。 |

在 20 后执行 [21_personal_schedule.sql](../../database/21_personal_schedule.sql) 一次，再启用新接口。仅新增日程表，无历史数据回填。

数据库回归测试限定在 `127.0.0.1:33360/oa_collaboration_test`，会插入合成记录并初始化测试专用 Flowable 表。使用一次性 MySQL，准备 01（在临时副本中改库名）、05、06、07、09、11、13、15、18、20、21。设置进程变量 `OA_COLLAB_IT=1`、`OA_COLLAB_IT_USERNAME` 和 `OA_COLLAB_IT_PASSWORD`，从后端目录执行 `mvn -B -ntp '-Dtest=CollaborationDatabaseIT' test`。
