# OA 后端

单进程模块化单体，基础端点包括服务信息、健康检查和本地 OpenAPI。业务模块边界、认证规划及数据库提案见 [架构文档](../docs/architecture/architecture-v1.md)。

## 构建与测试

在本目录使用 Maven 3.9.4 运行 `mvn verify`。Java 编译目标为 21，本机可用 JDK 25 构建。测试使用独立 test profile，不需要数据库凭据。MyBatis-Plus Boot 3 starter 与分页插件均为 3.5.18，Spring Boot 为 3.5.16。

## 本地启动

先准备已初始化的 MySQL 8 oa_demo。在 PowerShell 中运行下列命令，密码通过隐藏输入传给当前进程环境。也可以通过 IDEA 运行配置注入这三个变量，使用 local profile。服务默认仅监听回环地址。

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_demo'
$env:DB_USERNAME = Read-Host 'Local MySQL username'
$env:DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local MySQL password' -AsSecureString)).Password
try {
    java -jar target/oa-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=local
} finally {
    Remove-Item Env:DB_PASSWORD
}
```

| 本地地址 | 预期结果 |
|---|---|
| http://127.0.0.1:8080/actuator/health | status 和 components.db.status 均为 UP |
| http://127.0.0.1:8080/api/v1/info | 统一成功响应，traceId 与 X-Trace-Id 相同 |
| http://127.0.0.1:8080/v3/api-docs | OpenAPI JSON 包含服务信息路由 |
| http://127.0.0.1:8080/swagger-ui/index.html | 交互式接口文档 |

基础配置强制 spring.sql.init.mode=never。默认关闭接口文档，local 开启文档并展示健康组件；测试专用资源排除数据源自动配置。业务账号密码、令牌和员工数据不进入配置文件。测试和构建均不执行仓库内 SQL。
