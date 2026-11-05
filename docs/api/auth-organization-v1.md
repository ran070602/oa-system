# 登录与组织接口 v1

此文档描述认证工作分支的接口。正式部署使用 HTTPS、同源反向代理和外部注入的随机签名密钥。开发联调通过 Vite 代理保持浏览器同源。设置 `OA_AUTH_WEB_ORIGIN` 为浏览器实际来源，例如 `http://localhost:5173`，生产使用 HTTPS 来源。签名密钥 `AUTH_JWT_SECRET` 是至少 32 随机字节的 Base64 编码。默认 Cookie 带 Secure 属性。仅本机 HTTP 联调可设置 `OA_AUTH_COOKIE_SECURE=false`。

所有成功和失败响应沿用 ApiResponse 的 code、message、data、traceId。登录、刷新和退出的 POST 请求必须包含与配置完全一致的 `Origin` 和 `X-OA-CSRF: 1`；不要允许其他来源通过 CORS 使用此请求头。Origin 和专用请求头共同保护自动附带 Cookie 的操作，SameSite 是辅助防护。接口不接受 URL 中的凭证。

| 请求 | 输入 | 成功结果 |
|---|---|---|
| POST /api/v1/auth/login | JSON loginName、password | data 包含 accessToken、tokenType=Bearer、expiresIn=900，同时设置 Refresh Cookie |
| POST /api/v1/auth/refresh | Refresh Cookie | 返回相同格式的 Access Token 响应并轮换 Refresh Cookie |
| POST /api/v1/auth/logout | Refresh Cookie | 撤销该 Cookie 所属会话并删除 Cookie。无 Cookie 时返回成功 |
| GET /api/v1/auth/me | Authorization: Bearer <accessToken> | 当前 userId、employeeId、employeeNo、name、departmentCode、departmentName、positionName、roles、permissions |
| GET /api/v1/departments/tree | Bearer | 部门树 |
| GET /api/v1/employees 与 /employees/{id} | Bearer + organization.manage | 员工列表和详情 |

Refresh Cookie 名为 `oa_refresh`，HttpOnly、SameSite=Strict，Path 为 `/api/v1/auth`，默认 Secure。会话固定在首次登录后七天到期，刷新不会延长。Access Token 包含服务端会话标识，受保护请求校验会话、账号及员工在职状态并从数据库获取权限。Cookie 的刷新凭证仅在数据库保存 SHA-256 摘要。账号停用或员工离职时访问和刷新均被拒绝。

刷新凭证每次成功使用后轮换。如果轮换响应丢失，上一个凭证在轮换后 15 秒内重试会得到同一个新凭证。该窗口用于处理刷新响应被页面导航中断及并发请求，不延长七天会话期限。窗口结束后旧凭证返回 401。被窃取的上一个凭证在窗口内也能获取新凭证，因此它必须按认证凭证保护。前端仍需跨标签页串行化刷新。退出允许上一次轮换前的凭证撤销当前会话，以处理刷新与退出并发。退出已完成后，该会话签发的 Access Token 和刷新凭证均不可继续访问。每次登录独立建立会话，退出只影响对应会话。

格式或输入错误返回 400，认证或凭证无效返回 401，权限不足或来源检查失败返回 403，数据库等服务异常返回 500。前端不可将 500 当作密码错误，也不可将 403 自动当作 Token 过期。Bearer Token 放内存，不能放 localStorage。旧版 localStorage 内容须在前端升级时清理。

隔离测试使用 `oa_auth_test`。迁移 `database/05_auth_session.sql` 和 `database/06_auth_refresh_retry.sql` 按顺序在确认目标 schema 后各执行一次。前者创建会话表，后者增加刷新重试时间字段。MySQL DDL 隐式提交，失败后应检查表状态，不要盲目重跑。
