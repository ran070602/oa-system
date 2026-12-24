# OA V1 前端「五个一级页面 + 应用外壳重做」独立验证报告

| 项 | 值 |
|---|---|
| 任务 | task-8（V1：独立验证五个页面与外壳重做） |
| 验证方 | `ui-verifier`（独立于实现方，未参与本次改动） |
| 验证时间 | 2026-11-05 20:08 – 20:40（Asia/Shanghai） |
| 仓库 / 分支 | `D:\workspace\oa-system-frontend` / `feature/oa-frontend` |
| 基线 commit | `b71a974`（`feat(frontend): add authenticated OA application shell`）；**工作区有大量未提交改动**（见 §1.1） |
| 运行环境 | Windows / Node（随 DSH 提供）/ npm；Playwright 1.64 `channel: 'msedge'`，headless 同时补跑 **headed** 对照 |
| 验证范围 | 任务书列出的 7 项；**不含**设计稿像素级比对、真实后端模式（`VITE_API_MODE=real`） |
| 本次写入 | 仅本文件。未改任何源码、测试、配置、`AGENTS.md`，未执行 git 写操作，未运行 `npm install` |

> **历史记录（2026-11-05）**：本文是当时在 `D:\workspace\oa-system-frontend`（基线 `b71a974`）上的验证快照，
> 结论与日期均未改动。此后代码已变化，以下几条不再适用于当前仓库：
> (1) S2-1 的根因规则已改为 `html, body, #app { min-width: min(1024px, 100%); ... }`
> （`frontend/src/assets/styles/index.css:18`，提交 `01e44fa`）；
> (2) S3-1 的 `--oa-space-base` 在 `frontend/src` 中已无任何引用，`css-variables.ts:49-54`
> 已完整映射 `--oa-space-xs/sm/md/-/lg/xl`。
> 另：运行时 Mock 模式与 `VITE_API_MODE` 已在提交 `ebd45fe` 中删除，§1/§10 提到的
> `tests/runtime.spec.ts`、`tests/mock-auth.spec.ts` 已不存在。
> (3) §5「审计文件集」与 §9 的 S3-6 引用的 `src/components/OaPageHero.vue`（含 `OaPageHero.vue:40`、
> 该文件属于 §5 的 17 个审计文件之一）已在提交 `e92ad6c`「全站移除页面顶部卡片（OaPageHero）」
> 中删除；`src/components/` 现存 `OaDemoNotice.vue`、`OaGlobalSearch.vue`（顶栏全局搜索，
> 提交 `cc1f2d8`）、`OaPanelCard.vue`、`OaShortcutCard.vue`、`OaStatCard.vue`。
> (4) §0 的「`npm test` **28/28 通过**（8 文件）」是当时口径。当前 `npm.cmd test` 跑 **22 个**
> 单元 `.spec.ts`：`access`、`antd-integration`、`approval-merge`、`approval-operation`、
> `auth-store`、`collaboration`、`contacts-api`、`expense`、`http-auth`、`im-store`、`im-utils`、
> `leave-api`、`leave-rules`、`login-view`、`notification-store`、`notification-utils`、
> `organization`、`profile-rules`、`search-utils`、`staff-application`、`theme-css-variables`、
> `travel-errors`
> （`vite.config.ts` 的 `test.exclude` 排除 `tests/e2e/`、`tests/production/`、`tests/real/`）。

---

## 0. 结论总表

| # | 验收项 | 结论 | 一句话证据（全部由我本人运行得到） |
|---|---|---|---|
| 1 | 可构建可测试 | **PASS** | `npm run build` 退出码 **0**（`✓ 4281 modules transformed` / `✓ built in 2.00s`）；`npm test` **28/28 通过**（8 文件）；`npx playwright test tests/e2e/login.spec.ts` **6/6 通过** |
| 2 | 最小宽度不溢出 | **PARTIAL** | headless（任务书指定口径）4 个宽度 × 5 页面共 20 组 `documentElement.scrollWidth - clientWidth` **全部 = 0**；**headed 真实浏览器 1024px 下 = 15px（横向滚动条）**，1280/1440/1920 = 0 |
| 3 | 同一页面不混用两套组件库 | **PASS** | 5 个页面 EP 严格选择器 **0**、classList token **0**、`el-*` 标签 **0**、未解析自定义标签 **[ ]**；同一页 `[class*="el-"]` 宽松选择器命中 5 个，**样本全部是 `ant-table-row ant-table-row-level-0`**（证实已知假阳性） |
| 4 | 合规审计（色值 / `any` / `el-*` / `!important`） | **PASS（附 2 条 S3）** | 审计范围内硬编码 hex / `rgba(` **仅出现在 `theme/tokens.ts`**（令牌源头，允许）；`any` **0**、`!important` **0**、`el-*` **0**；另发现 `--oa-space-base` 未定义（静默失效）与一处过时注释 |
| 5 | 演示数据必须被标注 | **PASS** | 5/5 页面均有可见标注：dashboard / approvals 用 `<OaDemoNotice>`，apply 用 7 个「开发中」标签 + 脚注，contacts 用 Mock 提示 + 「消息功能开发中」+ 2×「未提供」，profile 用「接口尚未提供」+ 4×「未提供」；外壳顶栏另有全局「Mock 模式」标签 |
| 6 | 存量页面未被破坏 | **PASS** | `/organization/departments`、`/organization/employees`（E001）与不存在路径均正常渲染、无白屏、**0 条 JS 控制台错误**；404 文案命中「404 没有找到你要访问的页面」；唯一控制台 error 是 `/favicon.ico` 404（存量，见 S3-4） |
| 7 | 无障碍基础 | **PASS（附 2 条 S3 观察）** | 5 个页面各自**恰好 1 个可见 `<h1>`**；外壳 3 个图标按钮均有中文 `aria-label`（收起导航 / 消息通知 / 帮助中心）；5 个页面**所有按钮在可访问性树中都有非空名字**（nameless=0）；唯一数据表格（审批中心）有 **7 个 `thead th`** |

**总体结论：可以合并（建议先消化 S2-1）。** 详见 §11。

---

## 1. 验证方法与可复现性

### 1.1 工作区状态（先看 git，符合仓库规范第 4 节）

```powershell
cd D:\workspace\oa-system-frontend
git status --porcelain
git branch --show-current
git log --oneline -3
```

原始输出（节选）：

```text
 M frontend/src/layouts/AppLayout.vue
 M frontend/src/router/index.ts
 M frontend/src/router/navigation.ts
 M frontend/src/views/dashboard/DashboardView.vue
 M frontend/src/views/profile/ProfileView.vue
 M frontend/src/assets/styles/index.css
 D frontend/src/views/approval/ApprovalPlaceholderView.vue
?? frontend/src/components/
?? frontend/src/theme/
?? frontend/src/views/apply/
?? frontend/src/views/approval/ApprovalCenterView.vue
?? frontend/src/views/contacts/
---BRANCH---
feature/oa-frontend
---HEAD---
b71a974 feat(frontend): add authenticated OA application shell
```

> ⚠️ 工作区里还混有**其他未提交改动**（登录页重做、`tests/real/`、`playwright.real.config.ts` 等）。
> 因此本报告对**现象**做陈述，对**归属**（是不是本次改动引入）只在下结论有证据时标明。
> 我全程未做任何 git 写操作。

### 1.2 独立 harness（放在系统 TEMP，不进入仓库）

任务书给的两个坑我都按提示规避，并在实现上做了加固：

1. **mock 模式刷新丢会话** → 登录 `page.goto('/login')` **只调用一次**，之后 5 个页面的导航全部用
   「点击侧栏菜单项」完成（SPA 导航），404 场景用 `history.pushState + popstate` 触发路由，
   全程零 `page.goto` 跳页。**未出现任何页面掉到 `/login` 的情况**（每个页面额外断言 `location.pathname`）。
2. **`[class*="el-"]` 假阳性** → 三重判定：严格选择器 `[class^="el-"], [class*=" el-"]`、`classList` token
   （`classList.contains` 语义等价但更精确）、标签名 `el-*`；同时**故意保留**宽松选择器计数做对照。

harness 文件（均在 TEMP，不污染仓库）：

```text
%TEMP%\oa-verify\node_modules          → junction 到 frontend\node_modules（让 @playwright/test 可解析）
%TEMP%\oa-verify\pw.config.mjs         → 端口 5191，msedge，testDir=TEMP\oa-verify\specs
%TEMP%\oa-verify\specs\ui-v1-verify.spec.ts   → 6 个用例：4 宽度 × 5 页面 + 外壳 a11y + 存量/404
%TEMP%\oa-verify\pw2.config.mjs / specs2\probe2.spec.ts  → 端口 5192：AX 名 / 404 来源 / 表头 / 截图
%TEMP%\oa-verify\pw3.config.mjs / pw3h.config.mjs / specs3\probe3.spec.ts → 端口 5193（headless）/ 5194（headed）
%TEMP%\oa-verify\out\*.json            → 原始证据（width-1024/1280/1440/1920.json、shell-a11y.json、legacy-and-404.json、probe2.json）
%TEMP%\oa-verify\out\shot-*-1440.png   → 5 个页面 1440px 截图
```

### 1.3 harness 迭代记录（如实披露，避免把工具问题当成产品问题）

第一次跑 harness 时 4 个宽度用例失败，报错全部是同一类：

```text
Error: [1024px approvals-todo] 无文本按钮缺少 aria-label/title: ant-pagination-item-link
Error: [1024px contacts] 无文本按钮缺少 aria-label/title: ... ant-input-search-button ant-btn-icon-only
```

排查结论：**这是我的检查方法不对，不是产品缺陷**。这两类按钮没有 `aria-label` 属性，
但它们的可访问名来自内部图标的 `aria-label`（`left` / `right` / `search`），在可访问性树里**是有名字的**。
改用 Playwright 自己的可访问性树（`locator.ariaSnapshot()`）复算后，5 个页面 `namelessButtons = 0`。
修正方法后重跑，6/6 通过。该排查过程本身产出了 S3-5（英文图标名进入可访问名）这条观察。

另外，任务书建议的 `page.getByRole('menuitem', { name: '…' }).click()` **不能带 `exact: true`**：实测

```text
menuNames={"工作台":{"menuitemExact":0,"menuitemLoose":1},"审批中心":{"menuitemExact":0,"menuitemLoose":1},
           "发起申请":{"menuitemExact":0,"menuitemLoose":1},"组织通讯录":{"menuitemExact":0,"menuitemLoose":1},
           "个人中心":{"menuitemExact":0,"menuitemLoose":1},"组织架构":{"menuitemExact":0,"menuitemLoose":0}}
```

原因：菜单项的可访问名是 `"home 工作台"`（图标 `role="img" aria-label="home"` 参与了名字计算），
`exact: true` 命中 0 个，`click()` 会一直等到用例超时（我第一次就这么挂掉的）。
harness 最终用 `.oa-sider__menu > li.ant-menu-item` + `hasText` 定位，稳定可复现。

---

## 2. 第 1 项：可构建可测试

### 命令与原始输出

```powershell
cd D:\workspace\oa-system-frontend\frontend
npm.cmd run build      # = npm run typecheck && vite build
```

```text
> frontend@1.0.0 build
> npm run typecheck && vite build

> frontend@1.0.0 typecheck
> vue-tsc --noEmit

vite v8.3.5 building client environment for production...
transforming...
✓ 4281 modules transformed.
rendering chunks...
computing gzip size...
dist/assets/DashboardView-BPc5XhR9.css             3.26 kB │ gzip:  0.81 kB
dist/assets/ApprovalCenterView-CcAUaZ0K.js       187.88 kB │ gzip: 56.01 kB
dist/assets/index-B-ucvcfo.js                    240.49 kB │ gzip: 83.65 kB
✓ built in 2.00s
EXITCODE=0
```

`vue-tsc --noEmit` 无任何输出（`strict: true` 下零类型错误），vite 构建成功，**退出码 0**。

```powershell
npm.cmd test           # vitest run
```

```text
 RUN  v5.1.0 D:/workspace/oa-system-frontend/frontend

 ✓ tests/organization.spec.ts (2 tests) 120ms
 ✓ tests/runtime.spec.ts (2 tests) 12ms
 ✓ tests/mock-auth.spec.ts (1 test) 144ms
 ✓ tests/auth-store.spec.ts (7 tests) 40ms
 ✓ tests/http-auth.spec.ts (6 tests) 53ms
 ✓ tests/access.spec.ts (3 tests) 7ms
 ✓ tests/login-view.spec.ts (1 test) 86ms
 ✓ tests/antd-integration.spec.ts (6 tests) 469ms

 Test Files  8 passed (8)
      Tests  28 passed (28)
   Duration  13.78s
EXITCODE=0
```

```powershell
npx playwright test tests/e2e/login.spec.ts --reporter=list
```

```text
Running 6 tests using 1 worker

  ok 1 tests\e2e\login.spec.ts:22:1 › 未登录重定向登录页并可快捷填写三个账号 (2.8s)
  ok 2 tests\e2e\login.spec.ts:33:1 › 普通员工登录后没有管理员菜单，认证信息只在内存 (2.2s)
  ok 3 tests\e2e\login.spec.ts:46:1 › Mock 模式刷新后因没有 HttpOnly Cookie 回到登录页 (2.1s)
  ok 4 tests\e2e\login.spec.ts:54:1 › 退出调用成功后回到登录页且不留下持久化凭据 (2.2s)
  ok 5 tests\e2e\login.spec.ts:63:1 › 管理员登录后可以访问组织管理 (2.3s)
  ok 6 tests\e2e\login.spec.ts:72:1 › 一个标签页退出后同步清理同源的其他标签页 (10.9s)

  6 passed (27.6s)
EXITCODE=0
```

**结论：PASS。** 三项命令退出码均为 0，失败数 0。
（注：我只跑了任务书指定的 `tests/e2e/login.spec.ts`，未跑 `npm run test:browser` 全量、未跑 `tests/production/*` 与 `tests/real/*`——后者需要真实后端。见 §10。）

---

## 3. 第 2 项：最小宽度不溢出

### 3.1 headless（任务书指定口径）

harness：msedge / mock 模式 / 登录 E001 / 1280×900…1024×900 视口 / **全程点击侧栏导航**，
对 `/dashboard`、`/approvals/todo`、`/apply`、`/contacts`、`/profile` 断言
`document.documentElement.scrollWidth - clientWidth <= 0`。

```powershell
cd D:\workspace\oa-system-frontend\frontend
npx playwright test --config "C:\Users\JJ\AppData\Local\Temp\oa-verify\pw.config.mjs"
```

```text
Running 6 tests using 1 worker

  ok 1 ... › 分辨率 1024px：五个一级页面 溢出/组件库/演示标注/无障碍 (7.2s)
  ok 2 ... › 分辨率 1280px：五个一级页面 溢出/组件库/演示标注/无障碍 (5.2s)
  ok 3 ... › 分辨率 1440px：五个一级页面 溢出/组件库/演示标注/无障碍 (4.7s)
  ok 4 ... › 分辨率 1920px：五个一级页面 溢出/组件库/演示标注/无障碍 (4.3s)
  ok 5 ... › 外壳无障碍 / 侧栏菜单结构 / EP 假阳性对照 / CSS 变量健全性（1440px） (3.3s)
  ok 6 ... › 存量页面与 404 回归（E001，1440px，SPA 导航） (5.7s)

  6 passed (35.6s)
EXITCODE=0
```

断言值（来自 `out/width-*.json`，20 组全量）：

```text
1024px | dashboard      | deDelta=0 | bodyDelta=0 | contentDelta=0
1024px | approvals-todo | deDelta=0 | bodyDelta=0 | contentDelta=0
1024px | apply          | deDelta=0 | bodyDelta=0 | contentDelta=0
1024px | contacts       | deDelta=0 | bodyDelta=0 | contentDelta=0
1024px | profile        | deDelta=0 | bodyDelta=0 | contentDelta=0
（1280 / 1440 / 1920 三档完全相同：deDelta=0 / bodyDelta=0 / contentDelta=0）
```

**结论：headless 下 PASS，20/20 组横向溢出 0px。**

### 3.2 headed 真实浏览器对照 —— 1024px 实际溢出 15px

headless Chromium **不占位经典滚动条**（实测 `window.innerWidth - documentElement.clientWidth = 0`，
尽管 `body.scrollHeight > innerHeight`）。这会把「最小宽度 vs 滚动条占位」的问题藏起来，
所以我用 `headless: false` 的 msedge 复测了四个宽度：

```powershell
npx playwright test probe3.spec.ts --config "...\pw3h.config.mjs"   # headless: false, channel msedge
```

原始输出：

```text
{ "width": 1024, "innerWidth": 1024, "deClientWidth": 1009, "deScrollWidth": 1024, "delta": 15, "scrollbarReserved": 15, "htmlMinWidth": "1024px" }
{ "width": 1280, "innerWidth": 1280, "deClientWidth": 1265, "deScrollWidth": 1265, "delta": 0,  "scrollbarReserved": 15, "htmlMinWidth": "1024px" }
{ "width": 1440, "innerWidth": 1440, "deClientWidth": 1425, "deScrollWidth": 1425, "delta": 0,  "scrollbarReserved": 15, "htmlMinWidth": "1024px" }
{ "width": 1920, "innerWidth": 1920, "deClientWidth": 1905, "deScrollWidth": 1905, "delta": 0,  "scrollbarReserved": 15, "htmlMinWidth": "1024px" }
```

补充 headless 同项对照（证明 headless 是 0 占位）：

```text
{ "width": 1009, "innerWidth": 1009, "deClientWidth": 1009, "deScrollWidth": 1024, "delta": 15, "scrollbarReserved": 0 }
{ "width": 1024, "innerWidth": 1024, "deClientWidth": 1024, "deScrollWidth": 1024, "delta": 0,  "scrollbarReserved": 0 }
{ "width": 1039, "innerWidth": 1039, "deClientWidth": 1024, "deScrollWidth": 1024, "delta": 0,  "scrollbarReserved": 0 }
```

**根因**（`frontend/src/assets/styles/index.css:15`，`git show HEAD:` 已验证该行在基线 commit 就存在，
**不是本次改动引入**）：

```css
html, body, #app { min-width: 1024px; min-height: 100%; margin: 0; }
```

经典滚动条占 15px 时，1024px 窗口的布局视口只有 1009px，而 `html` 的 `min-width: 1024px`
强制文档宽度为 1024px → `scrollWidth(1024) - clientWidth(1009) = 15` → 出现横向滚动条。
数学上：**窗口宽度 ≤ 1038px 且使用经典滚动条时必然溢出**（`min-width 1024 > 宽度 − 15`）。

未出现横向滚动的部分（内容本身）是干净的：`bodyDelta=0`、`.oa-content` 的 `contentDelta=0`，
即**页面内容没有任何横向溢出，溢出完全来自这条全局 `min-width` 规则**。

**结论：PARTIAL。**
- 1280 / 1440 / 1920：两种模式都 PASS；
- 1024：headless PASS（0px）、**headed FAIL（15px）**。
- 归属：**存量问题（基线 commit 已存在）**，但本次验收标准恰好卡在 1024px，因此按「不得放宽标准」如实记为未通过项（S2-1）。

---

## 4. 第 3 项：同一页面不混用两套组件库

同一 harness 采集，判定三重并行（严格选择器 / `classList` token / 标签名），并额外断言
「DOM 中不应出现未解析的连字符标签」：

```text
1024px | dashboard      | epStrict=0 | epToken=0 | epTag=0 | epLoose=0 | customTags=[] 
1024px | approvals-todo | epStrict=0 | epToken=0 | epTag=0 | epLoose=5 | customTags=[] 
1024px | apply          | epStrict=0 | epToken=0 | epTag=0 | epLoose=0 | customTags=[] 
1024px | contacts       | epStrict=0 | epToken=0 | epTag=0 | epLoose=0 | customTags=[] 
1024px | profile        | epStrict=0 | epToken=0 | epTag=0 | epLoose=0 | customTags=[] 
（1280 / 1440 / 1920 三档与 1024 完全一致）
```

**已知假阳性的实证**（1440px，审批中心页）：

```text
epFalsePositive = {
  "looseCount": 5,                       ← 宽松选择器 [class*="el-"]
  "looseSamples": ["ant-table-row ant-table-row-level-0", ... ×5],
  "strictCount": 0,                      ← 严格选择器 [class^="el-"], [class*=" el-"]
  "classTokenCount": 0                   ← classList token 判定
}
```

5 个宽松命中**全部**是 `ant-table-row ant-table-row-level-0`（`level-0` 里的 `el-`），
与任务书预警一致；严格判定为 0。**如果按宽松口径写断言，这 5 个假阳性会让结论完全反过来。**

未解析自定义标签（`tagName` 含 `-` 的元素）在 5 个页面的 4 个宽度下**全部为 `[]`**，
即没有出现 `a-layout-sider`、`oa-page-hero` 这类渲染失败的标签；
`resolveWarnings`（`Failed to resolve component` 控制台告警）也全部为 `[]`。

harness 同时记录了每个页面所在的整份 DOM（**包括外壳**：侧栏、顶栏、下拉浮层容器），
所以结论覆盖「外壳 + 5 个页面」整体，不只是页面正文。

**结论：PASS。**

> 共存期说明：`/organization/*` 存量页里仍有大量 EP 节点（严格选择器 47 / 201 个），
> 那是 `frontend/AGENTS.md` 第 11 节明确允许的历史遗留；本次 5 个新页面为 0，符合「新页面一律 Ant Design Vue」。

---

## 5. 第 4 项：合规审计

审计文件集（本次新增/改写的源文件，共 17 个）：
`src/components/{OaPageHero,OaStatCard,OaPanelCard,OaDemoNotice}.vue`、
`src/layouts/AppLayout.vue`、
`src/views/dashboard/DashboardView.vue`、`src/views/approval/ApprovalCenterView.vue`、
`src/views/apply/{ApplyCenterView,ApplyStubView}.vue`、`src/views/apply/apply-catalog.ts`、
`src/views/contacts/ContactsView.vue`、`src/views/profile/ProfileView.vue`、
`src/theme/{tokens,css-variables,index,approval-status}.ts`、`src/theme/OaThemeProvider.vue`。

### 5.1 硬编码 hex / `rgba(`

```text
pattern: #[0-9a-fA-F]{3,8}\b         include: *.{vue,ts}   path: frontend/src   → Found 53 matches
pattern: \brgba?\(                    include: *.{vue,ts}   path: frontend/src   → Found  8 matches
```

**53 + 8 个命中全部位于 `frontend/src/theme/tokens.ts`**（令牌源头，任务书明确允许），
逐行示例：`tokens.ts:15 primary: '#1f5ed6'`、`tokens.ts:133 siderItemBgHover: 'rgba(255, 255, 255, 0.08)'`、
`tokens.ts:355 boxShadow: '0 4px 16px rgba(28, 55, 92, 0.08)'`。

- `src/components/*.vue`、`AppLayout.vue`、5 个页面、`theme/css-variables.ts`：**0 处**（全部走 `var(--oa-*)` 或令牌常量）。
- `theme/css-variables.ts` 本身是 `tokens.ts` → CSS 变量的映射，**没有一个字面量色值**。

### 5.2 `any`

```text
pattern: \bany\b   include: *.{vue,ts}   path: frontend/src   → No matches found
```

**整个 `frontend/src`（不止审计范围）零 `any`**，`tsconfig` 的 `strict: true` 下 `vue-tsc` 通过。

### 5.3 `el-*` 组件标签

```text
pattern: <el-[a-zA-Z0-9-]+   include: *.{vue,ts}   path: frontend/src   → Found 37 matches
```

命中文件为 `App.vue`、`views/auth/LoginView.vue`、`views/error/{ForbiddenView,NotFoundView}.vue`、
`views/organization/{EmployeeView,DepartmentView}.vue` —— **全部是存量未迁移文件**（`App.vue` 的
`<el-config-provider>` 是 `frontend/AGENTS.md` §11.5 明确保留的），
**审计文件集内 0 命中**。

### 5.4 `!important`

```text
pattern: !important   include: *.{vue,ts,css}   path: frontend/src   → No matches found
```

**整个 `frontend/src` 零 `!important`。**

### 5.5 审计中额外发现（不在 4 个小项里，但同属「主题唯一来源」合规）

| 编号 | 位置 | 事实 | 级别 |
|---|---|---|---|
| S3-1 | `src/views/approval/ApprovalCenterView.vue:937` | 使用 `margin-bottom: var(--oa-space-base)`，但 `css-variables.ts` **只映射了 `--oa-space`，没有 `--oa-space-base`** | S3 |
| S3-2 | `src/views/dashboard/DashboardView.vue:346` | 注释写「只用 css-variables.ts 里真实存在的间距变量（-xs / -md / -xl 目前没有映射）」，而 `css-variables.ts:36-41` **已经全部映射** → 注释过时 | S3 |
| S3-6 | `src/theme/tokens.ts:112,114,118` | `oaLayout.pagePaddingInline / pagePaddingBlock / contentMaxWidth` 三个令牌**全仓库零引用**；`AppLayout.vue:327` 与 `OaPageHero.vue:40` 的内边距写字面量 `20px 24px` | S3 |

S3-1 的运行时证据（同一 harness 采集）：

```text
cssVarSpaceBase : ""        ← 未定义（空字符串）
cssVarSpace     : "16px"    ← 实际存在的名字是这个
cssVarSpaceSm   : "8px"   cssVarSpaceLg: "24px"   cssVarSpaceXl: "32px"
cssVarSpaceXs   : "4px"   cssVarSpaceMd: "12px"
tabsNavMarginBottom : "0px" ← .ant-tabs-nav 的计算值：声明被静默丢弃（意图 16px）
cssVarFontDisplay: "24px"  cssVarRadius: "8px"  cssVarSiderWidth: "208px"
```

`--oa-space-base` 未定义 → `var()` 无回退值 → 该声明在计算值阶段失效，`.ant-tabs-nav` 的
`margin-bottom` 变成初始值 `0px`（意图是 16px）。视觉影响当前很轻微（组件库自身默认也是 0），
但这类「写了不存在的变量」会**静默失效**，正是 `css-variables.ts` 注释里警告的场景，应修。

> 范围外补充（**不列为本次缺陷**）：hex 字面量还出现在 `src/assets/styles/index.css`（33 处），
> 集中在 `:root` 兜底（`--oa-primary: #1f5ed6`，注释说明是脚本执行前的兜底 + 单测兜底）
> 与登录页调色板（`--login-*`、`--el-color-primary*`，注释说明与 `tokens.ts` 同步、EP 共存期必需）。
> 该文件不在任务书给的审计文件清单内，且登录页样式与其他未提交改动混在同一工作区，
> 我不做归属判断，仅陈述事实。

---

## 6. 第 5 项：演示数据必须被标注（产品红线）

逐个页面采集「可见文本中的标注词命中情况」+ 可见 `a-alert` 文本（1440px，原始 JSON 为 `out/width-1440.json`）：

| 页面 | 是否有可见标注 | 原始证据（命中词:次数） | 可见提示原文 |
|---|---|---|---|
| `/dashboard` | ✅ 有 | `演示数据:1 尚未提供:1 未提供:1` | `本页包含演示数据，对应的后端接口尚未提供，不代表真实业务数据。` |
| `/approvals/todo` | ✅ 有 | `演示数据:1 尚未提供:1 未提供:1` | `审批中心的列表、审批进度与审批历史均为演示数据，后端审批接口尚未提供，不代表真实业务数据。` |
| `/apply` | ✅ 有 | `开发中:7 未接入:1` | 每张类型卡右上角 `<a-tag color="warning">开发中</a-tag>` ×7 + 页脚 `所有申请业务均未接入后端，点击进入的是空壳页：当前不提供表单填写、提交与审批流转。` |
| `/contacts` | ✅ 有 | `演示数据:1 演示模式:1 尚未接入:1 开发中:1 未接入:1 未提供:2 Mock:1` | ① `当前为 Mock 演示模式，通讯录展示的是接口层返回的演示数据。` ② `消息功能开发中 / 站内消息尚未接入后端，输入框与发送按钮暂不可用。` |
| `/profile` | ✅ 有 | `尚未提供:1 未提供:4` | `个人信息接口尚未提供，下方资料来自当前登录会话；手机号与邮箱会话中没有，显示为「未提供」。` |

另外，**外壳顶栏在 5 个页面上都渲染了全局「Mock 模式」标签**（`headerMockTag = ["Mock 模式"]`），
这是最外层的模式提示。

结构化标注组件的使用情况（区分「共享组件」与「页面内提示」，供一致性参考）：

- `dashboard`、`approvals/todo`：使用共享组件 `<OaDemoNotice>`（`.oa-demo-notice` 计数 = 1，可见）；
- `apply`、`contacts`、`profile`：使用页面内 `a-alert` / `a-tag` 标注（`.oa-demo-notice` 计数 = 0）。

两者都**可见且语义准确**。特别地 `contacts` 的「电话/邮箱：未提供」与 `profile` 的「手机号/邮箱：未提供」
是「宁可不显示也不编造」的正确做法——演示数据没有冒充真实业务数据。

**结论：PASS（5/5 页面均有可见标注，红线守住）。**
唯一一致性建议（S3-7）：三个页面没用共享的 `OaDemoNotice`，文案口径不统一，后续可收敛。

---

## 7. 第 6 项：存量页面未被破坏

同一 harness 的用例 6（E001、1440px、SPA 导航；`/organization/*` 走「组织架构 → 部门管理/员工管理」菜单点击）：

```text
/organization/departments  heading=["部门管理"] deDelta=0 textLen=103 contentH=844 epStrict=47  antNodes=35 theadTh=[0]   err=0
   bodySample="部门管理 查看企业部门层级和负责人信息 Mock 数据 总部 技术部 人力资源部 财务部 筹备部 部门信息 部门名称 总部 部门编码 HQ 上级部门 — 部门负责人 总部负责人 员工数量 2（Mock）"
/organization/employees    heading=["员工管理"] deDelta=0 textLen=493 contentH=844 epStrict=201 antNodes=35 theadTh=[6,0] err=0
   bodySample="员工管理 按员工姓名和所属部门查询在职员工 15 人 Mock 数据 … E001 总部负责人 总部 系统管理员 在职 查看 E005 行政专员 …"
notFound = { "actualPath": "/definitely-not-a-real-route-xyz",
             "bodyText": "404 没有找到你要访问的页面 返回工作台",
             "has404": true, "contentHeight": 900, "epStrictCount": 6, "antCount": 0, "consoleErrors": [] }
```

- 两个存量页都正常渲染（`contentHeight=844`，有实际文本 103 / 493 字），**无白屏**；
- 标题、Mock 数据标注、员工表格 6 列表头、15 条数据都在（`antNodes=35` 是 antd 外壳 + EP 页面共存，符合共存期约定）；
- **0 条 JS 控制台错误 / pageerror**；
- 不存在的路径落 404，文案与返回按钮都在，无白屏、无报错。

关于控制台错误，必须说清楚一条**唯一的** error：

```text
{"text":"Failed to load resource: the server responded with a status of 404 (Not Found)",
 "type":"error","url":"http://127.0.0.1:5191/favicon.ico","line":0,"phase":"login"}
```

- 它发生在**首次加载登录页**阶段（`phase: "login"`），URL 是 `/favicon.ico`；
- 5 个 V1 页面在 4 个宽度下的 `consoleErrors` 全部为 `[]`；
- `badResponses=[]`、`failedRequests=[]`（除 favicon 外没有任何 4xx/5xx 或失败请求）；
- `frontend/index.html` **没有 favicon link**，且 `git show HEAD:frontend/index.html` 与工作区一致
  （本次未改 index.html）→ **存量问题、非本次回归**，记为 S3-4。

**结论：PASS。**

---

## 8. 第 7 项：无障碍基础

### 8.1 每页恰好一个 `<h1>`

```text
1024/1280/1440/1920 × 5 页面：h1 = 1/1（可见数/总数 均为 1）
```

各页 `h1` 文案（1440px）：`我的工作台` / `审批中心` / `发起申请` / `组织通讯录` / `个人中心`；
标题层级也合理（`apply` 用 h2 分组 + h3 卡片名，`contacts` 用 h2 分区）：

```text
apply      headings=[h1 发起申请, h2 差旅类, h3 出差, h3 差旅报销, h2 财务类, h3 费用报销, h2 人事类, h3 请假, h3 加班, h3 转正, h3 离职]
contacts   headings=[h1 组织通讯录, h2 组织架构, h2 员工列表, h2 员工信息, h2 总部负责人]
dashboard  headings=[h1 我的工作台, h2 我的日程, h2 个人待办, h2 考勤信息, h2 我的消息]
```

### 8.2 侧栏 / 外壳图标按钮有 `aria-label`

```text
dashboard      iconButtons=3 → {"oa-icon-button","ariaLabel":"收起导航"}, {"oa-icon-button ant-dropdown-trigger","ariaLabel":"消息通知"}, {"oa-icon-button","ariaLabel":"帮助中心"}
（5 个页面上的 3 个外壳按钮完全相同；1440px 截图亦可见这三个按钮）
```

### 8.3 所有按钮在可访问性树里都有名字

用 Playwright 的 AX 树（`ariaSnapshot`）复算 5 个页面的**全部可见按钮**：

```text
dashboard      buttons=6  nameless=0   names=["收起导航","消息通知","帮助中心","总 总部负责人 down","查看全部","查看全部"]
approvals-todo buttons=17 nameless=0   names=["收起导航","消息通知","帮助中心","总 总部负责人 down","+ 发起申请","审 批","查看详情"×5组,"left"[disabled],"right"[disabled]]
apply          buttons=4  nameless=0   names=["收起导航","消息通知","帮助中心","总 总部负责人 down"]
contacts       buttons=18 nameless=0   names=["收起导航","消息通知","帮助中心","总 总部负责人 down","search","总 总部负责人 系统管理员",…10个员工项…,"left"[disabled],"right","发 送"[disabled]]
profile        buttons=5  nameless=0   names=["收起导航","消息通知","帮助中心","总 总部负责人 down","edit 编辑"]
```

`namelessButtons = 0`（5 个页面 × 4 个宽度）。

### 8.4 表格有表头

```text
dashboard      antTable=0  tables=[]
approvals-todo antTable=1  tables=[{inAnt:true, theadTh:7, allTh:7, tbodyTh:0}]   ← 7 列表头：申请类型/申请人/标题·事由/当前节点/状态/提交时间/操作
apply          antTable=0  tables=[]
contacts       antTable=0  tables=[{inAnt:false,theadTh:0,allTh:0,tbodyTh:0}×2]     ← 组织架构树 + 员工列表，无数据表格（a-descriptions 的标签/内容是 td）
profile        antTable=0  tables=[{inAnt:false,theadTh:0,allTh:7,tbodyTh:7}]        ← bordered a-descriptions：7 个标签单元格为 th
```

唯一的数据表格页（审批中心）表头完整（7 列），列宽固定 + 长文本 `ellipsis`，符合规范。

**结论：PASS（附 2 条 S3 观察）。**
观察 S3-5：`.ant-pagination-item-link`、`a-input-search` 的图标按钮**没有 `aria-label` 属性**，
其可访问名来自组件库图标的 `aria-label`，因此读屏读到的是英文 `left` / `right` / `search`；
侧栏菜单项同理，可访问名是 `home 工作台`、`audit 审批中心` 这类「英文图标名 + 中文项名」。
属组件库默认行为、影响低，但如果之后要做无障碍整改，这是第一处要处理的（给装饰性图标加 `aria-hidden`）。

---

## 9. 问题清单（按 S1 / S2 / S3 分级）

### S1（阻断合并）：无

### S2（合并前需要决策或修复）

| 编号 | 问题 | 证据 | 归属 | 建议 |
|---|---|---|---|---|
| **S2-1** | 1024px 窗口 + 经典滚动条时，5 个页面都出现 **15px 横向滚动条**，「最小支持宽度 1024px 无横向滚动」不成立 | headed msedge：`innerWidth=1024, clientWidth=1009, scrollWidth=1024, delta=15, scrollbarReserved=15`；headless：`scrollbarReserved=0 → delta=0`（掩盖问题）。根因 `index.css:15 html, body, #app { min-width: 1024px }`；数学上窗口 ≤1038px 必然溢出 | **存量**（`git show HEAD:` 同一条规则已存在，非本次引入） | 二选一：① 把 `min-width: 1024px` 从 `html/body/#app` 移到内容容器（或降到 1008px），一行改动即可消除；② 明确把「最小支持宽度」写成 1039px+ 并接受 1024 下的滚动条。**同时建议把 harness 的 1024 断言改成 headed 或加 `--force-device-scale-factor` 对照**，否则 headless 永远测不出这个问题 |

### S3（不阻断，建议修）

| 编号 | 问题 | 证据 | 归属 |
|---|---|---|---|
| S3-1 | `ApprovalCenterView.vue:937` 使用未定义的 `var(--oa-space-base)`，声明被静默丢弃 | `cssVarSpaceBase=""`、`cssVarSpace="16px"`、`tabsNavMarginBottom="0px"`（意图 16px） | 本次改动 |
| S3-2 | `DashboardView.vue:346` 注释称 `-xs / -md / -xl` 未映射，实际 `css-variables.ts:36-41` 已映射 | 注释文本 vs `css-variables.ts` 行号 | 本次改动 |
| S3-3 | 表格行内「审批」按钮用 `type="primary" size="small"`，与 `frontend/AGENTS.md` §7「行内操作统一 `type="link"` + `size="small"`」不一致；同页 5 个主色按钮与页面唯一主 CTA「+ 发起申请」抢视觉焦点 | `{"cls":"ant-btn ant-btn-primary ant-btn-sm","axName":"审 批"}` ×5（1440px 截图可见） | 本次改动，**需 Lead 判定**（功能性无影响） |
| S3-4 | 缺少 favicon：首次加载产生 1 条 `/favicon.ico` 404 控制台 error | `{"url":"http://127.0.0.1:5191/favicon.ico","phase":"login"}`；`index.html` 无 favicon link，HEAD 亦然 | 存量（index.html 未改） |
| S3-5 | 分页/搜索/菜单图标按钮的可访问名来自图标 `aria-label`，读屏读英文（`left`/`right`/`search`；菜单项为 `home 工作台`） | `axName` 原始输出（§8.3、§1.3） | 组件库默认行为 + 本次外壳用法 |
| S3-6 | `oaLayout.pagePaddingInline / pagePaddingBlock / contentMaxWidth` 定义但零引用；对应内边距在 `AppLayout.vue`、`OaPageHero.vue` 写字面量 | `grep` 仅命中 `tokens.ts:112/114/118` | 本次改动 |
| S3-7 | 演示数据标注未统一走 `OaDemoNotice`：apply/contacts/profile 用页面内 `a-alert`/`a-tag`（均可见、语义准确） | `demoNotice` 计数 1/1/0/0/0，`markerHits`（§6 表） | 本次改动，一致性建议 |
| S3-8 | `AppLayout.vue:103` 在布局内部包了 `<a-config-provider :theme="oaSiderMenuTheme">`，与 `frontend/AGENTS.md` §4「业务页面不得再包 `a-config-provider`」字面冲突 | `tokens.ts:376-385` 有明确说明（外壳深色表面变体、唯一例外）；`AppLayout` 不是业务页面 | 本次改动的**已注释例外**，建议把这个例外写进 `frontend/AGENTS.md` 或 `docs/frontend/ant-design-vue.md` |

### 实现缺陷 vs 环境限制（明确区分）

- **实现缺陷 / 代码问题**：S2-1（存量规则与验收标准冲突）、S3-1、S3-2、S3-3、S3-6、S3-7、S3-8。
- **环境限制（不是产品缺陷）**：
  - headless Chromium **不占位经典滚动条**（`scrollbarReserved=0`），使 1024px 的真实溢出在自动化里不可见 → 我用 headed 复测才暴露，属**测试环境差异**；
  - `/favicon.ico` 404 由 Vite dev server 对未提供的 favicon 返回（S3-4），非业务请求；`badResponses=[]`/`failedRequests=[]` 证明没有别的坏请求；
  - `npx playwright test` 的 `[WebServer] Warning: The 'NO_COLOR' env is ignored...` 是 Node 环境变量告警，与应用无关；
  - 我未能验证的部分见 §10。
- **存量（本次改动之前就存在，且与本次目标无关）**：`min-width: 1024px` 规则、`index.html` 无 favicon、`/403` `/404` 页面仍用 Element Plus（`ForbiddenView.vue` / `NotFoundView.vue` 单行 `el-result`，本次范围外，且它们不在 `AppLayout` 内，不会与 antd 外壳混排）。

---

## 10. 未验证 / 范围外（不做「应该没问题」的推断）

| 项 | 状态 | 说明 |
|---|---|---|
| 设计稿像素级比对 | **未验证** | 仓库有 `docs/frontend/mockups/ui-v1-{1..5}-*.png`；我只做了 5 张 1440px 渲染截图的人工目视确认（布局、深色侧栏、标签、空态均正常），**未做像素/尺寸比对**，不在任务书 7 项内 |
| `VITE_API_MODE=real`（真实后端） | **未验证** | 全部验证在 mock 模式（`.env.development`）下完成；`npm run test:production`、`tests/real/*` 未运行（需要后端与真实环境） |
| 全量 `npm run test:browser` | **未运行** | 只按要求跑了 `tests/e2e/login.spec.ts` + 自建 harness |
| 键盘全链路 | **部分验证** | 验证了 AX 名、`apply` 卡片的 `:focus-visible` 样式与 `role="button"`/`tabindex="0"`/Enter/Space 处理（代码 + DOM），**未做 Tab 顺序与焦点陷阱的端到端验证** |
| 接口接入后的四态 | **无法验证** | 审批中心的 `fetchRows()` 恒为本地 `Promise.resolve`，`error` 分支实际不可达；dashboard 无请求（代码注释已说明）。接入真实接口后需重测异常态 |
| 非管理员视角 | **部分验证** | 我的 harness 只登录 E001；E003 的菜单隐藏与 `/403` 由 `tests/e2e/login.spec.ts` 覆盖（6/6 通过），我未独立复测 `/contacts`、`/apply`、`/profile` 在 E003 下的表现 |
| 浏览器兼容 | **未验证** | 仅 msedge（Chromium）；Firefox/Safari 未测 |

---

## 11. 独立判断

### 能否合并

**可以合并，但建议先把 S2-1 处理掉（或明确记为遗留）。**

判断依据：

1. **功能与规范主体是扎实的**：构建 0 错、单测 28/28、登录 e2e 6/6（均为我本人运行）；
   5 个页面在 4 个分辨率下内容零横向溢出、零 EP 节点、零未解析组件、零 JS 控制台错误。
2. **产品红线守住了**：5/5 页面对非真实数据都有可见标注，且 `contacts` / `profile` 对缺失字段
   明确显示「未提供」而不是编造数据——这是这批改动里我最认可的一点。
3. **S2-1 是存量规则与验收标准相撞**，不是这次重做引入的；但验收标准写的就是 1024px 无横向滚动，
   而真实浏览器在该宽度确实有 15px 滚动条。一行改动即可修复，趁着上下文还热，建议随本次一起修。
4. **S3 里只有 S3-1 是「真 bug」**（写了不存在的 CSS 变量、静默失效），其余是注释/一致性/规范字面偏离，
   不阻断合并。

### 剩余风险（按优先级）

1. **R1（中）**：`min-width: 1024px` 是全局规则，将来任何窄屏（如 1024 笔记本 + 经典滚动条、
   或浏览器缩放）都会复现 15px 滚动条；且**当前自动化测试口径测不出来**（headless 0 滚动条占位）。
   建议：修规则 + 在 harness 里补一条 headed 断言。
2. **R2（中）**：`--oa-space-base` 暴露了一个系统性缺口——**`tokens.ts` 与 `css-variables.ts` 的映射
   没有任何自动化校验**，变量名写错不会报错、也不会被 `vue-tsc` 发现，只会静默失效。
   建议加一个单测：断言页面/样式里出现的每个 `var(--oa-*)` 都能在 `themeCssVariables` 里找到
   （用 `grep` 全量比对即可，成本很低）。
3. **R3（低-中）**：审批中心的异常态目前不可达（`fetchRows` 是本地常量），接口接入时必须真的验证一次
   `a-result` 重试路径，否则「四态」只是看起来有。
4. **R4（低）**：S3-5 的英文图标可访问名、S3-3 的行内 primary 按钮，属于体验/规范层面的小偏差，
   可在无障碍专项或 UI 走查里一并处理。
5. **R5（低）**：工作区里混着多个未提交改动（登录页、`tests/real/`、`playwright.real.config.ts`…），
   合并时要注意提交范围，别把无关改动一起带进去（仓库规范第 5 节）。

---

## 附录 A：本次实际执行的命令清单

```powershell
# 0. 侦察
cd D:\workspace\oa-system-frontend
git status --porcelain ; git branch --show-current ; git log --oneline -3
git show HEAD:frontend/src/assets/styles/index.css | Select-String "min-width|:root"
git show HEAD:frontend/index.html
git diff --stat -- frontend/src/assets/styles/index.css
Get-Content frontend/.env.development            # 确认 VITE_API_MODE=mock / 演示账号开启

# 1. 构建 / 单测 / 登录 e2e（第 1 项）
cd D:\workspace\oa-system-frontend\frontend
npm.cmd run build                                 # EXITCODE=0
npm.cmd test                                      # 28 passed / 8 files, EXITCODE=0
npx playwright test tests/e2e/login.spec.ts --reporter=list    # 6 passed, EXITCODE=0

# 2~7. 独立 harness（4 宽度 × 5 页面 + 外壳 a11y + 存量/404）
npx playwright test --config "C:\Users\JJ\AppData\Local\Temp\oa-verify\pw.config.mjs"      # 6 passed, EXITCODE=0
# 补充探针：AX 可访问名 / favicon 404 来源 / 表头 / 截图
npx playwright test --config "C:\Users\JJ\AppData\Local\Temp\oa-verify\pw2.config.mjs"     # 1 passed
# 最小宽度与滚动条占位：headless / headed 对照
npx playwright test probe3.spec.ts --config "C:\Users\JJ\AppData\Local\Temp\oa-verify\pw3.config.mjs"   # headless
npx playwright test probe3.spec.ts --config "C:\Users\JJ\AppData\Local\Temp\oa-verify\pw3h.config.mjs"  # headed(msedge)

# 4. 合规审计（用 grep 工具，模式与范围见 §5）
#    #[0-9a-fA-F]{3,8}\b / \brgba?\( / \bany\b / <el-[a-zA-Z0-9-]+ / !important
#    path=frontend/src, include=*.{vue,ts} 与 *.{vue,ts,css}

# 证据整理
node "C:\Users\JJ\AppData\Local\Temp\oa-verify\summarize.cjs"   # 汇总 out/*.json → summary.txt
```

## 附录 B：原始证据文件

| 文件 | 内容 |
|---|---|
| `%TEMP%\oa-verify\out\width-{1024,1280,1440,1920}.json` | 每个宽度下 5 个页面的溢出/EP/标注/h1/按钮/表格/控制台原始值 |
| `%TEMP%\oa-verify\out\shell-a11y.json` | 侧栏菜单结构、可访问名对照、EP 假阳性对照、CSS 变量实测值 |
| `%TEMP%\oa-verify\out\legacy-and-404.json` | 两个存量页 + 404 的渲染与错误证据 |
| `%TEMP%\oa-verify\out\probe2.json` | 按钮 AX 名、表头结构、坏响应、控制台错误定位 |
| `%TEMP%\oa-verify\out\shot-{dashboard,approvals-todo,apply,contacts,profile}-1440.png` | 5 个页面 1440px 截图（人工目视确认） |
| `%TEMP%\oa-verify\summary.txt` | 上述 JSON 的汇总文本（本报告 §3–§8 的数据来源） |

> 这些文件在系统 TEMP，不在仓库内；仓库内本次只新增本报告一个文件。
