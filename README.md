# OA System

OA System 是面向企业内部协同办公的系统，围绕员工、组织和审批流程，提供申请发起、审批办理和信息查询等能力。项目正在持续建设，具体上线范围和业务验收结果以相应记录为准。

Vue 3 PC 前端和 Spring Boot 后端共用一个仓库。MySQL 保存组织、认证及审批业务数据，Flowable 管理流程实例和任务。

## 功能与进度

| 业务领域 | 当前代码中的能力 |
| --- | --- |
| 员工与组织 | 员工登录、会话刷新、组织查询、通讯录、个人资料和修改密码 |
| 申请与审批 | 请假、出差、加班、转正、离职、费用报销申请；审批路径按[七类业务规则](docs/production/approval-routing-rules-2026-11.md)统一解析；支持[转办 / 前加签 / 后加签 / 回退](docs/api/approval-operations-implementation.md) |
| 差旅报销 | 草稿与附件；支持一次请求同时提交报销单与附件；直属负责人 → 财务复核 |
| 任务协同 | 工作日报、协作任务、我的待办、我的日程 |
| 通知与沟通 | 通知中心（站内消息）、即时通讯（员工单聊）、全局搜索（顶栏输入即搜、按类型深链） |
| PC 工作台 | 工作台、发起申请、审批中心、任务协同、通知中心、即时通讯、组织通讯录及个人中心 |

以上描述代码范围，不代表所有场景均已通过业务验收；通用审批扩展动作的完整浏览器验收与独立审查仍待核实。其他尚未接入的申请类型在页面中标记为开发中。业务规则和验证记录见[项目文档索引](docs/README.md)。

## 界面预览

以下截图取自本机开发环境的前端页面：业务接口由本地桩数据提供，页面中的申请、待办、考勤、消息与人员均为**演示数据**，不代表真实业务，也不是真实员工数据；截图也可能滞后于当前代码，以实际页面为准。

| 我的工作台 | 审批中心 |
| :---: | :---: |
| ![我的工作台：快捷入口、待办事项、考勤信息与我的消息](docs/images/dashboard.png) | ![审批中心：多来源待办列表、审批信息、审批流程与扩展操作](docs/images/approval-center.png) |

| 发起申请 | 协作任务 |
| :---: | :---: |
| ![发起申请：差旅、财务与人事七类业务申请入口](docs/images/apply-center.png) | ![协作任务：分配与发起的任务列表、详情与状态流转](docs/images/collaboration-tasks.png) |

| 我的日程 | 即时通讯 |
| :---: | :---: |
| ![我的日程：月历视图、任务截止日标记与当日日程清单](docs/images/collaboration-schedules.png) | ![即时通讯：员工单聊会话列表与实时消息流](docs/images/im.png) |

| 通知中心 | 组织通讯录 |
| :---: | :---: |
| ![通知中心：站内消息全部与未读筛选、单条及全部已读](docs/images/notifications.png) | ![组织通讯录：部门树、在职员工列表与单聊发起](docs/images/contacts.png) |

| 个人中心 |
| :---: |
| ![个人中心：组织与联系方式及账号安全设置](docs/images/profile.png) |

## 系统架构

PC 前端通过业务接口访问 Spring Boot 后端。OA 负责业务表单、组织权限、审计与业务接口；Flowable 负责流程定义、任务、办理人和推进，审批执行状态以流程引擎为准。MySQL 保存 OA 与流程引擎数据。更多信息见[架构文档](docs/architecture/architecture-v1.md)。

```mermaid
flowchart TB
    subgraph browser["PC 浏览器"]
        ui["Vue 3 单页应用<br/>Vite · Vue Router · Pinia · Ant Design Vue"]
    end

    subgraph process["Spring Boot 3.5.16 模块化单体 · 单进程 · Java 21"]
        security["infrastructure/security<br/>JWT 资源服务器 · 会话撤销校验"]
        web["interfaces 层<br/>Controller · /api/v1 · DTO 校验 · 身份提取"]
        business["已实现业务模块<br/>organization · system · leave · travel · im · collaboration"]
        approval["approval 模块<br/>仅 Flowable 沙箱与配置"]
        engine["Flowable 7.2.0 审批引擎"]
    end

    subgraph data["基础设施"]
        mysql[("MySQL 8<br/>OA 业务表 + Flowable 引擎表<br/>同一数据库")]
        attach["附件目录<br/>OA_ATTACHMENT_DIR"]
    end

    ui -->|"HTTP /api/v1<br/>Bearer JWT + HttpOnly 刷新 Cookie"| security
    security --> web
    web --> business
    business -->|"startProcessInstanceByKey"| engine
    business --> mysql
    engine --> mysql
    business --> attach
    approval -.->|"未被业务代码引用"| engine
```

`organization`、`system`、`leave`、`travel` 已按 interfaces / application / domain / infrastructure 分层实现；`im`（即时通讯）、`collaboration`（日程与待办）已有实现，但仍是扁平包结构。`approval` 目前只有 Flowable 沙箱与配置，`attendance`、`notification`、`integration` 仍是占位包。业务模块目前直接调用流程引擎，而不是经由 `approval` 的应用接口。

## 主要技术

| 部分 | 技术 |
| --- | --- |
| PC 前端 | Vue 3、TypeScript、Vite、Vue Router、Pinia；Ant Design Vue 与存量 Element Plus 页面共存 |
| 后端 | Java 21 编译目标、Spring Boot 3.5.16、MyBatis-Plus 3.5.18 |
| 数据与流程 | MySQL 8、Flowable 7.2.0 |
| 接口文档 | OpenAPI、SpringDoc-Plus |

依赖版本以 [backend/pom.xml](backend/pom.xml) 和 [frontend/package.json](frontend/package.json) 及锁文件为准。JDK 21 的[验收记录](docs/testing/jdk21-verification.md)是历史版本快照，当前版本的验证状态需单独确认。

## 仓库目录

```text
backend/         Spring Boot 后端
frontend/        Vue 3 PC 前端
database/        数据库脚本和执行说明
docs/            产品、接口、架构、测试与协作文档
```

排版稿（HTML/CSS）与页面截图已移出版本库（提交 `aa3f9b8`，`.gitignore` 忽略 `design-mockups/`），本地副本不参与构建。

正式业务库统一命名为 `oa_system`，OA 业务表和 Flowable 引擎表使用同一个库。正式建库和已有数据迁移见[数据库指南](database/README.md)。下面的本地联调步骤使用可写入模拟数据的独立测试库。

## 首次在 Windows 本地启动

1. 准备 MySQL 8.0.16 或更高的兼容版本、JDK（编译目标 21，本项目开发使用 25）、Maven 3.9.4、Node.js 22.12 或以上（Vite 8.3.5 的 engines 也接受 Node 20.19.x）及 npm。以下命令使用 PowerShell 7。
2. 按[数据库准备指南](database/README.md)创建本机隔离库 `oa_auth_test`，执行当前版本的迁移，准备测试账号和 Flowable 表。
3. 按[前后端联调说明](docs/testing/auth-runtime-review.md)开两个终端。在 `backend/` 配置数据库连接、签名密钥并启动服务，在 `frontend/` 安装锁定依赖并启动 Vite。
4. 打开 [健康检查](http://127.0.0.1:8080/actuator/health)确认数据库为 UP，再用本机初始化的账号登录 [OA 页面](http://localhost:5173)，刷新页面确认会话可恢复。

本地启动只启用 `local`。Spring Boot 先读取公共配置 `application.yml`（数据源、业务流程、附件等），再由 `application-local.yml` 覆盖本机配置，如开放 [SpringDoc-Plus](http://127.0.0.1:8080/doc.html)。业务流程随应用启用。

后续拉取代码时，先核对新增的数据库迁移。后端构建、启动和 Git 拉取均不会自动执行 OA 的 SQL。[后端构建与测试](backend/README.md) · [项目文档索引](docs/README.md)

## 接口文档与调试

启用本地配置后，可访问 [SpringDoc-Plus](http://127.0.0.1:8080/doc.html) 和 [OpenAPI JSON](http://127.0.0.1:8080/v3/api-docs)。Apifox 可导入 OpenAPI JSON 地址；登录和业务接口的认证要求见[登录与组织接口](docs/api/auth-organization-v1.md)。文档端点默认关闭，仅在本地配置中启用。

## 构建与测试

在 `backend/` 下运行 `mvn verify`；在 `frontend/` 下运行 `npm.cmd run build`，需要时运行 `npm.cmd test`。数据库及 Flowable 集成测试有独立的启用条件和隔离库要求，不能把默认构建通过等同于全部集成测试通过。具体步骤见[后端指南](backend/README.md)、[前端指南](frontend/README.md)和[测试文档](docs/README.md)。

## 文档与协作

- [项目文档索引](docs/README.md)：产品规则、接口、架构、测试与协作资料。
- [数据库指南](database/README.md)：数据库准备、脚本和迁移说明。
- [后端指南](backend/README.md) · [前端指南](frontend/README.md)：开发、构建与运行。
- [仓库协作规范](AGENTS.md)：开发边界、验证与交付约定。
