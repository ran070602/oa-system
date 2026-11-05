# OA System PC 前端

## 技术栈

Vue 3、TypeScript、Vite、Vue Router、Pinia、Element Plus、Axios、Vitest 和 Playwright。

## 目录职责

- `src/api`：真实 HTTP 请求与 Mock/真实模式分流。
- `src/stores`：Pinia 应用状态。认证 Token 仅保存在页面运行内存中。
- `src/router`：路由、登录守卫、角色访问和导航配置。
- `src/layouts`：登录后的侧栏、顶栏、面包屑与内容框架。
- `src/views`：登录、工作台、审批占位、组织管理、个人中心和错误页。
- `src/mocks`：开发演示认证及 15 人组织数据。
- `src/types`：前后端共享概念在前端的 TypeScript 类型。
- `src/utils`：运行模式等通用配置。
- `tests`：单元测试和 Edge 浏览器交互测试。

## 启动

```powershell
cd D:\workspace\oa-system-frontend\frontend
npm.cmd install
npm.cmd run dev
```

Vite 会在终端显示浏览器地址。开发代理把 `/api` 转发至 `http://127.0.0.1:8080`。

## 开发 Mock 模式

仓库的 `.env.development` 显式启用 Mock 和快捷账号。Mock 模式会在顶栏和组织页面显示标识，不会调用 Spring Boot，也不会写入 MySQL 或 Flowable。

快捷账号会同时填写账号和公开的前端 Mock 密码，拿到项目后可以直接体验页面。这个密码只用于前端 Mock，不是后端演示账号的真实密码。切换为 `VITE_API_MODE=real` 后，快捷账号区域会隐藏，Mock 密码不会发送给 Spring Boot。密码不会写入 Pinia、localStorage、sessionStorage 或 URL。

三个快捷账号为：

| 员工 | 员工编号 | 登录账号 |
|---|---|---|
| 普通员工 | E003 | `demo.engineer` |
| 技术部负责人 | E002 | `demo.techlead` |
| 系统管理员 | E001 | `demo.director` |

生产构建会强制关闭 Mock 和快捷账号，即使错误设置了相应环境变量。

## 真实 API 模式

在本地 `.env.local` 中设置 `VITE_API_MODE=real`，登录与身份查询分别对应：

- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `GET /api/v1/departments/tree`
- `GET /api/v1/employees`
- `GET /api/v1/employees/{id}`

Axios 会统一添加 Bearer Token、10 秒超时，并把 `ApiResponse<T>` 解包。401 会清除内存认证状态。前端路由和菜单只改善使用体验，后端仍须对每个业务接口做身份和权限校验。

当前 `feature/flowable-integration` 基线尚未提供上述正式认证和组织接口，因此真实后端联调尚未执行。审批页面明确显示“功能开发中”，不会调用 `/api/dev/flowable/**`。

## 测试与构建

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd run test:production
```

浏览器测试使用本机 Microsoft Edge。页面刷新会丢失内存 Token并返回登录页，这是本阶段明确的安全设计。
