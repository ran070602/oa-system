# 真实认证刷新回归

仅对明确隔离的 `oa_auth_test` 执行。先按后端文档完成 `05`、`06` 迁移，准备已有 E003 测试账号。不要在日志或仓库文件中保存密码。

- 真实模式 Vite 监听 `127.0.0.1:5175`，代理到后端 `127.0.0.1:8080`。该后端的 `OA_AUTH_WEB_ORIGIN` 为 `http://127.0.0.1:5175`。
- 第二个同版本后端监听 `127.0.0.1:8081`，使用同一隔离库，`OA_AUTH_WEB_ORIGIN` 为 `http://127.0.0.1:5177`。本地 HTTP 联调的两个后端均需显式设置 `OA_AUTH_COOKIE_SECURE=false`。
- 在前端目录执行 `node tests/real/delayed-proxy.cjs`。该代理监听 5177，转发到 Vite 5175 和后端 8081，只将真实 refresh 响应延迟三秒，以复现导航打断响应。它不记录请求或响应内容。
- 在另一个前端 PowerShell 进程中设置 `OA_REAL_E2E_BASE_URL=http://127.0.0.1:5175`、`OA_REAL_E2E_DELAYED_BASE_URL=http://127.0.0.1:5177`、`OA_REAL_E2E_PASSWORD` 为本机 E003 测试账号密码，然后运行 `npx.cmd playwright test --config playwright.real.config.ts --workers 1`。密码可使用项目已有的 DPAPI 安全文件读入进程环境，运行后清除变量。

测试使用真实 Edge、后端和数据库。`playwright.real.config.ts` 关闭截图、视频和 trace，避免保存认证凭据。测试结束后停止由本次测试启动的服务。
