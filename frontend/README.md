# OA System PC 前端

## 技术栈

Vue 3、TypeScript、Vite、Vue Router、Pinia、Element Plus、Axios、Vitest 和 Playwright。

## 目录职责

- `src/api`：真实 HTTP 请求、`ApiResponse<T>` 解包与认证恢复。
- `src/stores`：Pinia 应用状态。Access Token 和当前用户只保存在页面运行内存中。
- `src/router`：路由、登录守卫、角色访问和导航配置。
- `src/layouts`：登录后的侧栏、顶栏、面包屑与内容框架。
- `src/views`：登录、工作台、审批占位、组织管理、个人中心和错误页。
- `src/types`：前后端共享概念在前端的 TypeScript 类型。
- `src/utils`：运行时配置（API 基地址）。
- `tests`：单元测试和 Edge 浏览器交互测试。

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
当前用户查询，以及部门树、员工列表、员工详情都直接请求 `/api/v1/*`。

浏览器用例不依赖后端：它们在测试文件里用 `page.route()` 扮演认证与业务接口，
替身只存在于 `tests/` 下，产品代码里没有任何 Mock 分支。真实后端联调与
Cookie / 会话刷新回归见 `tests/real/README.md`。

## 接口与认证约定

登录、身份查询与组织查询分别对应：

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/logout`
- `GET /api/v1/departments/tree`
- `GET /api/v1/employees`
- `GET /api/v1/employees/{id}`

Axios 会统一添加 Bearer Token、10 秒超时，并把 `ApiResponse<T>` 解包。认证请求携带 HttpOnly Refresh Cookie；前端路由和菜单只改善使用体验，后端仍须对每个业务接口做身份和权限校验。

当前后端已实现认证与组织接口（`EmployeeLoginController`、`OrganizationController`）；本机联调步骤见 `docs/testing/auth-runtime-review.md`，真实联调与回归尚未在本批次执行。审批页面明确显示“功能开发中”，不会调用 `/api/dev/flowable/**`。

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
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd run test:production
```

浏览器测试使用本机 Microsoft Edge。
