# 请假审批 V1 —— 前端现状盘点与接口字段需求

> 状态：**契约确认前的准备件，不是实现**。本文只做盘点与需求整理，不含任何业务实现。
> 依据：`docs/production/OA-产品设计总纲.md` v0.5、`docs/production/请假审批V1协作任务草案.md`。
> 本批前端**只读**：未改动任何代码，现有演示标识全部保留。

> ## 后续更新（本文是历史快照，下面这些「当前状态」已经变化）
>
> 本文写作于请假审批 V1 契约确认之前，**保留历史属性，不逐节改写**。核对当前代码后的差异如下，
> 与下文冲突时以这里和代码为准：
>
> - `/apply/leave` 已实现为 `src/views/apply/LeaveApplyView.vue`（`src/router/index.ts:29`），
>   不再是空壳页；`/apply/business-trip`（`TripApplyView.vue`，`src/router/index.ts:32`）、
>   `/apply/travel-expense`（`TravelExpenseApplyView.vue`，`src/router/index.ts:33`）、
>   `/apply/expense`（`ExpenseApplyView.vue`，`src/router/index.ts:41`）同样已实现。
>   空壳页 `ApplyStubView.vue` 现在只服务白名单以外的未知类型（`/apply/:type`，`src/router/index.ts:42`）。
> - 入口白名单 `src/views/apply/apply-catalog.ts` 已改为按业务分组并新增 `available` 标记
>   （当前的 `available: true` 位于 `apply-catalog.ts:77`、`:85`、`:99`、`:113`、`:121`、`:129`、`:137`）：
>   七类业务**全部** `available: true`，入口页已没有「开发中」卡片 —— 标签只在 `!entry.available`
>   时渲染（`ApplyCenterView.vue:47`）。
> - 审批中心三个工作台已接**真实接口**：请假、出差、差旅报销、费用报销、加班、转正、离职**七个来源**
>   各自取数、独立失败、按业务归并（取数与归并统一在 `src/utils/approval-sources.ts`，
>   `ApprovalCenterView.vue:144-171` 调用它；七类共用的错误分派见 `ApprovalCenterView.vue:390`）。
>   本文 §1.2 所说的 `ApprovalCenterView.vue` 里的 `demoRows` 与 `<OaDemoNotice>` 已不存在于审批中心。
> - §1.3 的视图模型已迁到 `src/utils/approval-merge.ts`（归一函数现分布在 `:186`、`:219`、`:251`、
>   `:260`、`:289`、`:310`、`:337`、`:373`、`:410`、`:439`），下文引用的
>   `ApprovalCenterView.vue:51-129` 行号已失效。
> - 状态文案现在分两套：审批中心仍用 `approvalStatusOf`，请假页面用 `leaveV1StatusOf` /
>   `leaveV1StatusMeta`（`src/theme/approval-status.ts:153-218`）。
> - 后端已实现请假的提交/预览/查询/详情/办理/撤回端点
>   （`backend/src/main/java/com/yuma/oa/modules/leave/interfaces/LeaveApplicationController.java:24-25`、
>   `LeaveQueryController.java:30-67`）；`src/api/leave.ts:13` 顶部「全部 404」的注释与当前后端
>   不一致（属源码注释问题，本文只作记录，未改动源码）。
> - 与本文写作时相比已变化的两处：
>   工作台**只剩「考勤信息」是演示数据**（打卡与排班接口尚未提供），快捷入口、待办与消息都是真实数据
>   （待办来自七来源归并），页顶 `OaDemoNotice` 的文案已收窄到只说明考勤
>   （`DashboardView.vue:11-19`、`:274`）；
>   个人中心已接后端资料接口 —— `ProfileView.vue:62` 调 `authApi.getProfile`
>   （`GET /api/v1/auth/profile`，`EmployeeLoginController.java:87`），`:155` 调
>   `authApi.changePassword`（`POST /api/v1/auth/password`，`EmployeeLoginController.java:94`），
>   本文 §1.2 关于个人中心「接口尚未提供」的标识已不适用。
> - 仍与本文一致的部分：通讯录走真实接口（`src/api/organization.ts:34-40`）。
> - **审批路径已由 2026-11 规则定稿**（[`../production/approval-routing-rules-2026-11.md`](../production/approval-routing-rules-2026-11.md)
>   为准，后端接入说明见 [`../api/approval-routing-rules-2026-11.md`](../api/approval-routing-rules-2026-11.md)，
>   提交 `0460c80`）：请假与加班固定一级、时长不参与分级，报销为「直属负责人 → 财务复核」，服务端
>   `ApproverDirectory.resolveApprovers(申请人, 审批类型)` 统一解析。本文 §2.1「时长、审批层级、审批人
>   必须由服务端裁定」仍然成立，§4 缺口 1/2 已不再是「未定」；§5.1 的「E002 一级审批 / E001 二级审批」
>   是旧验证链路的账号口径，只作历史记录。
> - 前端已按该规则去掉写死的层级口径，并单独分类两个新 422（提交 `834f671`）：
>   `APPROVER_UNAVAILABLE`（必要审批人缺失/失效/缺少办理权限）、
>   `APPLICANT_APPROVAL_UNSUPPORTED`（总部负责人本人申请），实现见
>   `src/utils/leave.ts:331`、`src/utils/travel.ts:340`，详情优先回显服务端原话；
>   人事三类的对应分类器是 `src/utils/staff-application.ts:321` 的 `classifyStaffError`。
>   §4 缺口 10「错误码枚举」据此新增这两条已确定项。
> - 全局搜索前端入口已落地（提交 `cc1f2d8`）：顶栏 `src/components/OaGlobalSearch.vue` +
>   结果页 `/search`（`src/views/search/SearchResultsView.vue`，`src/router/index.ts:48`），
>   按类型深链见 `src/utils/search.ts:67`；本文属请假审批专项，搜索不改变本节其余结论。
> - **人事三类（加班 / 转正 / 离职）已接入**（提交 `4989b36`，后端提交 `ff95bd8`）：路由
>   `/apply/overtime`、`/apply/regularization`、`/apply/resignation`（`src/router/index.ts:36-38`），
>   页面 `src/views/apply/{OvertimeApplyView,RegularizationApplyView,ResignationApplyView}.vue`，
>   API / 类型 / 工具层各一份（`src/api/staff-application.ts`、`src/types/staff-application.ts`、
>   `src/utils/staff-application.ts`，契约见
>   [`../api/staff-applications-v1.md`](../api/staff-applications-v1.md)），
>   审批中心已按业务分派到七个来源；§1.1 表里「其余类型仍是空壳页」**已全部不成立** ——
>   最后一个未接入的费用报销也已在提交 `05b0433` 落地（`ExpenseApplyView.vue`、`src/api/expense.ts`，
>   与差旅报销是两套端点）。
> - **费用报销与通用审批扩展动作已接入**（提交 `05b0433`、`efe0b84`）：`/apply/expense`
>   走 `POST /api/v1/expense-applications`；审批中心「更多操作」下拉里是转办 / 前加签 / 后加签 / 回退
>   四个**独立端点**（`src/api/approval-operations.ts`、`views/approval/ApprovalOperationModal.vue`），
>   按钮只由服务端 `allowedActions` 驱动，不再属于「尚未实现」。
> - **申请页的「预计审批路径」已整块移除**（提交 `0a3a032`，2026-11-24 产品决定）：请假 / 加班 /
>   转正 / 离职 / 费用报销五个页面不再请求 `preview` 端点，`src/api/**` 的 preview 函数作为契约保留；
>   出差页从来没有预览端点。字段级红字改为只在点过「提交申请」之后出现（`submitAttempted` 闸门）。

---

## 一、现状盘点

### 1.1 页面与路由

| 路由 | 组件 | 状态 |
| --- | --- | --- |
| `/approvals/todo` · `/approvals/mine` · `/approvals/done` | `src/views/approval/ApprovalCenterView.vue` | 三个页签是**真实路由**，共用一个组件；数据为演示数据（**后续更新**：已改为七类业务真实取数，见文首） |
| `/apply` | `src/views/apply/ApplyCenterView.vue` | 入口页，7 类业务卡片，每张带「开发中」标签（**后续更新**：七类全部 `available: true`，「开发中」标签已不再出现） |
| `/apply/:type` | `src/views/apply/ApplyStubView.vue` | 空壳页，只有 `a-result` 说明 + 返回按钮，**无表单**（**后续更新**：七个类型都走各自的静态路由，这里只兜白名单以外的未知类型） |
| 入口白名单 | `src/views/apply/apply-catalog.ts` | `leave` 已登记（人事类 · 请假 · 日历图标）（**后续更新**：现已按业务分组并带 `available` 标记） |

**结论（写作时）**：请假的入口已存在，但 `/apply/leave` 目前是空壳页，真实表单需要在契约确认后新建。
**当前**：`/apply/leave` 已是真实表单页（`LeaveApplyView.vue`），本节结论仅作历史记录。

### 1.2 演示数据位置（写作时的状态）

> 下表是**写作时**的位置，前两行已失效（审批中心已改七类真实取数，见文首「后续更新」）；
> 后三行中 `ContactsView` 一行内容仍与当前代码一致，但 `DashboardView`（待办已改真实数据）
> 与 `ProfileView` 的行号已随页面改版变化，行内标注了**当前**行号。

| 位置 | 内容 | 标识方式 |
| --- | --- | --- |
| ~~`ApprovalCenterView.vue:175-380`~~（已失效） | `demoRows`：`todo` / `mine` / `done` 三组，共 45 条 | 页顶 `<OaDemoNotice>` + 抽屉顶部灰字「演示数据」；**现已删除，改为七类业务真实取数** |
| ~~`ApprovalCenterView.vue:135-172`~~（已失效） | `approvalTypeMeta`：6 种申请类型的文案/图标/配色 | 同上 |
| `DashboardView.vue` | **只剩「考勤信息」是演示数据**：快捷入口、待办（七来源归并）、消息都是真实数据（`DashboardView.vue:11-19`；**已不含统计卡与「我的日程」**，见 `DashboardView.vue:6-8`） | 页顶 `<OaDemoNotice>` 文案只说明考勤（**当前** `DashboardView.vue:274`；写作时为 `:253`） |
| `ProfileView.vue` | 手机号/邮箱显示「未提供」 | 页顶错误/无权限态 `a-alert`（**当前** `ProfileView.vue:211`）+ 资料卡片里的「未提供」；写作时引用的 `ProfileView.vue:114` 已失效 |
| `ContactsView.vue` | 部门树与员工列表走真实 API 层（已无 Mock 演示数据） | 无 |

### 1.3 已有的前端数据模型（写作时在 `ApprovalCenterView.vue:51-129`；现已迁到 `src/utils/approval-merge.ts`）

```ts
type ApprovalStatus = 'DRAFT'|'PENDING'|'APPROVING'|'APPROVED'|'REJECTED'|'WITHDRAWN'|'CANCELLED'|'TERMINATED'  // src/theme/approval-status.ts

interface ApprovalRow {          // 列表行
  id: number
  type: 'leave'|'trip'|'expense'|'overtime'|'regular'|'resignation'
  applicant: string
  department: string
  title: string                  // 标题/事由
  status: ApprovalStatus
  submittedAt: string
  flow: ApprovalFlowNode[]
}
interface ApprovalFlowNode { title: string; approver: string; status: ApprovalStatus; actionAt?: string; comment?: string }
interface ApprovalHistoryItem { status: ApprovalStatus; operator: string; operation: string; actionAt: string; comment?: string }
```

**这些是界面用的视图模型，不是接口契约**。接入真实接口时需要新增一层 DTO → 视图模型的映射。
（**后续更新**：该映射已经落地在 `src/utils/approval-merge.ts`，由 `normalizeLeaveRow` /
`normalizeTripRow` / `normalizeExpenseRow` / `normalizeStaffRow` / `normalizeStaffDoneRow` /
`normalizeStaffDetail`，以及费用报销的 `normalizeGeneralExpenseRow` /
`normalizeGeneralExpenseDoneRow` / `normalizeGeneralExpenseDetail` 等函数承担
（`approval-merge.ts:186`、`:219`、`:260`、`:289`、`:310`、`:337`、`:373`、`:410`、`:439`、`:451`），
审批中心与工作台「待办事项」共用 `src/utils/approval-sources.ts` 取数后直接使用。）

### 1.4 已有数据契约（`src/types/api.ts`、`src/api/http.ts`）

- 响应包装：`ApiResponse<T> = { code, message, data, traceId? }`，`code === 'OK'` 为成功，否则抛 `ApiError`
- 分页：`PageResult<T> = { page, size, total, records }`
- 错误：`ApiError { message, status?, code?, traceId? }`，网络不可达时 `status` 为 `undefined`
- 认证：`Authorization: Bearer <token>`；401 自动刷新一次并**只重放 GET/HEAD/OPTIONS**；写请求返回 `AUTH_RETRY_REQUIRED`，提示用户确认结果后再重试（**这一点直接决定「重复提交」的验收标准**）
- 环境：前端只打真实接口（不再有 Mock/真实分流与 `VITE_API_MODE`），基地址取 `runtime.apiBaseUrl`（`src/utils/runtime.ts`）

---

## 二、按能力列出需要的接口字段

> 命名待与后端定稿；下表用「前端需要什么」表述，不预设后端命名。
> 时间字段统一建议 **ISO 8601 带时区偏移**（见 §四 缺口 3）。

### 2.1 提交请假

| 项 | 内容 |
| --- | --- |
| **请求字段** | `leaveType`（事假/年假/病假/调休）、`startTime`、`endTime`、`reason` |
| | 可选：客户端幂等键 `requestId`（防重复提交，见缺口 6） |
| **响应字段** | `id`、`applicationNo`（单号，列表与详情都要展示）、`status`、`submittedAt`、`currentNode`、`currentAssignee` |
| **必须由服务端裁定** | 时长、审批层级、审批人 —— 前端算出的时长**只用于即时回显**，落库以服务端为准 |
| **页面状态** | 提交中禁用按钮并 `loading`；校验失败在字段上就地提示；网络失败保留已填内容可重试；401 恢复后提示「登录状态已恢复，请确认操作结果后再决定是否重试」；成功 → 跳「我的申请」并高亮新单 |

**前端校验需求（仅这四条已确认，其余不实现）**

| 规则 | 处理 |
| --- | --- |
| 四种假别必选 | `leaveType` 必选 |
| 开始/结束必填，粒度 1 小时 | 选择器 `format="YYYY-MM-DD HH:00"`、`:minute-step` 语义按整点；提交前断言 `分钟 === 0` |
| 结束必须晚于开始 | 前端拦截并提示 |
| 时长 = 自然小时差 | **即时回显**（`diff(end, start, 'hour')`）；不改用工作日/扣除午休算法，除非负责人确认 |

### 2.2 我的申请

| 项 | 内容 |
| --- | --- |
| **请求** | `page`、`size`；筛选：`status`、`leaveType`、`startDate`~`endDate`（是否要筛选待定） |
| **响应** | 分页 + 每条：`id`、`applicationNo`、`leaveType`、`startTime`、`endTime`、`durationHours`、`reason`（长文截断）、`status`、`currentNode`、`currentAssignee`、`submittedAt`、`canWithdraw` |
| **页面状态** | 空：「还没有发起过申请」+ 发起按钮；网络错误：`a-result` + 重试；无权限：本人数据，正常不触发 |

### 2.3 待我处理

| 项 | 内容 |
| --- | --- |
| **请求** | `page`、`size`；筛选：`businessType`、`leaveType`、`submittedAt` 区间 |
| **响应** | 分页 + 每条：`taskId`、`applicationId`、`applicationNo`、`businessType`、`leaveType`、`applicantName`、`applicantDepartment`、`summary`（标题/事由）、`status`、`currentNode`、`taskCreatedAt`、`submittedAt`、`allowedActions[]` |
| **关键** | **`taskId` 与 `applicationId` 必须分开**：办理用 `taskId`，查详情用哪个由后端定（见缺口 4） |
| **页面状态** | 空：「当前没有待处理的审批」；无权限：非办理人访问应被服务端拒绝（403），前端展示无权限态而不是空列表 |

### 2.4 我已处理

| 项 | 内容 |
| --- | --- |
| **请求** | `page`、`size`；筛选：`businessType`、`action`（同意/驳回）、`handledAt` 区间 |
| **响应** | 分页 + 每条：`taskId`、`applicationId`、`applicationNo`、`applicantName`、`summary`、`action`、`actionLabel`、`comment`、`handledAt`、`finalStatus` |
| **页面状态** | 空：「还没有处理过审批」；已处理记录**只读**，不出现可点的办理按钮 |

### 2.5 审批详情

| 项 | 内容 |
| --- | --- |
| **请求** | 业务单 ID 或任务 ID（待定，见缺口 4） |
| **响应 · 表单** | 请假全字段：`leaveType`、`startTime`、`endTime`、`durationHours`、`reason` |
| **响应 · 流程** | `currentNode`、`currentAssignee`、`steps[]`（节点名 + 状态 + 处理人 + 处理时间） |
| **响应 · 历史** | `history[]`：`action`、`actionLabel`、`operator`、`operatorDepartment`、`actionAt`、`comment` |
| **响应 · 权限** | **`allowedActions[]`**：当前登录人此刻可执行的动作（同意/驳回/撤回…） |
| **页面状态** | 加载：`a-skeleton`；错误：`a-result` + 重试；无权限：403 → 无权限说明，不展示表单内容 |

> **强烈建议 `allowedActions` 由服务端返回**。若由前端按状态推断，会出现「前端显示可点、后端拒绝」的不一致；这与总纲「账号的角色权限与实际办理资格需要区分」的要求一致。

### 2.6 办理审批

| 项 | 内容 |
| --- | --- |
| **请求** | `taskId`、`action`（同意/驳回）、`comment`（是否必填待确认）、并发控制字段（`version` 或 `expectedStatus`，见缺口 6） |
| **响应** | 办理结果、申请新状态、下一节点与办理人、是否流程结束 |
| **页面状态** | 提交中禁用并 `loading`（**防重复点击**）；409/冲突 → 明确提示「该任务已被处理」并刷新列表；403 → 「你不是该任务的办理人」；成功后列表与详情**必须重新拉取**，不能只改本地状态 |

---

## 三、页面状态矩阵（前端需覆盖）

| 场景 | 请假表单 | 我的申请 | 待我处理 | 我已处理 | 审批详情 | 办理 |
| --- | --- | --- | --- | --- | --- | --- |
| 加载中 | 提交按钮 loading | 表格 `:loading` | 表格 `:loading` | 表格 `:loading` | `a-skeleton` | 按钮 loading + 二次确认按钮禁用 |
| 空数据 | — | `a-empty` + 发起入口 | `a-empty` | `a-empty` | — | — |
| 网络错误 | 保留输入 + 重试 | `a-result` + 重试 | 同左 | 同左 | `a-result` + 重试 | 明确「结果未知，请刷新后确认」 |
| 无权限 | — | — | 403 无权限态 | 403 无权限态 | 403 无权限态 | 403 + 刷新列表 |
| 重复点击 | 提交中禁用 + 幂等键 | — | 办理中禁用 | — | — | **必须**：按钮禁用 + 服务端幂等 |
| 冲突/并发 | — | 撤回冲突 | 任务已被他人处理 | — | 状态已变更 | 409 提示 + 刷新 |

**加载中不得同时渲染空态**（两者互斥）—— 现有 `ApprovalCenterView` 已按此实现，接入真实接口后要保持。

---

## 四、与后端契约草案的缺口 / 需要负责人或后端确认

### 前端侧尚未决定、且**不应由前端擅自固定**的问题

1. **72 小时边界与假别适用范围**：草案已列。前端**不实现**审批层级预览/提示，等服务端返回。
2. **审批人解析例外**：申请人本人是负责人、无有效负责人、审批人离职/停用 —— 前端不做任何推断，全部由服务端返回 `currentAssignee` 或错误码。
3. **驳回/撤回的适用节点与后果**：`allowedActions` 未定前，详情页不渲染任何办理按钮。
4. **可见性范围**：申请人 / 当前办理人 / 已办理人 / 管理员分别能看什么 —— 决定 2.5 的接口是「按单查」还是「按任务查」，以及列表返回哪些字段。
5. **重复提交、时间重叠、修改重提**：是否有服务端校验？前端只做「同一次会话内按钮禁用」，不做跨会话去重。

### 需要后端明确的技术契约

6. **幂等与并发**：提交请假是否有 `requestId` 幂等键？办理审批是否有乐观锁（`version`）？冲突返回 409 还是业务错误码？
7. **时间与时区**：`startTime`/`endTime` 用 ISO 8601 带偏移还是本地时间字符串？服务端按哪个时区判定「整点」与「72 小时」？**这一条不定，时长与边界都会算错**。
8. **时长字段归属**：`durationHours` 由服务端返回（推荐）还是前端计算？若两边都算，以谁为准？
9. **状态枚举映射**：前端现有 8 个值（`DRAFT/PENDING/APPROVING/APPROVED/REJECTED/WITHDRAWN/CANCELLED/TERMINATED`）。后端 Flowable 侧的实际状态集合与映射关系需定稿，否则状态标签会显示「未知状态」（`approvalStatusOf` 会兜底但不该长期依赖兜底）。
10. **错误码枚举**：至少需要区分「无权限(403)」「任务已被处理(409)」「参数校验失败(400)」「流程配置异常(5xx)」，前端据此给不同文案。
11. **分页与筛选参数名**：沿用 `page`/`size`/`total`/`records`？
12. **调试接口隔离**：草案已明确 `/api/dev/flowable/**` 的模拟操作人不得用于正式接口 —— 前端接入时**不引用**该前缀。

### 与草案表格的对应关系

草案的 6 项能力与本文 §2 一一对应，**没有能力缺口**；缺口集中在「字段级契约」与「错误/并发语义」，即草案第 36 行所说「错误码、并发冲突、字段类型、日期格式及分页须在正式开发前由前后端共同定稿」。

---

## 五、真实浏览器验收步骤（契约确认后执行）

### 5.1 前置

- 后端启动，`OA_API_PROXY_TARGET` 指向该后端；前端直接 `npm run dev`（不再有 Mock 模式与「Mock 模式」标签）。
- 账号：**E003**（申请人）、**E002**（一级审批）、**E001**（二级审批）。
  ⚠️ 草案第 10 行明确：E003→E002→E001 仅用于技术验证，正式审批人解析规则未定，**该链路只作验收演示，不作为业务规则**。
- 使用隔离测试数据，不污染现有数据。

### 5.2 步骤与预期

| # | 操作 | 预期 |
| --- | --- | --- |
| 1 | E003 登录 → 发起申请 → 请假 | 打开真实表单，四个假别可选，时间选择整点，时长即时回显 |
| 2 | 结束时间早于开始时间 | 就地报错，无法提交 |
| 3 | 填写合法请假并提交 | 提交中按钮禁用；成功后跳「我的申请」，新单出现在首行，状态为待审批 |
| 4 | E003 刷新「我的申请」 | 新单仍在（证明落库，不是本地状态） |
| 5 | E002 登录 → 待我处理 | 看到该单，含申请人/部门/时间/时长/事由 |
| 6 | E002 打开详情 | 表单、进度、历史、**当前可执行操作**正确 |
| 7 | E002 同意 | 办理中按钮禁用；完成后列表不再出现该任务；详情状态前进 |
| 8 | E001 登录 → 待我处理 | 出现二级任务（若该单确实需要二级） |
| 9 | E003 刷新「我的申请」 | 状态与当前节点已更新（**页面重新拉取，不是本地推断**） |
| 10 | E003 撤回（若 `allowedActions` 允许） | 撤回后状态正确，审批人待办中消失 |
| 11 | E002 驳回路径 | 状态为已驳回，意见在历史中可见 |
| 12 | 越权：E002 用 URL 直接打开非本人任务详情 | 403 无权限态，不泄露表单内容 |
| 13 | 重复提交：连点提交按钮 / 重复调用办理 | 只产生一条申请 / 只办理一次（服务端幂等 + 前端禁用） |
| 14 | 断网提交 | 明确提示「结果未知，请刷新确认」，不谎报成功 |
| 15 | 400/409/500 各注入一次 | 分别给出可读文案，不吞错、不显示原始堆栈 |

### 5.3 自动化

- 现有 `frontend/tests/e2e/`（Playwright，msedge）+ `frontend/playwright.real.config.ts`（真实模式，端口 5175）可复用。
- 需新增覆盖：身份隔离、非办理人拒绝、重复/并发办理、失败时不产生半成品数据。

---

## 六、本批结论

> **后续更新**：下面这几条都是**写作时**的判断。请假表单、详情、办理与撤回已在后续批次实现；
> 「预计审批路径」曾在请假等页面落地，又于 2026-11-24 按产品决定整块移除（见文首「后续更新」），
> 费用报销也已接入。本节仅作历史记录。

- **页面骨架已具备**：三级页签、列表、详情、进度、历史、四态都有实现，接入真实接口主要是「换数据源 + 补权限字段 + 补请假表单」。
- **不能先做的**：请假表单的审批层级提示、任何按 72 小时/审批人规则的前端推断、撤回与驳回的按钮显隐 —— 全部等 `allowedActions` 与业务规则定稿。
- **阻塞点集中在 4 条**：时间与时区（缺口 7）、状态映射（缺口 9）、幂等与并发（缺口 6）、`allowedActions` 的归属（缺口 4/5）。
- 本批**未改动任何代码**，工作区其他 Agent 的未提交改动原样保留。
