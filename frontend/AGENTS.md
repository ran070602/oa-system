# frontend/AGENTS.md —— 前端编码规范

> ## 强制前置动作（先读这一节）
>
> **执行任何前端任务前，必须先主动阅读本文件、仓库根目录的
> [`../AGENTS.md`](../AGENTS.md)，以及 [`../docs/frontend/ant-design-vue.md`](../docs/frontend/ant-design-vue.md)。**
>
> **并非所有 Agent / 工具 / 会话都会自动加载 `AGENTS.md`**，自动加载不能当作前提。
> 不要假设“我已经知道本项目的 UI 规范”，也不允许凭常见 Vue 项目惯例开工。
> 本文件与实际代码不一致时，以代码为准，并在任务报告里指出。

---

## 1. 技术栈与硬约束

| 项 | 当前值 |
|---|---|
| 框架 | Vue 3.5（Composition API + `<script setup lang="ts">`） |
| 语言 | TypeScript 6，`tsconfig.json` 已开启 `"strict": true` |
| 构建 | Vite 8；`npm.cmd run build` = `vue-tsc --noEmit && vite build` |
| 路由 / 状态 | Vue Router 4、Pinia 4 |
| UI 组件库 | **Ant Design Vue 4.2.6**（`ant-design-vue`）+ `@ant-design/icons-vue` 7.0.1 |
| 历史遗留 | Element Plus ^2.14.7（本机已安装 2.14.8）+ `@element-plus/icons-vue` ^2.3.2（仅存量页面） |
| 测试 | Vitest 5（`npm.cmd test`）、Playwright 1.64（`npm.cmd run test:browser`） |

- **`tsconfig.json` 没有配置路径别名（没有 `@/`）**，一律使用相对路径导入。
- `components.d.ts` 由 `unplugin-vue-components` 自动生成，**不要手改这个文件**。
- 不要运行 `npm install` 之外的包管理器命令去换依赖版本；组件库版本变更须由任务明确要求。
- `npm.cmd test` 只跑 `tests/*.spec.ts`（当前 22 个）：`vite.config.ts` 的 `test.exclude` 排除了
  `tests/e2e/`、`tests/production/`、`tests/real/`，这三者分别由 `npm.cmd run test:browser`、
  `npm.cmd run test:production` 和手工的 `playwright.real.config.ts` 承担。

## 2. 统一 UI 组件库：Ant Design Vue

- **新增代码一律使用 Ant Design Vue**，不要再新增 Element Plus 页面/组件。
- 优先使用官方组件，减少自定义重复 UI：能用 `a-table`、`a-form`、`a-descriptions`、
  `a-result` 表达的场景，不要自己写一套 div + CSS。
- **不得**未经明确批准引入第二套（或第三套）UI 组件库
  （Naive UI / Arco Design / TDesign / Vuetify 等）。
- 存量 Element Plus 页面保留现状，迁移是后续独立任务，见第 11 节。

## 3. 代码规范

- 只用 Composition API：`<script setup lang="ts">` + `defineProps` / `defineEmits`。
  不要新增 Options API 组件，也不要引入类组件写法。
- **禁止滥用 `any`**：
  - 优先用具名 `interface` / `type` 描述 Props、接口响应、表格行；
  - 临时不确定时用 `unknown` + 收窄，而不是 `any`；
  - 确实必须写 `any`（例如对接无法类型的第三方回调）时，用 `// eslint-disable` 级别的注释说明原因。
- 组件 Props 用 `withDefaults(defineProps<Props>(), {...})` 给默认值。
- 事件类型、`ref` 类型显式标注，例如 `const formRef = ref<FormInstance>()`。
- 一个文件只放一个页面/组件；组件名用 PascalCase，文件同名。
- 不要跨页面复制粘贴大段逻辑：公共逻辑放 `src/api`、`src/utils` 或独立 composable（新文件须在任务范围内）。

## 4. 主题与样式规范（强制）

**颜色 / 字号 / 圆角 / 间距 / 审批状态色只能来自 `src/theme`。**

- 设计令牌唯一来源：`src/theme/tokens.ts`
  （`oaBrand` / `oaSemantic` / `oaNeutral` / `oaFont` / `oaRadius` / `oaSpacing` /
  `oaLayout` / `oaTableDefaults` / `oaPaginationDefaults` / `oaFormDefaults` /
  `oaButtonSpec` / `oaTheme`）。
  其中 `oaTableDefaults` **只放 `a-table` 自己的 props**（`size` / `bordered`），
  分页默认值在 `oaPaginationDefaults`（`showSizeChanger` / `defaultPageSize` /
  `pageSizeOptions`）——两者分开是为了都能被直接 `v-bind`。
- 审批状态色唯一来源：`src/theme/approval-status.ts`
  （`approvalStatusOf` / `approvalStatusOptions` / `approvalWorkbenchLabels`）。
- 统一出口：`src/theme/index.ts`。页面从统一出口引用，例如
  `import { oaTableDefaults, oaPaginationDefaults, approvalStatusOf } from '../../theme'`
  （相对层级按文件所在目录计算）。
- 全局主题由 `src/theme/OaThemeProvider.vue`（内部
  `<a-config-provider :theme="oaTheme" :locale="zhCN">`）在 `src/App.vue` 中**挂载一次**。
  **业务页面不得再包 `<a-config-provider>`**，也不得在页面里单独覆盖主题令牌。
- **禁止在业务页面重复定义相同 CSS**：同一套颜色、圆角、间距、控件尺寸不要再写一遍；
  需要新的视觉常量时，先加进 `src/theme/tokens.ts`，再从那里引用。
- 允许写页面级 scoped CSS 的范围：布局排布（grid/flex、宽度、对齐）、一次性排版微调。
  **不允许**在里面硬编码已存在于 `src/theme` 的颜色值。
- 主题定制的详细机制与已知限制（组件级 token 缺失、命名与 React antd v5 不同）
  见 [`../docs/frontend/ant-design-vue.md`](../docs/frontend/ant-design-vue.md) 的「已知限制」一节，
  **不要照抄 React antd v5 的 token 名**，否则 `vue-tsc` 会报 TS2353。

## 5. 不允许擅自重构业务逻辑

- 不要“顺手”改接口调用、鉴权判断、路由守卫、状态持久化、认证恢复逻辑。
- 不要改既有组件的 Props 签名、事件名、返回值语义（会连带破坏调用方）。
- 不要为了好看而重命名已有变量/文件/路由（会打断深链接与别人的工作）。
- 发现明显缺陷时：**先记录并在报告里说明**，除非任务明确授权，否则不要直接改。

## 6. 每个页面必须处理四种状态

任何数据驱动页面都要显式处理以下四种情况，缺一视为未完成：

| 状态 | 要求 | 常用实现 |
|---|---|---|
| 加载中 | 请求进行中显示 loading，不要空白页 | `a-spin` / `a-skeleton`；表格用 `:loading`；按钮用 `:loading` |
| 异常 | 请求失败给出可读提示与重试入口，不要吞错 | `a-result status="error"` + 重试按钮；`message.error(...)` |
| 空数据 | 列表/详情无数据时给明确空态，不要只有表头 | `a-empty`（表格用 `#emptyText` 插槽） |
| 权限不足 | 无权限时不渲染危险操作，并给明确提示 | 路由 `meta.roles` →  `/403`；页面内隐藏/禁用操作按钮 + `a-alert` |

补充约定：

- 加载中禁止同时渲染「空数据」空态（两者互斥）。
- 失败提示要写清楚「哪一步失败 + 用户能做什么」，不要只弹 `请求失败`。
- 不要用 `console.log` 当错误处理。

## 7. 表单 / 表格 / 按钮 / 弹窗统一规范

### 表单

- 用 `oaFormDefaults` 的既有字段：`layout="horizontal"`、`labelAlign="right"`、
  `labelCol` 固定标签宽度（`{ style: { width: '110px' } }`）。
- 窄容器（`a-drawer` 内、弹窗内、窄栅格）改用 `layout="vertical"`，不再套固定标签宽。
- 每个 `a-form-item` 必须有 `prop` + `rules`（必填/格式/长度），校验文案写中文且说明具体要求。
- 提交按钮必须有 `:loading`，并在请求结束后复位；重复提交要防抖或禁用。
- 表单项之间的纵向间距由全局 token 控制，**不要**在页面里再写 `margin-bottom`。
- 日期 / 时间控件用 `:disabled-date` / `:disabled-time` **在面板里直接禁掉不可选项**，
  不要只靠提交时的本地校验拦（用户会白填一遍）。下面引用的 `.vue` 均在
  `src/views/apply/` 下：
  - `disabledDate(current)` 只禁「今天之前」的日期，用 `current.format('YYYY-MM-DD')` 与当天做**字符串比较**，
    不经浏览器时区（`LeaveApplyView.vue:89`、`TripApplyView.vue:187`、`OvertimeApplyView.vue:125`、
    `RegularizationApplyView.vue:107`、`ResignationApplyView.vue:113`）；
  - `disabledTime(current)` 负责“整点粒度 + 今天已过去的整点”：`disabledMinutes` / `disabledSeconds`
    禁掉全部非 0 值（只设 `minuteStep` 不够），仅当 `current` 落在今天时再用 `disabledHours`
    禁掉 `hour < 当前小时`（`LeaveApplyView.vue:121`、`TripApplyView.vue:174`、`OvertimeApplyView.vue:140`）；
  - `disabledTime` 的 `current` **可能是 `null`**（面板刚打开、还没选过值），
    此时必须按「今天」处理，否则第一次打开面板时过去的整点根本禁不掉（`LeaveApplyView.vue:117-119`）。

### 表格

- 表格本身用 `oaTableDefaults`（`size: 'middle'`、`bordered: false`），可直接
  `v-bind="oaTableDefaults"`。
- 分页用 `oaPaginationDefaults`（`showSizeChanger: true`、`defaultPageSize: 10`、
  `pageSizeOptions: ['10', '20', '50', '100']`），**不要**再把分页字段混进表格对象。
  - 纯客户端分页（数据一次取回）：直接把整个对象传给表格
    `<a-table v-bind="oaTableDefaults" :pagination="oaPaginationDefaults" ... />`。
  - 服务端分页（当前页/总数来自后端）：在它基础上展开补运行时字段：

  ```vue
  <a-table v-bind="oaTableDefaults" :pagination="pagination" :columns="columns"
           :data-source="rows" row-key="id" />
  ```

  ```ts
  import type { TablePaginationConfig } from 'ant-design-vue'

  const pagination = reactive<TablePaginationConfig>({
    ...oaPaginationDefaults,
    current: 1,
    total: 0,
    showTotal: (total: number) => `共 ${total} 条`,
  })
  ```

  > `oaPaginationDefaults` 的 `pageSizeOptions` 在 `tokens.ts` 里已显式标注为可变
  > `string[]`（不是 `as const` 推导出的只读元组），所以上面两种写法都能通过 `vue-tsc`。
  > 若有人把它改回只读元组，`<a-table :pagination="oaPaginationDefaults">` 会报 TS2322。

- 必须设置 `row-key`。
- 列宽给固定值（`width`），避免长内容把布局撑坏；长文本列用 `ellipsis`。
- 行内操作统一 `type="link"` + `size="small"`（`oaButtonSpec.tableRowSize`）。
- 需要自定义单元格时用 `#bodyCell` 插槽，不要在 `columns` 里塞渲染字符串。
- 明细/日志类页面可以显式传 `size="small"`，**不要**反向把默认值改成 `large`。

### 按钮

- 每个区域（页面工具栏 / 弹窗 footer / 卡片 header）**只允许一个 `type="primary"`**
  （`oaButtonSpec.primaryPerRegion`）。
- 次要操作用默认按钮；危险操作必须 `danger` + 二次确认
  （`a-popconfirm` 或 `Modal.confirm`，`oaButtonSpec.dangerNeedsConfirm`）。
- 图标按钮必须带可读含义（`aria-label` 或 tooltip），不要只放一个图标。

### 弹窗 / 抽屉

- 用 `v-model:open`（4.x 的 Modal 用 `open`，不是 `visible`）。
- 危险/不可逆操作的确认文案要说明后果；`okType="danger"` 时同样要二次确认。
- 弹窗内表单校验失败时不要关闭弹窗，把错误留在表单上。

## 8. 审批中心统一形态

审批中心固定为「三个工作台 + 一个主操作」：

- 页签/子路由：**待我审批**、**我的申请**、**我已审批**
  （文案统一取 `approvalWorkbenchLabels.todo / mine / done`，以 V1 设计稿为准）；
- 独立的 **「+ 发起申请」主按钮**（`approvalWorkbenchLabels.create`），
  放在页面右上角，作为该区域**唯一**的 `type="primary"` 按钮；
- 状态展示**只能**用 `approvalStatusOf(status)` 取 `label` / `color` / `badgeStatus` / `stepStatus`，
  不允许各业务模块自己发明状态颜色或状态文案；
- 后端返回未知状态时，`approvalStatusOf` 会回退为「未知状态」，页面不要因此崩溃或渲染空白；
- 列表来自**七个业务来源**（请假 / 出差 / 差旅报销 / 费用报销 / 加班 / 转正 / 离职）的取数与归并，
  统一走 `src/utils/approval-sources.ts`（工作台「待办事项」复用同一套口径）；新增业务只改这一处，
  不要在第二个页面里再写一份分支。单个来源失败要如实提示「部分业务未取到」，不要让整页空白。

**审批路径（层级）只能来自服务端**（2026-11 规则见
[`../docs/production/approval-routing-rules-2026-11.md`](../docs/production/approval-routing-rules-2026-11.md)，
后端接入说明见 [`../docs/api/approval-routing-rules-2026-11.md`](../docs/api/approval-routing-rules-2026-11.md)）：

- **不得**在前端写死审批级数、72 小时阈值，或「一级通过即完成」这类判断：七类业务的路径由服务端
  `ApproverDirectory.resolveApprovers(申请人, 审批类型)` 统一解析，当前节点与可执行动作一律取接口返回值
  （列表行与详情的 `allowedActions`）；
- **申请页不再展示「预计审批路径」、也不再请求 `preview` 端点**（2026-11-24 产品决定，提交 `0a3a032`）。
  `POST /api/v1/leave-applications/preview`、`POST /api/v1/staff-applications/{type}/preview` 与
  `POST /api/v1/expense-applications/preview` 的接口函数在 `src/api/**` 作为契约保留，但页面代码里
  **不得**再新增预览请求或预览面板；出差页从来没有预览端点，也不要补；
- **操作按钮只由服务端 `allowedActions` 驱动**：同意 / 驳回 / 撤回之外，转办（`TRANSFER`）、
  前加签（`ADD_SIGN_BEFORE`）、后加签（`ADD_SIGN_AFTER`）、回退（`RETURN_PREVIOUS`）四个扩展动作
  各有**独立端点**（`/api/v1/approval-operations/{businessType}/tasks/{taskId}`，见
  `src/api/approval-operations.ts`），**不要塞进各业务的 `complete`**（`complete` 只接受 APPROVE / REJECT）；
  四个动作收在「更多操作」下拉里，底栏仍只保留一个 `type="primary"`
  （`src/views/approval/LeaveDetailPane.vue:241-245`）。三个 POST 成功只返回 `data=null`、不回传新状态，
  成功后**必须重读列表与详情**（每个动作都会换成新 `taskId`，沿用旧值会 409）；
  错误分类用 `src/utils/approval-operation.ts:185` 的 `classifyOperationError`，
  其中 `AUTH_RETRY_REQUIRED` / 5xx / 网络属**结果未知**，保留现场、先重读，不得盲目重发；
- **远程搜索随输入变化实时请求时，用「请求序号」守卫，不要用「loading 就 return」**：
  后者会让防抖后的新请求被早退吞掉，先回来的**旧参数**结果写进面板，面板显示的就不是当前填的内容。
  做法是每次发起前 `const current = ++seq`，响应回来先判 `current !== seq` 直接丢弃
  （扩展动作弹窗的候选人搜索：`src/views/approval/ApprovalOperationModal.vue`，
  300ms 防抖 + 序号守卫 + 滚动分页）；
- 两个新 422 必须单独分类、**优先回显服务端原话**，不要落到通用的「无法确定审批人」标题上：
  `APPROVER_UNAVAILABLE`（必要审批人缺失/失效/缺少办理权限）、
  `APPLICANT_APPROVAL_UNSUPPORTED`（总部负责人本人申请），已在
  `src/utils/leave.ts:331`、`src/utils/travel.ts:340` 实现；人事三类（加班 / 转正 / 离职）
  用 `src/utils/staff-application.ts:321` 的 `classifyStaffError`（覆盖契约第 102-117 行错误码），
  费用报销用 `src/utils/expense.ts` 的 `classifyExpenseError`，扩展动作用上面提到的
  `classifyOperationError`，
  新增业务入口复用同一套分类口径，不要用 `as` 压平不同分类器的 scope 联合差异。

## 9. 组件使用速查表

模板里直接写 `a-xxx` 即可（`vite.config.ts` 已配置 `unplugin-vue-components` 自动按需引入）。

| 场景 | 组件 | 关键点 |
|---|---|---|
| 应用骨架 | `a-layout` / `a-layout-header` / `a-layout-sider` / `a-layout-content` | 尺寸用 `oaLayout` 常量；`a-layout-sider` 宽度 `oaLayout.siderWidth` |
| 导航菜单 | `a-menu` / `a-menu-item` / `a-sub-menu` | `:selected-keys` + `@click`；主题在 `oaTheme.components.Menu` |
| 按钮 | `a-button` | 每区域一个 `type="primary"`；行内 `type="link" size="small"` |
| 表单 | `a-form` / `a-form-item` | `:model` + `:rules` + `@finish`；`a-form-item` 必须有 `prop` |
| 输入 | `a-input` / `a-textarea` / `a-input-number` / `a-select` / `a-radio-group` / `a-checkbox-group` / `a-switch` | 必填项配 `rules` |
| 日期 | `a-date-picker` / `a-range-picker` | value 类型是 `string \| Dayjs`：配 `value-format` 用字符串状态合法；**不要**塞 `Date` 对象。禁止日期 / 已过去整点用 `:disabled-date` / `:disabled-time`（详见第 7 节「表单」），不要只在提交校验里拦 |
| 表格 | `a-table` | `v-bind="oaTableDefaults"` + `:columns` / `:data-source` / `row-key` / `:pagination`；单元格用 `#bodyCell` |
| 分页 | `a-table` 内置 `:pagination`（独立场景用 `a-pagination`） | 用 `oaPaginationDefaults`，可整体传；服务端分页用 `{ ...oaPaginationDefaults, current, total }` 展开 |
| 弹窗 | `a-modal` / `a-drawer` | `v-model:open`；`a-drawer` 内表单用 `layout="vertical"` |
| 卡片 / 详情 | `a-card` / `a-descriptions` / `a-descriptions-item` | 详情页用 `a-descriptions` `:column="2"`；`a-card` 给标题与操作区 |
| 页签 | `a-tabs` / `a-tab-pane` | 审批中心三工作台可用 |
| 下拉操作 | `a-dropdown` / `a-menu` | 次要动作（如审批中心的「更多操作」）收进下拉；同一区域仍只保留一个 `type="primary"` |
| 状态 | `a-tag` / `a-badge` | 颜色与文案只能来自 `approvalStatusOf` |
| 流程 | `a-steps` / `a-step` / `a-timeline` / `a-timeline-item` | 进度用 `:current` + `:status`（取 `stepStatus`） |
| 上传 | `a-upload` | `:before-upload` 校验类型与大小，失败要回显原因 |
| 结果 / 空 / 加载 | `a-result` / `a-empty` / `a-spin` / `a-skeleton` | 对应第 6 节的页面四态 |
| 轻提示 | `message` / `notification` | **必须显式 `import { message } from 'ant-design-vue'`**，模板自动引入不覆盖它们 |

图标：`@ant-design/icons-vue` 的组件在模板里直接写（如 `<SearchOutlined />`），
`vite.config.ts` 中 `AntDesignVueResolver` 已开启 `resolveIcons: true`；
不要在业务页面再手写 `@element-plus/icons-vue` 的图标。

## 10. 不允许为追求视觉效果而牺牲可维护性

- 不要为了一个“看起来更好”的视觉，引入额外的 CSS 预处理/动画库/新依赖。
- 不要用绝对定位、负 margin、固定像素高度堆出脆弱布局；优先用 `a-row` / `a-col` / flex / grid。
- 不要用 `!important` 覆盖组件库内部样式；确实必须覆盖时，限定在页面级选择器内并写注释说明原因。
- 不要写只在一台机器一种分辨率下好看的布局：设计基线是桌面 Web，最小支持宽度 1024px。
- 视觉复杂但结构简单的实现优先；结构复杂但视觉花哨的实现拒绝。

## 11. Element Plus 共存期注意事项

项目里目前**两套 UI 库共存**：

- Ant Design Vue：新的统一组件库，主题由 `src/theme` 管理；`src/layouts/AppLayout.vue`
  与 `router/navigation.ts` 已迁移到 Ant Design Vue（外壳与图标均不再依赖 Element Plus）；
- Element Plus：历史遗留，当前只剩以下**存量文件**在使用
  （`src/App.vue` 的 `<el-config-provider>`、`views/auth/LoginView.vue`、
  `views/error/ForbiddenView.vue`、`views/error/NotFoundView.vue`、
  `views/organization/DepartmentView.vue`、`views/organization/EmployeeView.vue`）。

共存期规则：

1. **不要**把两套组件混在同一个新页面里（同一个页签/同一个表单里混用 `el-*` 与 `a-*`）。
2. **不要**新建 Element Plus 页面；新页面一律 Ant Design Vue。
3. `src/assets/styles/index.css` 中「Ant Design Vue reset 兼容层」段落
   （`html { line-height: normal; }` / `h1~h6 { font-weight: 700; }` / `p { margin: 1em 0; }`）
   是为**保持存量 Element Plus 页面排版不变**而加的；
   存量页面全部迁移完成后，**可以整段删除**（连同上方注释）。
4. `src/main.ts` 的引入顺序是 `ant-design-vue/dist/reset.css` 在前、`./assets/styles/index.css` 在后。
   **不要调换顺序**，否则存量页面观感会变。
5. `src/App.vue` 里仍保留 `<el-config-provider :locale="zhCn">` 包裹存量页面；
   迁移完成后与 Element Plus 依赖一并移除。
6. 迁移存量页面是**后续独立任务**，不在当前任务里顺手做。

## 12. 修改前 / 提交前自检

**修改前：**

1. `git status` 看有没有未提交改动；别人正在改的文件不要碰。
2. 读要改的现有代码，按现有结构与命名写，不要另起一套风格。
3. 确认改动在你被授权的文件范围内。

**完成后（必须执行并报告真实结果）：**

```powershell
cd D:\workspace\oa-system\frontend
npm.cmd run build     # = vue-tsc --noEmit && vite build
npm.cmd test          # 涉及逻辑改动时
```

- 构建失败时必须判断原因：是自己引入的，还是别人未提交改动导致；
- 不得以“文档改动不影响构建”为由跳过：本次改动如果引用了不存在的路径/命令，同样算错误；
- 报告里写清「已验证」与「未验证」，不要含糊。

## 13. 相关文档

- [`../AGENTS.md`](../AGENTS.md) —— 仓库级协作规范（Git 红线、边界红线、UI 技术栈红线）
- [`../docs/frontend/ant-design-vue.md`](../docs/frontend/ant-design-vue.md) —— Ant Design Vue 使用手册（版本、主题、组件写法、**已知限制**）
- [`README.md`](README.md) —— 前端启动、真实接口调用与登录态说明
