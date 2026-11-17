# AGENTS.md —— OA-System 仓库协作规范

> ## 强制前置动作（先读这一节）
>
> **执行任何任务前，必须先主动阅读本文件，以及你所修改目录下的 `AGENTS.md`。**
> 前端相关任务还必须额外阅读 [`frontend/AGENTS.md`](frontend/AGENTS.md) 与
> [`docs/frontend/ant-design-vue.md`](docs/frontend/ant-design-vue.md)。
>
> 这件事必须由你自己主动做：**并非所有 Agent、所有工具、所有会话都会自动加载
> `AGENTS.md`**，自动加载与否取决于运行环境，不能作为前提。因此：
>
> - 不允许假设“我应该已经知道本仓库的规则”；
> - 不允许凭记忆或凭常见项目惯例直接开工；
> - 没读过对应目录的 `AGENTS.md` 就改动代码，视为流程违规。
>
> 读完后如果你发现本文件与实际代码不一致，**以代码为准**，并在任务报告里指出。

---

## 1. 项目简介

OA-System 是一套面向企业内部的协同办公系统，最终要**正式部署上线、给真实企业员工使用**。

- 这不是学习 Demo、不是脚手架示例，**不要**用“先跑通再说”的方式交付；
- 破坏性改动、未验证的改动、省略错误处理与权限校验的改动，都不接受；
- 宁可少做一点但做扎实，也不要为了赶进度留下没人能维护的代码。

## 2. 技术栈

| 目录 | 技术栈 |
|---|---|
| `backend/` | Java 21 + Spring Boot 3.5.16（模块化单体）+ MyBatis-Plus 3.5.18 + MySQL 8 + Flowable 审批引擎；Maven 3.9.4 构建 |
| `frontend/` | Vue 3.5 + TypeScript 6 + Vite 8 + Vue Router 4 + Pinia 4；UI 统一 **Ant Design Vue 4.2.6**；测试 Vitest 5 + Playwright 1.64 |
| `database/` | MySQL 8.0.16+ 初始化脚本，手工按序执行 |
| `docs/` | 架构与测试文档 |

前端 UI 组件的完整规范见 [`docs/frontend/ant-design-vue.md`](docs/frontend/ant-design-vue.md)。

## 3. 目录结构

```text
oa-system-frontend/
├─ AGENTS.md              本文件：仓库级协作规范
├─ backend/               Java 21 + Spring Boot 模块化单体
│  └─ README.md           后端构建、启动与端点说明
├─ frontend/              Vue 3 Web 管理端
│  ├─ AGENTS.md           前端编码规范（前端任务必读）
│  ├─ src/api/            真实 HTTP 请求与 Mock/真实模式分流
│  ├─ src/stores/         Pinia 状态（登录会话等）
│  ├─ src/router/         路由、登录守卫、角色访问与导航配置
│  ├─ src/layouts/        登录后的侧栏、顶栏与内容框架
│  ├─ src/views/          页面
│  ├─ src/theme/          设计令牌与主题唯一来源（不要绕过它写死样式）
│  ├─ src/assets/styles/  全局样式（含 Element Plus 兼容层）
│  └─ tests/              单元测试与浏览器交互测试
├─ database/              MySQL 初始化与校验脚本
└─ docs/
   ├─ architecture/       架构、审批流程设计
   ├─ frontend/           前端专项规范（含 ant-design-vue.md）
   └─ testing/            联调与冒烟测试
```

## 4. 动手前检查清单（每次任务都做）

1. **看 Git 状态**：`git status`。有未提交改动说明别人可能正在同一分支上工作。
2. **读要改的代码**：改之前先读现有实现，按现有风格写，不要另起一套。
3. **避让并保留他人的改动**：
   - 发现某个文件有未提交改动、且不属于你的任务范围 → **不要碰**；
   - 发现你的改动与别人的改动在同一文件 → 先停下，向任务发起方（Lead）报告并确认分工；
   - 不要用“回退到干净版本”的方式解决冲突，那会丢掉别人的工作。
4. **确认改动范围**：只改任务明确要求的文件。顺手重构、顺手格式化、顺手改配置都属于越界。
5. **确认验收方式**：想清楚这个任务完成后用什么命令证明它是好的（见第 8 节）。

## 5. Git 红线

- **不得**擅自 `merge`、`reset`、`rebase`、`cherry-pick`、`force push`。
- **不得**擅自 `commit` 别人的改动，也不要把无关文件一起提交。
- **不得**用 `git checkout -- <file>` / `git stash` 清理你以为“多余”的改动。
- 按可独立验证的功能批次提交到本地对应功能分支；批次目标明确且适用检查通过后主动提交，不按固定时间或文件数量机械提交。工作结束时检查未提交改动并报告未完成部分。
- 提交前核对差异和暂存范围，只提交本任务授权的文件与改动，保留其他 Agent 的工作；混合改动无法安全拆分时报告原因，不强行提交。
- 提交后报告 SHA、实际测试结果、未验证事项和审查状态；本地提交不代表独立审查或用户验收通过。
- 默认仅本地提交，不推送任何远端；仅用户以后明确要求时才推送。不自动合并 main，不擅自改写 Git 历史。
- 审查发现的问题由开发方修复并重新验证。
- 任何需要改写历史的操作，必须先获得明确批准。

## 6. 边界红线

以下内容**除非任务明确要求，否则一律不得改动**：

- 后端业务逻辑、接口契约、`backend/**` 的 Java 代码；
- 数据库 schema（`database/01_schema.sql` 及其它 DDL）；
- Flowable 流程定义与审批配置；
- 前端业务逻辑的“顺手重构”（改文件名、抽公共方法、换状态管理写法等）；
- 其他人的未提交改动。

跨端、跨模块的契约（接口字段、状态枚举、错误码）如需调整，先在任务里说明影响面，不要单方面改。

## 7. UI 技术栈红线

- 前端 **Web 管理端统一使用 Ant Design Vue 4.2.6**（图标 `@ant-design/icons-vue` 7.0.1）。
  新增代码一律使用 Ant Design Vue，不要再写新的 Element Plus 页面。
- **不得**把 Ant Design Vue 用于原生微信小程序或任何非 Vue 运行环境：它依赖 DOM 与
  Vue 运行时，在小程序里无法工作。小程序端将来独立选型，与 Web 端共享的是
  **业务 API、数据模型、设计规范**，而不是 Vue UI 组件。
- **不得**未经明确批准再引入第三套 UI 组件库（Naive UI / Arco Design / TDesign /
  Vuetify 等）。存量 Element Plus 页面属于历史遗留，迁移是后续独立任务，两套库暂时共存。
- 前端细节规范以 [`frontend/AGENTS.md`](frontend/AGENTS.md) 和
  [`docs/frontend/ant-design-vue.md`](docs/frontend/ant-design-vue.md) 为准。

## 8. 完成标准：必须构建 / 测试并报告结果

任务结束前，至少执行与你改动范围相对应的验证，并在报告里给出**命令 + 真实结果**：

| 改动范围 | 验证命令 |
|---|---|
| `frontend/` | 在 `frontend/` 下执行 `npm.cmd run build`（= `vue-tsc --noEmit && vite build`）；必要时 `npm.cmd test` |
| `backend/` | 在 `backend/` 下执行 `mvn verify` |
| `database/` | 无自动化；按 `database/README.md` 在本机 MySQL 按序执行脚本并核对结果 |
| 仅文档 | 逐条核对文档中的命令、路径、文件名确实存在 |

- **不允许**把“没跑过”说成“应该没问题”；
- 构建或测试失败时，先判断是不是自己造成的：**不是自己造成的失败要如实说明并给出证据**
  （哪个文件、什么错误、是不是别人正在改）；
- 报告里区分「已验证」与「未验证」，不要含糊表述。

## 9. 相关文档

- DSH 负责前端开发与独立代码审查，Codex 负责后端开发和修复。前端变更由独立 DSH 会话检查差异与调用方，用户确认业务规则并验收。

- [`frontend/AGENTS.md`](frontend/AGENTS.md) —— 前端编码规范（组件、主题、页面四态、自检）
- [`docs/frontend/ant-design-vue.md`](docs/frontend/ant-design-vue.md) —— Ant Design Vue 使用手册（版本、主题、写法、已知限制）
- [`docs/architecture/architecture-v1.md`](docs/architecture/architecture-v1.md) —— 后端架构、模块边界与 ADR
- [`backend/README.md`](backend/README.md) —— 后端构建与本地启动
- [`database/README.md`](database/README.md) —— 数据库脚本执行顺序与约定
- [`frontend/README.md`](frontend/README.md) —— 前端启动、Mock 模式、登录态说明
