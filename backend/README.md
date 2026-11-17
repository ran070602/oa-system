# OA 后端

单进程模块化单体，基础端点包括服务信息、健康检查和本地 OpenAPI。业务模块边界、认证规划及数据库提案见 [架构文档](../docs/architecture/architecture-v1.md)。

## 构建与测试

在本目录使用 Maven 3.9.4 运行 `mvn verify`。Java 编译目标为 21，本机可用 JDK 25 构建。认证数据库用例在未设置 `OA_AUTH_IT=1` 时跳过；请假 `LeaveDatabaseIT` 和 Flowable 沙箱 `FlowableSandboxIT` 不由默认命令执行，须分别显式启用并指定隔离库。构建和测试不会执行仓库内初始化 SQL。

## 本地启动

统一使用隔离库 `oa_auth_test`、后端 8080 和前端 `http://localhost:5173`。按[数据库指南](../database/README.md)准备当前版本的 OA 表、测试账号和 Flowable 7.2.0 表。密码与密钥通过隐藏输入传入当前进程，服务只监听回环地址。前端操作见 [联调说明](../docs/testing/auth-runtime-review.md)。

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_auth_test'
$env:DB_USERNAME = Read-Host 'Local MySQL username'
$env:DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local MySQL password' -AsSecureString)).Password
$env:AUTH_JWT_SECRET = [Net.NetworkCredential]::new('', (Read-Host 'Base64 signing key' -AsSecureString)).Password
$env:OA_AUTH_WEB_ORIGIN = 'http://localhost:5173'
$env:OA_AUTH_COOKIE_SECURE = 'false'
$env:OA_ATTACHMENT_DIR = Join-Path $env:LOCALAPPDATA 'OA-System/test-attachments'
try {
    mvn -B -ntp '-DskipTests' '-Dspring-boot.run.profiles=local' '-Dspring-boot.run.arguments=--server.port=8080' spring-boot:run
} finally {
    Remove-Item Env:DB_PASSWORD,Env:AUTH_JWT_SECRET -ErrorAction SilentlyContinue
}
```

| 本地地址 | 预期结果 |
|---|---|
| http://127.0.0.1:8080/actuator/health | status 和 components.db.status 均为 UP |
| http://127.0.0.1:8080/api/v1/info | 统一成功响应，traceId 与 X-Trace-Id 相同 |
| http://127.0.0.1:8080/v3/api-docs | OpenAPI JSON 包含服务信息路由 |
| http://127.0.0.1:8080/swagger-ui/index.html | 交互式接口文档 |
| http://127.0.0.1:8080/doc.html | SpringDoc-Plus 接口文档（仅 local） |

基础配置强制 spring.sql.init.mode=never。默认关闭接口文档，local 开启文档并展示健康组件；SpringDoc-Plus 仅在 local 放行文档路径，不持久化令牌。测试专用资源排除数据源自动配置。业务账号密码、令牌和员工数据不进入配置文件。测试和构建均不执行仓库内 SQL。

使用 SpringDoc-Plus 调试登录时，选择 `/api/v1/auth/login`，在请求头添加 `X-OA-CSRF: 1`，填写测试账号并发送。登录成功后将响应的 `data.accessToken` 填入文档界面的 Bearer 鉴权配置；选择 sessionStorage 才能在应用并刷新后保留。令牌过期后，可用同一浏览器调用 `/api/v1/auth/refresh`（同样带 `X-OA-CSRF: 1`），并将新令牌填入配置。此功能仅允许本地文档来源 `http://127.0.0.1:8080`，使用 HTTP 时须设置上述 `OA_AUTH_COOKIE_SECURE=false`。
