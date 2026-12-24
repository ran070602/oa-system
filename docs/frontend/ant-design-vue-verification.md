# Ant Design Vue 接入验证报告（独立验证）

| 项 | 值 |
|---|---|
| 任务 | task-3（M6：独立验证 Ant Design Vue 接入） |
| 验证方 | `verifier`（独立于实现方） |
| 验证时间 | 2026-11-05 15:39 – 16:15（Asia/Shanghai） |
| 仓库 / 分支 | `D:\workspace\oa-system-frontend` / `feature/oa-frontend` |
| 基线 commit | `b71a974`（`b71a97499cfeaec1fd2178267d8c3ab9cca7adf0`） |
| 运行环境 | Node v24.18.1 / npm 11.16.0 / Windows；Playwright `channel: 'msedge'`（本机可用） |
| 验证范围 | **仅「引入 Ant Design Vue 组件库」**（演示页 `/design-system` 已由 Lead 回撤，见下） |

> **范围变更说明**：本报告是**重做**后的版本。此前验证的是「新增 `/design-system` 演示页」那一版改动，
> 后经用户确认范围收窄为「只引入组件库」，Lead 已删除
> `frontend/src/views/design/`、回撤路由与侧栏菜单，并删除了我上一轮写的两个测试文件。
> 本报告的所有结论均来自**回撤之后**、由我**亲自运行**的命令输出。
> 上一轮在真实浏览器里测到的「antd 计算样式 = 品牌色」等证据已随页面删除而**不可复现**，
> 报告中不做为本轮结论使用。

> **历史记录（2026-11-05）**：本文是当时的验证快照，结论与日期均未改动。此后代码已变化，
> 以下两处描述的是当时状态而非当前状态：
> (1) §3d 的「产品里唯一使用的 antd 组件是 `a-config-provider`、全仓库 `<a-*>` 标签只有一处」
> —— 当前 `frontend/src/**/*.vue` 已有 503 处 `<a-*` 标签、分布在 40 个 `.vue` 文件里
> （`Select-String '<a-[a-z]'` 统计）；
> 全局主题 provider 仍只有 `src/theme/OaThemeProvider.vue:20` 一处，
> 另有 `src/layouts/AppLayout.vue:180` 的深色侧栏局部 `<a-config-provider>` 例外。
> (2) §4.4 的 `frontend/tests` 目录清单 —— `runtime.spec.ts`、`mock-auth.spec.ts` 已删除，
> 现有单元用例共 **22 个** `.spec.ts`：`access`、`antd-integration`、`approval-merge`、
> `approval-operation`、`auth-store`、`collaboration`、`contacts-api`、`expense`、`http-auth`、
> `im-store`、`im-utils`、`leave-api`、`leave-rules`、`login-view`、`notification-store`、
> `notification-utils`、`organization`、`profile-rules`、`search-utils`、`staff-application`、
> `theme-css-variables`、`travel-errors`
> （另有 `tests/e2e/`（含全局搜索的 `search.spec.ts`、人事三类的 `staff-applications.spec.ts`、
> 审批扩展动作的 `approval-operations.spec.ts`、费用报销的 `expense-apply.spec.ts`）、
> `tests/production/`、`tests/real/`，由各自的 npm 脚本或手工运行）。

---

## 0. 结论总表

| # | 验收标准 | 结论 | 一句话证据 |
|---|---|---|---|
| 1 | 版本正确、未新增第三套 UI 库 | **PASS** | 安装版本 `ant-design-vue@4.2.6`、`@ant-design/icons-vue@7.0.1`；`package.json` 仅新增这 2 行，`element-plus@2.14.7` 未出现在 diff 中 |
| 2 | 项目可正常构建 | **PASS** | `npm run build` → 退出码 **0**；`✓ 4276 modules transformed` / `✓ built in 1.57s` |
| 3a | 至少一个 antd 组件真实渲染（DOM） | **PASS** | 内联探针挂载后命中 9 个 `.ant-*` 类名、`.ant-btn`×3 / `.ant-tag`×3 / `.ant-table`×1，6/6 用例通过 |
| 3b | 全局主题生效 | **PASS**（2 条独立证据 + 1 条补充） | `oaTheme.token.colorPrimary === '#1f5ed6'`；组件内 `theme.useToken()` 实测 `colorPrimary=#1f5ed6;borderRadius=8;controlHeight=34`；cssinjs 注入的 `<style>` 中含 `#1f5ed6` |
| 4 | 存量页面 / 登录未被破坏 | **PASS** | vitest **40/40** 通过；Playwright `tests/e2e/login.spec.ts` **4/4** 通过；6 个存量文件 `git status` 全部 UNCHANGED；真实浏览器抽查兼容层生效 |
| 5 | 规范文档存在且非空 | **PASS** | `AGENTS.md`（7496 B / 68 行）、`frontend/AGENTS.md`（15833 B / 122 行）、`docs/frontend/ant-design-vue.md`（38610 B / 700 行） |
| 6 | 产物中能证明 antd 被打包 | **PASS** | `dist/assets/index-BOnTocfK.js` 内 `anticon`×14、`data-css-hash`×2、`#1f5ed6`×1、`条/页`×2；且**不存在**任何 `DesignSystemView-*` 产物 |

**总体结论：本次「仅引入 Ant Design Vue」的改动可以合并。** 详见第 8 节独立判断。

---

## 1. AC1 —— 版本与依赖面

### 命令

```powershell
cd D:\workspace\oa-system-frontend\frontend
# 逐个读 node_modules/<pkg>/package.json 的 version 字段
git -C D:\workspace\oa-system-frontend diff -- frontend/package.json
node -e "const p=require('./frontend/package.json'); console.log(JSON.stringify(p.dependencies))"
```

### 原始输出

```text
ant-design-vue               4.2.6
@ant-design/icons-vue        7.0.1
element-plus                 2.14.7
@element-plus/icons-vue      2.3.2
vue                          3.5.44
vite                         8.3.5
vue-tsc                      3.3.14
vitest                       5.1.0
@playwright/test             1.64.1
unplugin-vue-components      32.1.0
```

```diff
diff --git a/frontend/package.json b/frontend/package.json
@@ -18,7 +18,9 @@
   "dependencies": {
+    "@ant-design/icons-vue": "^7.0.1",
     "@element-plus/icons-vue": "^2.3.2",
+    "ant-design-vue": "^4.2.6",
     "axios": "^1.21.0",
     "element-plus": "^2.14.7",
     "pinia": "^4.1.0",
```

dependencies 全量清单（`frontend/package.json`）：

```json
{"@ant-design/icons-vue":"^7.0.1","@element-plus/icons-vue":"^2.3.2","ant-design-vue":"^4.2.6",
 "axios":"^1.21.0","element-plus":"^2.14.7","pinia":"^4.1.0","vue":"^3.5.44","vue-router":"^4.6.4"}
```

### 结论：**PASS**

- `ant-design-vue` 实际安装 **4.2.6**、`@ant-design/icons-vue` 实际安装 **7.0.1**，与声明一致。
- **没有新增第三套组件库**：dependencies 中不存在 Naive UI / Arco Design / TDesign / Vuetify /
  Semi UI / Quasar 等任何一项（用脚本对禁用名单逐一比对，结果为 `(none)`）。
- `element-plus@2.14.7` 与 `@element-plus/icons-vue@2.3.2` 是**改动前就存在的存量依赖**：
  它们在 `git diff frontend/package.json` 中**没有 `+` / `-` 前缀**，即本次未增删。
  本次 diff 只多了 2 行（两个 antd 包）。

---

## 2. AC2 —— 构建

### 命令

```powershell
cd D:\workspace\oa-system-frontend\frontend
npm run build      # = npm run typecheck && vite build = vue-tsc --noEmit && vite build
```

`npm run build` 共执行 **3 次**（回撤前的旧范围 1 次、回撤后 2 次），**3 次退出码均为 0**。
下面是回撤后**最终**一次（包含本轮新增的 `tests/antd-integration.spec.ts` 的类型检查）的输出尾部：

```text
> frontend@1.0.0 build
> npm run typecheck && vite build

> frontend@1.0.0 typecheck
> vue-tsc --noEmit                      ← 无任何输出 = 0 错误

vite v8.3.5 building client environment for production...
transforming...
✓ 4276 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                       1.15 kB │ gzip:   0.50 kB
dist/assets/css-cyJZB4WD.css                          7.85 kB │ gzip:   1.96 kB
dist/assets/index-CruOb0vu.css                       79.57 kB │ gzip:  11.05 kB
dist/assets/css-IOgGbR3H.js                          97.05 kB │ gzip:  36.58 kB
dist/assets/EmployeeView-B6-ANN2J.js                133.41 kB │ gzip:  44.57 kB
dist/assets/index-BOnTocfK.js                       336.57 kB │ gzip: 113.12 kB

✓ built in 1.57s
EXIT_CODE=0
```

### 结论：**PASS**

- 退出码 **0**；`vue-tsc --noEmit` 零输出（零错误）。
- 主 chunk `index-BOnTocfK.js` = **336.57 kB（gzip 113.12 kB）**，是全部产物中唯一超过 300 kB 的 JS；
  最大的非 JS 产物是 `index-CruOb0vu.css` 79.57 kB。
- 构建过程中**没有出现**「Some chunks are larger than 500 kB」告警 —— 回撤后的两次构建都没有；
  回撤前的旧范围构建有该告警（当时存在 893.59 kB 的演示页 chunk，现已随页面删除而消失）。

---

## 3. AC3 —— antd 组件成功渲染 + 全局主题生效

验证方式：`frontend/tests/antd-integration.spec.ts`（**本轮新增，测试内联定义组件，不进入产品代码**）。

### 命令

```powershell
cd D:\workspace\oa-system-frontend\frontend
npx vitest run tests/antd-integration.spec.ts
```

### 原始输出

```text
[antd-dom-counts] {".ant-btn":3,".ant-btn-primary":1,".ant-btn-dangerous":1,".ant-btn-link":1,
                   ".ant-tag":3,".ant-form":1,".ant-form-item":1,".ant-input":1,".ant-table":1}
[theme-token-probe] colorPrimary=#1f5ed6;borderRadius=8;fontSize=14;controlHeight=34;hashId=css-dev-only-do-not-override-13xx77s
[theme-token-probe-direct] colorPrimary=#1f5ed6;borderRadius=8;fontSize=14;controlHeight=34;hashId=css-dev-only-do-not-override-13xx77s
[theme-style-probe] styleTags=14 styleBytes=229891 hasBrandHex=true hasBrandRgb=false hasAntdDefaultBlue=true

 ✓ tests/antd-integration.spec.ts (6 tests) 313ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
EXIT_CODE=0
```

### 3a 组件渲染 —— **PASS**

内联探针包含 **5 种 antd 组件**：`Button`（primary / danger / link 三种形态）、`Tag`×3、`Form`+`FormItem`、
`Input`、`Table`。断言与实测：

| 期望 | 实际 |
|---|---|
| ≥ 5 个不同 `.ant-*` 类名 | **9 个**命中 |
| `.ant-btn` 数量 = 3 | 3 |
| `.ant-btn-primary` = 1 | 1 |
| `.ant-tag` = 3 | 3 |
| `.ant-input` = 1 | 1 |
| `.ant-form-item` = 1 | 1 |
| `.ant-table` = 1 | 1 |
| 表头 `th` = 2、数据行 `tr` = 2 | 2 / 2 |
| 表格渲染出 `OA-2026-0301`（dataSource 生效） | 通过 |

### 3b 主题生效 —— **PASS**（严格按任务要求给出「哪条成立、哪条不成立」）

| 证据 | 期望 | 实际 | 结论 |
|---|---|---|---|
| **A. `oaTheme.token` 值** | `colorPrimary='#1f5ed6'`、`borderRadius=8`、`fontSize=14`、`controlHeight=34` | 全部相等 | **成立** |
| **B. 走 `OaThemeProvider` 的组件树里 `theme.useToken()`** | `colorPrimary=#1f5ed6` | `colorPrimary=#1f5ed6;borderRadius=8;fontSize=14;controlHeight=34`，且断言 `not.toContain('colorPrimary=#1677ff')` 通过 | **成立** |
| **B2. `ConfigProvider` 直接作为根组件的等价树** | 同上 | 同上（同样的 hashId `…-13xx77s`） | **成立** |
| **C. cssinjs 注入 `<head>` 的 `<style>` 中含品牌色** | 含 `#1f5ed6` **或** `rgb(31, 94, 214)` | `hasBrandHex=true`、`hasBrandRgb=false`（antd 输出的是十六进制，不是 `rgb()` 序列化）；14 个 `<style>`、229 891 字节 | **成立**（hex 形式） |

> 任务里提示的「antd 可能输出 `#1f5ed6` 或 `rgb(31, 94, 214)`，以实际为准」——
> **实测为 `#1f5ed6`**，`rgb(31, 94, 214)` 在注入样式里搜不到。

### 3c 本轮踩到并已定位的环境坑（**不是产品缺陷**，但值得记录）

首次编写测试时，`theme.useToken()` 在部分用例里读到了 antd **默认令牌**
（`colorPrimary=#1677ff;borderRadius=6;controlHeight=32`），而另一些用例读到品牌令牌。
逐层排查（在测试文件内做临时诊断，随后删除）后定位到**两个叠加原因**：

1. **antd 在 vitest 下有两个模块实例。**
   `ant-design-vue` 的 `package.json` 没有 `exports` 字段，`main = lib/index.js`（CJS）、
   `module = es/index.js`（ESM）。实测：

   ```text
   [diag-module] ConfigProvider('ant-design-vue') === ConfigProvider('ant-design-vue/es') ? false
   [diag-module] Button('ant-design-vue')         === Button('ant-design-vue/es')         ? false
   [diag-module] ConfigProvider('ant-design-vue') === ConfigProvider('ant-design-vue/lib') ? true
   ```

   而 `unplugin-vue-components` 的 `AntDesignVueResolver` 生成的是
   `ant-design-vue/es` 的导入（见 `frontend/components.d.ts`：
   `AConfigProvider: typeof import('ant-design-vue/es')['ConfigProvider']`）。
   于是 `OaThemeProvider` 里自动引入的 `a-config-provider`（`/es` 实例）`provide` 的
   `DesignTokenContextKey` 与测试从 `ant-design-vue` 导入的 `theme.useToken()`（`lib` 实例）
   用的 **不是同一个 Symbol**，主题读成了 antd 默认值。
   **修法（测试侧）**：统一从 `ant-design-vue/es` 导入 —— 与本仓库 resolver 及应用代码一致。
   改完之后证据 B 稳定为 `#1f5ed6`，并已把原因写进测试文件头部注释。

2. **`mount(组件, { slots })` 这种「由测试直接把子组件当 slot 传进去」的写法**在 happy-dom 下
   也会丢上下文。改用真实组件树（`mount(defineComponent(render: () => h(OaThemeProvider, …, { default: … })))`）
   后稳定。本测试文件采用后者。

**为什么这不是线上缺陷**：应用源码里所有 antd 相关 import 都是 `ant-design-vue/es/...`
（`OaThemeProvider.vue` 的 `ant-design-vue/es/locale/zh_CN`、`tokens.ts` 的
`ant-design-vue/es/config-provider/context`），浏览器构建会把两者解析到**同一个文件**、单一实例；
`dist` 里也只有一份 antd（见 AC6）。这是**测试环境的解析差异**，已固化为 `frontend/tests/antd-integration.spec.ts`
的注释与「同一个组件定义」回归断言（`findComponent(ConfigProvider)` 必须命中）。

### 3d 未做真实浏览器渲染断言（如实说明）

产品里现在**唯一**使用的 antd 组件是 `OaThemeProvider.vue` 里的 `<a-config-provider>`，
而 ConfigProvider **不渲染任何 DOM**。全仓库 `<a-*>` 标签只有它一处：

```text
src\theme\OaThemeProvider.vue:20:  <a-config-provider :theme="oaTheme" :locale="zhCN">
```

因此「在真实浏览器里断言 antd 计算样式」在当前范围内**无法执行**（运行中的应用没有任何 antd DOM），
且本次写权限不允许我新增页面或 e2e 用例。**这一条标记为「未验证」**，不计入 PASS。
上一轮（演示页还在时）在 msedge 里实测到 `.ant-btn-primary` 计算样式
`background-color = rgb(31, 94, 214)`、`border-radius = 8px`、`height = 34px`，
但该页面已被删除、**不可复现**，故不作为本轮结论。

---

## 4. AC4 —— 存量页面、路由与登录未被破坏

### 4.1 vitest 全量

```powershell
cd D:\workspace\oa-system-frontend\frontend
npm test
```

```text
 ✓ tests/runtime.spec.ts (2 tests) 10ms
 ✓ tests/organization.spec.ts (2 tests) 115ms
 ✓ tests/access.spec.ts (3 tests) 9ms
 ✓ tests/mock-auth.spec.ts (1 test) 138ms
 ✓ tests/auth-store.spec.ts (25 tests) 75ms
 ✓ tests/login-view.spec.ts (1 test) 187ms
 ✓ tests/antd-integration.spec.ts (6 tests) 488ms

 Test Files  7 passed (7)
      Tests  40 passed (40)
EXIT_CODE=0
```

**结论：PASS，0 失败。** 无需区分「与本次改动无关的失败」——本轮全绿。
（`tests/auth-store.spec.ts`、`tests/e2e/login.spec.ts` 确实带着别人的未提交改动，
但它们**全部通过**，不存在需要归因的失败。）

### 4.2 既有登录 e2e（真实浏览器）

```powershell
cd D:\workspace\oa-system-frontend\frontend
npx playwright test tests/e2e/login.spec.ts --reporter=list
```

```text
Running 4 tests using 1 worker

  ok 1 tests\e2e\login.spec.ts:26:1 › 未登录重定向登录页并可快捷填写三个账号 (4.0s)
  ok 2 tests\e2e\login.spec.ts:37:1 › 普通员工登录后刷新仍保持登录态，管理员菜单与页面仍不可访问 (2.9s)
  ok 3 tests\e2e\login.spec.ts:60:1 › 退出登录后回到登录页，刷新仍停留登录页且本地会话已清除 (4.5s)
  ok 4 tests\e2e\login.spec.ts:82:1 › 管理员登录后可以访问组织管理，深链刷新保持登录且不持久化明文密码 (4.0s)

  4 passed (24.4s)
EXIT_CODE=0
```

**结论：PASS。** 登录、刷新保持登录态、退出、管理员深链全部正常；`channel: 'msedge'` 本机可用，
未触发 `npx playwright install`。
（补充：`tests/e2e/login.spec.ts` 存在且**由他人修改过**，我全程只读、未做任何改动。）

### 4.3 存量源码未被修改

```powershell
git status --porcelain=v1 -- <file>     # 逐文件检查
```

```text
UNCHANGED : frontend/src/router/index.ts
UNCHANGED : frontend/src/router/navigation.ts
UNCHANGED : frontend/src/views/auth/LoginView.vue
UNCHANGED : frontend/src/views/organization/DepartmentView.vue
UNCHANGED : frontend/src/views/organization/EmployeeView.vue
UNCHANGED : frontend/src/layouts/AppLayout.vue
```

`git diff --stat` 中**不包含**上述 6 个文件；其中 `router/index.ts` 与 `router/navigation.ts`
经 `git diff -- frontend/src/router/index.ts frontend/src/router/navigation.ts` 验证为
**零 diff**（与基线 commit 完全一致）。

### 4.4 演示页残留清理

```text
Test-Path frontend\src\views\design          -> False
git status（无 views/design）                 -> 未出现
全仓库检索 design-system | DesignSystemView | views/design
  （范围：frontend/src、frontend/tests、frontend/*.ts、frontend/*.json，排除 node_modules）
                                              -> (no matches)
frontend/tests 目录现状：
  access.spec.ts  antd-integration.spec.ts  auth-store.spec.ts  login-view.spec.ts
  mock-auth.spec.ts  organization.spec.ts  runtime.spec.ts  setup.ts
  e2e/login.spec.ts  production/login.spec.ts
```

**结论：PASS。** 演示页目录已不存在，源码/测试中**零残留**，上一轮我写的两个
`design-system.spec.ts` 也已不存在。

### 4.5 兼容层对存量页面排版的真实浏览器抽查（补充证据）

背景：`src/main.ts` 新增了 `import 'ant-design-vue/dist/reset.css'`，antd reset 会改
`html` 行高、`h1~h6` 字重、`p` 外边距；`src/assets/styles/index.css` 新增了
「Ant Design Vue reset 兼容层」把它们还原。实测 antd reset 的原始规则为：

```css
html { line-height: 1.15; }
h1, h2, h3, h4, h5, h6 { margin-top: 0; margin-bottom: 0.5em; font-weight: 500; }
p { margin-top: 0; margin-bottom: 1em; }
```

用 msedge 打开存量登录页 `/login` 读取计算样式（`node` + playwright 临时脚本，脚本写在系统临时目录、用后即删）：

```text
PROBE_RESULT {"pathname":"/login",
  "heading":"H1 / 让申请、审批与组织协作清晰地发生。",
  "headingFontWeight":"700",          ← 兼容层生效（antd reset 会写成 500）
  "htmlLineHeight":"normal",          ← 兼容层生效（antd reset 会写成 1.15）
  "paragraph":"P / 使用企业账号进入工作台",
  "pMarginTop":"8px","pMarginBottom":"24px",   ← 该段由页面自身 CSS 控制，未被 reset 影响
  "antAppNodes":0,
  "legacyElNodes":24,
  "loginCardCount":1}
```

**结论：PASS（兼容层起效）**：存量登录页仍由 Element Plus 渲染（24 个 `el-*` 节点、1 个登录卡片），
`h1` 字重为 700、`html` 行高为 `normal`，说明兼容层确实盖住了 antd reset；页面里**没有** `.ant-app` 节点
（本次未加 `<a-app>` 全局包裹，未给存量页面引入额外 DOM 层）。

---

## 5. AC5 —— 规范文档存在且非空

```text
EXISTS : AGENTS.md                          bytes=7496     lines=68
EXISTS : frontend/AGENTS.md                 bytes=15833    lines=122
EXISTS : docs/frontend/ant-design-vue.md    bytes=38610    lines=700
```

（体积/行数为 2026-11-05 16:10 的快照；`frontend/AGENTS.md` 与 `docs/frontend/ant-design-vue.md`
正由 docs-agent 并发更新，数值可能随后变化。）

### 结论：**PASS**

三个文件均存在且内容非空。按任务要求**只做存在性确认**，不评价内容；
`frontend/AGENTS.md` 与 `docs/frontend/ant-design-vue.md` 由 docs-agent 并发维护，我未写入。

---

## 6. AC6 —— 构建产物

### 命令

```powershell
cd D:\workspace\oa-system-frontend\frontend
Get-ChildItem dist\assets | Sort-Object Length -Descending
Get-ChildItem dist -Recurse -Filter "DesignSystemView*"
# 用 node 统计各产物里的 antd 特征串
```

### 原始输出（节选，按体积倒序前 8 项）

```text
   336,578  index-BOnTocfK.js          ← 主 chunk（336.57 kB / gzip 113.12 kB）
   133,418  EmployeeView-B6-ANN2J.js
    97,058  css-IOgGbR3H.js
    79,571  index-CruOb0vu.css
    59,103  http-fyF6f3w0.js
    38,738  EmployeeView-BUjk-BfM.css
    30,551  DepartmentView-BYBrZJni.js
    16,904  organization-D19ScViV.js
```

antd 打包特征串统计（全 dist JS 汇总）：

```text
file                       size     命中
index-BOnTocfK.js          333910   anticon=14  data-css-hash=2  data-token-hash=1
                                    #1f5ed6=1  #1677ff=3  条/页=2  暂无数据=4
                                    ant-design-vue=1  hashPriority=5
--- 全 dist JS 汇总 ---
  anticon            -> 14      （@ant-design/icons-vue 的图标类名前缀）
  data-css-hash      -> 2       （cssinjs 运行时注入 <style> 时写的属性）
  data-token-hash    -> 1
  #1f5ed6           -> 1       （本项目品牌主色，来自 src/theme/tokens.ts）
  #1677ff           -> 3       （antd 默认 seed 主色，属正常：reset/默认派生值）
  条/页               -> 2       （ant-design-vue zh_CN 语言包 Pagination 文案）
  暂无数据             -> 4       （antd 内置空态文案）
  ant-design-vue     -> 1
  hashPriority       -> 5
```

演示页产物检查：

```text
Get-ChildItem dist -Recurse -Filter "DesignSystemView*"  ->  (none) — 已确认不存在
```

### 结论：**PASS**

- antd **确实被打包**：产物里同时存在 antd 的图标前缀（`anticon`）、**cssinjs 运行时**
  （`data-css-hash` / `data-token-hash` / `hashPriority`，说明样式是运行时注入而非静态 CSS）、
  品牌主色 `#1f5ed6`、以及 zh_CN 语言包文案（`条/页`、`暂无数据`）。
- `dist/assets` 中**不存在**任何 `DesignSystemView-*` 文件，主 chunk 也从回撤前的
  343 kB 降到 336.57 kB、模块数从 4281 降到 4276 —— 与「演示页已移除」一致。
- 顺带印证了「本次只有 ConfigProvider 在用」：产物里 `-btn-primary` 命中数为 **0**，
  因为产品中没有任何页面使用 `a-button`（组件级样式不会被打包，属预期）。

---

## 7. 实际执行的命令清单（按时间顺序）

| # | 命令 | 退出码 / 结果 |
|---|---|---|
| 1 | `git status --porcelain=v1`、`git branch --show-current`、`git rev-parse HEAD` | 基线 `b71a974` @ `feature/oa-frontend` |
| 2 | `npm run build`（回撤后第一次） | 0（4276 modules，`index-BOnTocfK.js` 336.57 kB） |
| 3 | `npx vitest run tests/antd-integration.spec.ts`（多轮迭代 + 临时诊断） | 最终 6/6 通过，0 |
| 4 | `npm test` | 0（7 文件 / 40 用例全通过） |
| 5 | `npx playwright test tests/e2e/login.spec.ts --reporter=list` | 0（4/4 通过，msedge） |
| 6 | `git status --porcelain=v1 -- <6 个存量文件>` / `git diff --stat` | 6 个文件全部 UNCHANGED |
| 7 | `git diff -- frontend/package.json` | 仅新增 2 行 antd 依赖 |
| 8 | `Get-ChildItem dist\assets`、`node -e`（统计 antd 特征串） | 见 AC6 |
| 9 | `Get-ChildItem dist -Recurse -Filter "DesignSystemView*"` | 无匹配 |
| 10 | 文档存在性 + 行数统计 | 3/3 存在 |
| 11 | 临时 node+playwright 脚本探测存量登录页计算样式（脚本置于系统临时目录，用后删除） | `/login` h1 字重 700、html 行高 normal、`.ant-app`=0 |
| 12 | `npm run build`（最终，含新测试文件的 vue-tsc 检查） | 0 |

未执行：`npm install`、`npx playwright install`（msedge 本机已有）、任何 `git commit/stash/checkout/reset/merge`。

---

## 8. 问题清单与独立判断

### 8.1 问题清单

| 级别 | 问题 | 性质 | 影响 |
|---|---|---|---|
| **S3-1** | **vitest 下 antd 存在两个模块实例**：`ant-design-vue`（→ `lib/index.js` CJS）与 `ant-design-vue/es`（ESM）在 Node/SSR 解析下是两份实例，`DesignTokenContextKey` 不是同一个 Symbol。若测试从 `'ant-design-vue'` 导入组件，而从模板自动引入的 `a-config-provider` 来自 `'ant-design-vue/es'`，则 ConfigProvider 的**主题与语言包上下文取不到**（`theme.useToken()` 读成 antd 默认值 `#1677ff`）。 | **测试环境陷阱**（非线上缺陷） | 只影响单元测试的写法。浏览器构建两者解析到同一文件、单一实例；本轮已通过「统一从 `ant-design-vue/es` 导入」规避，并在测试文件里加了说明与回归断言。**建议**：后续若新增 antd 相关单测，遵循同样导入方式；或将 antd 加入 vitest 的 `server.deps.inline` / 配置 alias 统一入口。 |
| **S3-2** | `mount(组件, { slots })`（由测试把子组件当 slot 传入）在 happy-dom 下也可能丢 antd 上下文，导致同一断言时通时不通。 | **测试环境陷阱** | 已改为用真实组件树挂载规避。 |
| **S3-3** | **排版视觉回归未做基线对比**：`main.ts` 引入的 `ant-design-vue/dist/reset.css` 属全局副作用，理论上会影响所有存量页面。 | 验证覆盖不足 | 已做抽查（登录页 `h1` 字重 700、`html` 行高 `normal`、Element Plus 仍渲染），但**没有像素级 / 全页面基线对比**，`AppLayout`、审批、组织等页面的观感差异未逐页核对。 |
| — | 未发现 S1 / S2 级问题。 | — | — |

### 8.2 未验证项（明确列出，不含糊）

1. **真实浏览器中的 antd 组件渲染与计算样式**：产品当前不渲染任何 antd 组件（只有不产生 DOM 的
   `a-config-provider`），且本次写权限不允许新增页面或 e2e 用例 → 无法执行。
   happy-dom 下的渲染与令牌证据见 AC3，强度低于真实浏览器断言。
2. **除 Button / Tag / Form / Input / Table 之外组件**（Table 分页、DatePicker、Modal、Upload、
   message / notification 等）在本项目构建下的真实表现：未验证。
   （**风险提示，非本轮结论**：在**上一轮**（演示页尚存在时）的验证中，happy-dom 下挂载
   `a-date-picker` 并展开面板，实测出现 `2026年Nov` 与 `Su Mo Tu We Th Fr Sa` 的英文月份/星期名，
   原因是 `ant-design-vue` 的 `zh_CN` 语言包不含 dayjs 语言数据，需要额外
   `import 'dayjs/locale/zh-cn'` + `dayjs.locale('zh-cn')`。**本轮未复现该实验**（产品不使用日期组件，
   我也没有再次挂载），因此仅作为「将来真正使用 `a-date-picker` 时的注意事项」提出，
   不作为对本次改动的判定依据。）
3. **暗色 / 紧凑主题**：`oaTheme` 未配置 `algorithm`，本次无相关验收项，未验证。
4. **多分辨率 / 最小 1024px 布局**：未验证（本次无新增页面）。

### 8.3 独立判断：**可以合并**

理由：

1. **改动面极小且自洽**：`package.json` 只多 2 个依赖；`vite.config.ts` 只多一个 resolver；
   `main.ts` 多一行样式引入；新增的 `src/theme/` 是纯新增目录；`App.vue` 只多一层不产生 DOM 的
   `OaThemeProvider`。`router/`、`layouts/`、`views/` **零改动**（已逐个文件核验）。
2. **没有被误用的地方**：应用里唯一使用的 antd 组件是 `a-config-provider`，它不渲染 DOM，
   因此**对现有页面「零渲染影响」**；源码里没有任何 antd 业务组件混入 Element Plus 页面。
3. **全链路验证通过**：构建 3/3 次退出码 0（`vue-tsc` 零错误）；vitest **40/40**；
   既有登录 e2e **4/4**（真实 msedge）；`git status` 证明 6 个存量文件未动。
4. **风险已被识别且有兜底**：唯一的全局副作用是 `reset.css`，仓库已用「reset 兼容层」显式还原
   `html` 行高与 `h1~h6` 字重，并在真实浏览器抽查中确认生效；唯一发现的坑（S3-1 双模块实例）
   属**测试环境**问题，已定位、已规避、已写入测试注释。

合并前仍建议（不阻塞）：

- 由实现方/Lead 决定是否把 S3-1 的规避方式（统一 `ant-design-vue/es` 导入，或 vitest alias）
  写进 `docs/frontend/ant-design-vue.md`，避免后续同学再踩。
- 若要在真实浏览器里给出「antd 主题生效」的强证据，需要等有真实 antd 页面落地后再补一条 e2e；
  当前范围内不可能做到，本报告**没有**用 happy-dom 的证据冒充浏览器证据。
