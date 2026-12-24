# OA System PC 前端

## 技术栈

Vue 3.5 + TypeScript 6 + Vite 8 + Vue Router 4 + Pinia 4；UI 统一 **Ant Design Vue 4.2.6**
（图标 `@ant-design/icons-vue` 7.0.1），存量页面仍使用 Element Plus，两套库处于共存期
（细节见 [`../docs/frontend/ant-design-vue.md`](../docs/frontend/ant-design-vue.md)）；
另有 Axios 1.21、Vitest 5 与 Playwright 1.64。

## 目录职责

- `src/api`：真实 HTTP 请求、`ApiResponse<T>` 解包与认证恢复；按业务分为 `auth` / `organization` / `leave` / `travel` / `expense`（普通费用报销，`/v1/expense-applications`，与差旅报销是两套端点）/ `staff-application`（人事类：加班、转正、离职）/ `collaboration`（工作日报、协作任务）/ `personal-work`（我的待办、我的日程）/ `notifications` / `im` + `imSocket`（即时通讯的 HTTP 与 WebSocket）/ `search`（全局搜索）/ `approval-operations`（通用审批扩展动作：转办 / 前加签 / 后加签 / 回退）。
- `src/stores`：Pinia 应用状态（`auth` 登录会话、`im` 即时通讯、`notifications` 通知中心）。Access Token 和当前用户只保存在页面运行内存中。
- `src/router`：路由、登录守卫、角色访问和导航配置。组根路径有重定向：`/approvals` → `/approvals/todo`，`/collab` → `/collab/reports`（这样三个审批工作台与四个任务协同子页都能命中侧栏选中态）。
- `src/layouts`：登录后的侧栏、顶栏与内容框架（`AppLayout.vue`，已迁移到 Ant Design Vue）；侧栏「即时通讯」「通知中心」的未读指示器在这里由对应 store 的未读数渲染成一个**不带数字的小圆点**，条数改挂在 `title` / `aria-label` 上（`AppLayout.vue:80`、`:212-218`），顶栏搜索框由 `src/components/OaGlobalSearch.vue` 渲染（`AppLayout.vue:243`）。
- `src/views`：登录与登录态恢复、工作台、审批中心（待我审批 / 我的申请 / 我已审批三个真实路由共用 `approval/ApprovalCenterView.vue`，按请假 / 出差 / 差旅报销 / 费用报销 / 加班 / 转正 / 离职**七个来源**分派取数与办理；「更多操作」下拉里有转办 / 前加签 / 后加签 / 回退四个扩展动作）、发起申请（七个类型都已是真实表单页，`/apply/:type` 只兜白名单以外的未知类型）、组织通讯录（`contacts/`，支持全局搜索的 `?employee=` 深链）、全局搜索结果页（`search/`，`/search`，关键词 / 类型 / 页码都在 query 上）、任务协同（`collaboration/`，四个真实路由 `/collab/reports` 工作日报、`/collab/tasks` 协作任务、`/collab/todos` 我的待办、`/collab/schedules` 我的日程）、通知中心（`notifications/`，`/notifications`）、即时通讯（`im/`，`/im/:conversationId?`，深链与列表页共用一个组件）、组织架构（仅 `SYSTEM_ADMIN`）、个人中心和错误页。
- `src/types`：前后端共享概念在前端的 TypeScript 类型（含 `collaboration.ts`、`personal-work.ts`、`notification.ts`、`im.ts`、`search.ts`、`staff-application.ts`、`expense.ts`（普通费用报销）、`approval-operation.ts`（通用审批扩展动作））。
- `src/utils`：运行时配置（API 基地址，`runtime.ts`）、跨标签页登录同步（`auth-sync.ts`）、审批列表/详情的归并（`approval-merge.ts`，覆盖七类来源）、七来源取数与归并的共用入口（`approval-sources.ts`，审批中心与工作台「待办事项」共用）、通用审批扩展动作的文案 / 校验 / 错误分类（`approval-operation.ts`）、普通费用报销的金额与字段校验及错误分类（`expense.ts`）、任务协同与日程的日期窗口/展示映射（`collaboration.ts`）、即时通讯的序号比较与消息合并（`im.ts`）、通知时间格式化（`notification.ts`）、全局搜索的关键词归一化与按类型跳转（`search.ts`）、请假与出差的展示映射、人事类（加班 / 转正 / 离职）的本地校验、载荷组装与错误分类（`staff-application.ts`），以及个人中心的展示取值与改密校验（`profile.ts`）。
- `tests`：Vitest 单元测试（`tests/*.spec.ts`，当前 22 个）、Edge 浏览器交互测试（`tests/e2e`）、生产构建用例（`tests/production`）与真实后端回归（`tests/real`）。`npm.cmd test` 只跑单元测试，`vite.config.ts` 的 `test.exclude` 排除了后三个目录。

## 启动

前端只调用真实后端接口，**本地登录必须先把后端起起来**，并准备好可用的员工账号。

```powershell
# 先启动后端（默认 8080），见 backend/README.md；然后在 frontend 目录执行：
npm.cmd install
npm.cmd run dev
```

Vite 会在终端显示浏览器地址。开发代理把 `/api` 转发至 `http://127.0.0.1:8080`，
可用 `OA_API_PROXY_TARGET` 覆盖。后端未启动时，登录页会提示「无法连接服务器，请检查网络后重试」。

## 开发登录

仓库不再提供运行时 Mock 模式，也没有可切换的模式开关与快捷账号：登录、刷新会话、退出、
当前用户查询、组织与通讯录、请假与审批任务、出差与差旅报销、费用报销、人事类申请（加班 / 转正 / 离职）、
通用审批扩展动作（转办 / 加签 / 回退）、
任务协同、我的待办与日程、通知中心、即时通讯、全局搜索都直接请求 `/api/v1/*`（端点清单见下一节）。

浏览器用例不依赖后端：它们在测试文件里用 `page.route()` 扮演认证与业务接口，
替身只存在于 `tests/` 下，产品代码里没有任何 Mock 分支。真实后端联调与
Cookie / 会话刷新回归见 `tests/real/README.md`。

## 接口与认证约定

登录、会话与身份查询（`src/api/auth.ts`）：

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/profile`（本人资料）、`POST /api/v1/auth/password`（修改密码，成功后服务端撤销该账号全部会话）

组织与通讯录（`src/api/organization.ts`）：

- `GET /api/v1/departments/tree`
- `GET /api/v1/employees`、`GET /api/v1/employees/{id}`
- `GET /api/v1/contacts`、`GET /api/v1/contacts/{id}`

请假与审批任务（`src/api/leave.ts`）：

- `POST /api/v1/leave-applications`（提交）、`POST /api/v1/leave-applications/preview`（预计审批路径，API 层保留该契约函数，申请页自 2026-11-24 起不再调用）
- `GET /api/v1/leave-applications`（我的申请）、`GET /api/v1/leave-applications/{id}`（详情）
- `GET /api/v1/approval-tasks?scope=todo|done`（待我审批 / 我已审批）
- `POST /api/v1/approval-tasks/{taskId}/complete`（办理）、`POST /api/v1/leave-applications/{id}/withdraw`（撤回）

出差与差旅报销（`src/api/travel.ts`）：

- `POST|GET /api/v1/business-trips`，及其 `/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw`
- `POST|GET /api/v1/travel-expense-drafts`，及其 `/{id}/attachments`（附件列表与上传）、`/attachments/{id}`（附件下载）
- `POST|GET /api/v1/travel-expenses`，及其 `/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw`

人事类申请（`src/api/staff-application.ts`，契约见 [`../docs/api/staff-applications-v1.md`](../docs/api/staff-applications-v1.md)）：

- 三类共用前缀 `/api/v1/staff-applications/{type}`，`type` ∈ `overtime` | `regularization` | `resignation`
- `POST /api/v1/staff-applications/{type}`（提交）、`POST /api/v1/staff-applications/{type}/preview`（预计审批路径与时长，只读；API 层保留，申请页不再调用）
- `GET /api/v1/staff-applications/{type}`（我的申请）、`.../{type}/todo`（待我处理）、`.../{type}/done`（我已审批）、`.../{type}/{applicationId}`（详情）
- `POST /api/v1/staff-applications/{type}/tasks/{taskId}/complete`（办理）、`POST /api/v1/staff-applications/{type}/{applicationId}/withdraw`（撤回）

费用报销（`src/api/expense.ts`，**与差旅报销是两套端点与数据表**，契约见 [`../docs/api/approval-operations-implementation.md`](../docs/api/approval-operations-implementation.md) 的「## 费用报销」）：

- 前缀 `/api/v1/expense-applications`：`POST`（提交，需要服务端幂等键 `requestId`）、`POST /preview`（预计审批路径，API 层保留、申请页不调用）
- `GET`（本人申请）、`GET /todo`（待我处理）、`GET /done`（我已审批）、`GET /{id}`（详情）
- `POST /tasks/{taskId}/complete`（办理）、`POST /{id}/withdraw`（撤回）

通用审批扩展动作（`src/api/approval-operations.ts`，契约同上「## 独立可选操作」）：

- 前缀 `/api/v1/approval-operations/{businessType}/tasks/{taskId}`，`businessType` 取七类业务之一
- `GET /candidates?action=`（转办 / 前加签 / 后加签的候选人，服务端分页，`size` 默认 20、上限 100）
- `POST /transfer`（转办）、`POST /add-sign`（`position` = `BEFORE` / `AFTER`）、`POST /return-previous`（回退）
- 这三个 POST 成功只返回 `data=null`、**不回传新状态**；调用方必须重新读取列表与详情（每次操作都会换成新 `taskId`，沿用旧值会 409）

任务协同与个人工作（`src/api/collaboration.ts`、`src/api/personal-work.ts`，契约见 `docs/api/work-collaboration-v1.md`）：

- 工作日报：`GET|POST /api/v1/daily-reports`、`GET|PUT /api/v1/daily-reports/{id}`、`POST /api/v1/daily-reports/{id}/submit`
- 协作任务：`GET|POST /api/v1/work-tasks`、`GET /api/v1/work-tasks/{id}`、`POST /api/v1/work-tasks/{id}/status`
- 我的待办：`GET /api/v1/my-todos`（只读聚合，处理操作仍回到各来源业务接口）
- 我的日程：`GET|POST /api/v1/schedules`、`GET /api/v1/schedules/task-deadlines`、`GET /api/v1/schedules/{id}`、`PUT /api/v1/schedules/{id}`、`POST /api/v1/schedules/{id}/cancel`

通知中心（`src/api/notifications.ts`，契约见 `docs/api/notification-center-v1.md`）：

- `GET /api/v1/notifications`、`GET /api/v1/notifications/unread-count`
- `POST /api/v1/notifications/{id}/read`、`POST /api/v1/notifications/read-all`
- 本批没有实时推送：列表与未读数由页面进入、已读操作后与切页时重新请求

即时通讯（`src/api/im.ts`、`src/api/imSocket.ts`，契约见 `docs/api/im-v1.md`）：

- `POST /api/v1/im/conversations/direct`（创建或复用单聊）、`GET /api/v1/im/conversations`、`GET /api/v1/im/unread`
- `GET|POST /api/v1/im/conversations/{id}/messages`、`POST /api/v1/im/conversations/{id}/read`、`POST /api/v1/im/messages/{id}/recall`
- WebSocket 走**同源** `/api/v1/im/ws`：dev 由 Vite 的 `/api` 代理（`ws: true`）转发 Upgrade，生产由同源网关承担；连接建立后 5 秒内必须发一帧文本，内容是当前 Access Token（**Token 不进 URL**），服务端只推 `READY` / `CHANGED` 无载荷提示，数据仍回源头查询

全局搜索（`src/api/search.ts`，契约见 [`../docs/api/global-search-v1.md`](../docs/api/global-search-v1.md)）：

- `GET /api/v1/search?q=&type=&page=&size=`：`q` 去首尾空白后必填且最长 80 字、`type` 省略即全部类型、`size` 默认 20 且上限 50（所以结果页分页器不提供 100/页）
- 顶栏 `OaGlobalSearch.vue` 输入即搜（防抖 300ms、下拉预览 8 条、Ctrl/⌘+K 聚焦），回车或「查看全部」进 `/search` 结果页；结果页的 `q` / `type` / `page` 都在 URL 上，刷新与前进后退可复现
- 按类型深链（`src/utils/search.ts:67`）：员工 → `/contacts?employee=<id>`、任务 → `/collab/tasks?task=<id>`；日程与通知只回各自模块页（没有按 id 的深链），且搜索**不会**把通知标记已读

Axios 会统一添加 Bearer Token、10 秒超时，并把 `ApiResponse<T>` 解包。认证请求携带 HttpOnly Refresh Cookie；前端路由和菜单只改善使用体验，后端仍须对每个业务接口做身份和权限校验。

后端已实现上述认证、组织、通讯录、请假、出差、差旅报销、费用报销、人事类申请（加班 / 转正 / 离职）、通用审批扩展动作、个人中心、任务协同、通知中心、即时通讯与全局搜索接口（`EmployeeLoginController`、`OrganizationController`、`ContactDirectoryController`、`LeaveApplicationController`、`LeaveQueryController`、`BusinessTripController`、`TravelExpenseDraftController`、`TravelExpenseController`、`ExpenseController`、`StaffApplicationController`、`ApprovalOperationsController`、`CollaborationController`、`PersonalWorkController`、`NotificationController`、`ImController`、`GlobalSearchController`）；本机联调步骤见 `docs/testing/auth-runtime-review.md`。七类业务（请假 / 出差 / 差旅报销 / 费用报销 / 加班 / 转正 / 离职）的审批路径均由服务端按 2026-11 规则解析（[七类业务审批规则](../docs/production/approval-routing-rules-2026-11.md)），**前端不写死审批层级**：申请页自 2026-11-24 起**不再展示「预计审批路径」、也不再请求各业务的 `preview` 端点**（提交 `0a3a032`），`src/api/**` 的 preview 函数作为契约保留；提交后服务端解析出的路径与当前节点在审批中心按接口返回值展示。审批动作**只由服务端 `allowedActions` 驱动**，前端不按状态或业务推断：底栏的同意 / 驳回 / 撤回之外，转办 / 前加签 / 后加签 / 回退收在「更多操作」下拉里，四个动作各有独立端点（`src/api/approval-operations.ts`），成功后必须重读列表与详情（旧 `taskId` 会 409）。`APPROVER_UNAVAILABLE` 与 `APPLICANT_APPROVAL_UNSUPPORTED` 两个 422 在 `src/utils/leave.ts:331`、`src/utils/travel.ts:340` 单独分类，人事三类走 `src/utils/staff-application.ts:321` 的 `classifyStaffError`，费用报销走 `src/utils/expense.ts` 的 `classifyExpenseError`，扩展动作走 `src/utils/approval-operation.ts:185` 的 `classifyOperationError`（含结果未知的 `AUTH_RETRY_REQUIRED`），都优先回显服务端原话。前端不调用 `/api/dev/flowable/**`（该前缀与两级审批测试流程只用于技术验证）。**待核实**：协作任务的负责人候选 `GET /api/v1/work-tasks/assignees`（`src/api/collaboration.ts:77`，供 `WorkTaskCreateModal.vue` 使用）在 `docs/api/work-collaboration-v1.md` 与当前后端 `CollaborationController` 中都找不到对应映射，联调前需确认。接口未接通时页面不摆演示数据：审批中心与各申请页显示「接口尚未接通」，工作台只有「考勤信息」仍是演示数据（页顶 `OaDemoNotice` 的文案已收窄到只说这一块，「待办事项」与「我的消息」都是真实接口），个人中心在资料接口失败、无权限或会话失效时如实说明状态而不编造资料。

## 登录态恢复

Access Token 和 `/auth/me` 返回的当前用户仅保存在 JavaScript 内存，不写入 localStorage 或 sessionStorage。页面刷新后，路由守卫先调用 `POST /api/v1/auth/refresh`，浏览器自动携带后端设置的 HttpOnly Cookie；换取新 Access Token 后再调用 `GET /api/v1/auth/me` 恢复身份和权限。登录、刷新和退出请求按后端来源校验契约发送 `X-OA-CSRF: 1`，`Origin` 由浏览器生成；refresh 使用 Web Locks 在同一浏览器的多个标签页间串行执行。

- Refresh 返回 401 时按会话失效处理并进入登录页。
- 断网或 5xx 时进入可重试的恢复错误页，不冒充“已退出”。
- 多个普通 GET 请求同时遇到 401 时共享同一个 Refresh 请求，并各自最多重试一次。
- POST、PUT、PATCH、DELETE 等写请求不会自动重放，避免业务结果不明确时重复写入。
- `POST /api/v1/auth/logout` 成功后才清除内存状态，并通过 BroadcastChannel 通知同源标签页退出。
- Logout 网络失败时保留当前页面状态并提示“服务端退出未确认”。

当前后端工作树约定 Refresh Cookie 为 `oa_refresh`（HttpOnly、SameSite=Strict、Path=/api/v1/auth，生产默认 Secure），认证 POST 使用 `X-OA-CSRF: 1` 并校验精确 Origin；后端合并或契约调整后需要再次核对。

## 测试与构建

```powershell
npm.cmd run typecheck       # vue-tsc --noEmit（只做类型检查，不产出）
npm.cmd test                # Vitest 单元测试，不需要后端
npm.cmd run build           # = npm run typecheck && vite build
npm.cmd run test:browser    # Playwright（Edge），替身由 tests/e2e 提供
npm.cmd run test:production # Playwright（Edge）跑 `vite preview` 的生产构建
```

浏览器测试使用本机 Microsoft Edge（`channel: 'msedge'`）。真实后端与 Cookie / 会话刷新的
回归用例在 `tests/real`，不在上面这些脚本里，需按 `tests/real/README.md` 单独运行。
