# OA System

Vue 3 PC 前端和 Spring Boot 后端共用一个仓库。MySQL 保存组织、认证及审批业务数据，Flowable 管理流程实例和任务。

正式业务库统一命名为 `oa_system`，OA 业务表和 Flowable 引擎表使用同一个库。正式建库和已有数据迁移见[数据库指南](database/README.md)。下面的本地联调步骤使用可写入模拟数据的独立测试库。

## 首次在 Windows 本地启动

1. 准备 MySQL 8.0.16 或更高的兼容版本、JDK（编译目标 21，本项目开发使用 25）、Maven 3.9.4、Node.js 22.12 或以上及 npm。以下命令使用 PowerShell 7。
2. 按[数据库准备指南](database/README.md)创建本机隔离库 `oa_auth_test`，执行当前版本的迁移，准备测试账号和 Flowable 表。
3. 按[前后端联调说明](docs/testing/auth-runtime-review.md)开两个终端。在 `backend/` 配置数据库连接、签名密钥并启动服务，在 `frontend/` 安装锁定依赖并启动 Vite。
4. 打开 [健康检查](http://127.0.0.1:8080/actuator/health)确认数据库为 UP，再用本机初始化的账号登录 [OA 页面](http://localhost:5173)，刷新页面确认会话可恢复。

本地启动只启用 `local`。Spring Boot 先读取公共配置 `application.yml`（数据源、业务流程、附件等），再由 `application-local.yml` 覆盖本机配置，如开放 [SpringDoc-Plus](http://127.0.0.1:8080/doc.html)。业务流程随应用启用。

后续拉取代码时，先核对新增的数据库迁移。后端构建、启动和 Git 拉取均不会自动执行 OA 的 SQL。[后端构建与测试](backend/README.md) · [项目文档索引](docs/README.md)
