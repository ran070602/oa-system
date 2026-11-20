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

部署前手工执行 [20_work_collaboration.sql](../../database/20_work_collaboration.sql) 一次，依赖 18 的直属负责人字段。只创建三张表，不补写既有业务记录；组织未维护直属负责人时，不开放跨员工指派和团队日报读取。审批待办聚合、日程、日报转任务和提醒未纳入本批。

Apifox 验收：准备直属负责人、下属和无关员工三个隔离账号。下属建日报，负责人在提交前查不到、提交后可查，无关员工仍查不到；负责人向下属派任务，下属完成后两人都可查，无关员工仍查不到。

数据库回归测试限定在 `127.0.0.1:33359/oa_collaboration_test`，会插入合成记录。使用一次性 MySQL，准备 01（在临时副本中改库名）、05、06、15、18、20。设置进程变量 `OA_COLLAB_IT=1`、`OA_COLLAB_IT_USERNAME` 和 `OA_COLLAB_IT_PASSWORD`，从后端目录执行 `mvn -B -ntp '-Dtest=CollaborationDatabaseIT' test`。
