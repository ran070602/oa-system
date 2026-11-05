# OA 架构 v1

## 部署与边界

一个 Spring Boot 进程和一个 MySQL 库构成部署单元。事务可跨同一数据源上的应用接口，数据库所有权仍按模块划分。当前实现基础设施与只读服务信息端点，各业务包只标记边界。

| 模块 | 拥有的数据及对外能力 |
|---|---|
| system | sys_user、角色权限四表。按账号检查启用状态与权限点 |
| organization | org_employee、org_department、org_position。查询员工归属、在职状态与部门负责人链 |
| leave | oa_leave_application。提交和撤回本人申请、展示业务详情 |
| approval | oa_approval_instance、task、history。接受通用业务引用，校验业务命令，经 Flowable 推进新流程 |
| attendance | 将来拥有考勤记录。消费已批准的假期，按业务事件 ID 去重 |
| notification | sys_notification。按接收账号投递、查询和标记已读 |
| integration | 将来拥有外部应用及身份映射。校验委托上下文并调用同一用例 |

每个模块在首次添加实现时使用 interfaces、application、domain、infrastructure 四个子包。Controller 在 interfaces 中接收及校验 DTO，从认证上下文提取身份，调用应用服务。application 管理事务、授权和用例编排，对外门面放在 application.api。domain 保存状态迁移和业务规则，只依赖值对象及端口。infrastructure 实现仓储端口，Mapper 和持久化对象仅本模块使用。Controller 不返回持久化对象。公共包只收纳确实共享的协议。

依赖方向为入口到应用、应用到领域、基础设施实现领域端口。跨模块仅依赖对方 application.api 的契约或已发布事件。leave 在事务内创建申请并调用 approval.start；approval 通过组织及账号查询接口解析负责人，通过返回结果或领域事件通知业务模块。引擎不导入 leave Mapper。通知和考勤不回调审批状态机。代码审查按包依赖检查，首个业务实现时增加自动边界测试。

## HTTP 与持久化约定

业务端点使用 /api/v1，成功响应包含 code、message、data、traceId。失败沿用该结构，data 为空，保留 HTTP 语义，例如 400 INVALID_ARGUMENT、404 NOT_FOUND、409 CONFLICT。Controller 使用 @Valid，应用层在非法状态迁移时抛出可映射为 409 的异常。全局 advice 隐藏内部异常详情。Actuator 和 OpenAPI 保持各自的标准协议。每个请求生成独立 Trace ID，通过响应头和 MDC 关联路由模板、耗时、方法及状态，不记录请求体或令牌。

分页从 1 开始，接口用 @Valid PageQuery，上限 100。仓储将页码和大小传给 MyBatis-Plus Page，按稳定唯一键排序，将结果映射为 PageResult。审计填充仅用于持久化对象上标记 @TableField(fill = FieldFill.INSERT) 的 createdAt 和标记 INSERT_UPDATE 的 updatedAt（LocalDateTime）。只有真实列存在时才映射，DATETIME(3) 使用统一部署时区。本阶段不增加列。审计时间不能替代审批动作历史。

## 身份、权限与集成

当前仅有本机基础端点。开放业务写接口前增加统一资源服务器认证链，校验可信发行方签名、允许算法、issuer、audience、过期时间及 scope。内部和 HR 调用均由服务器映射已验证的 (issuer, subject) 到本地账号和在职员工。外部调用还须从受信任委托令牌解析 client_id/azp，并验证应用注册状态及获准的委托范围。应用凭据独自出现不能发起员工业务。身份提供商与令牌字段契约需先评审。

审计上下文分开保存 actorEmployeeId（谁操作）、callerAppId（从哪里调用）、applicantEmployeeId（为谁申请）。首次提交从当前员工派生 applicant，必须等于 actor；审批时 actor 为任务审批人。请求中的 employeeNo 不作为身份证明。检查权限点、应用 scope、记录归属或任务分配三层条件。禁用账号和离职员工即时拒绝。未来接入已有身份提供商，无自建授权服务器。第三方请求配合应用、员工、幂等键和请求摘要去重，重放时验证摘要一致。

## 通知和审批扩展

一级请假先按既定规则在提交事务内选人、保存任务快照、追加历史并写入站内信。后续邮件等外部通道使用同事务 outbox、可重试投递与去重键。第一版不引入 MQ、Redis 或 WebSocket。新流程的版本绑定、待办来源、加签与回退规则见 [Flowable 审批集成设计](flowable-integration.md)。

## 决策记录

| ADR | 决定 | 理由与代价 |
|---|---|---|
| 001 | 模块化单体、Maven 单工程 | 一人可本地运行，同库事务简化一致性；模块隔离依靠包契约和审查 |
| 002 | Java release 21，在本机 JDK 25 构建 | 控制字节码和可用 Java API；发布前仍应在 Java 21 运行测试 |
| 003 | 手工审核数据库迁移 | 已验证的 V1 数据库可独立维护；应用不自动初始化，结构发布需单独协调 |
| 004 | 已发布流程版本不可改，任务持久化实际审批人 | 定义和组织变化不改写既有任务；每次发布增加一个版本 |
| 005 | 员工委托身份与应用身份分开 | 可追责到实际人员及调用方；接入方须具备受验证的委托令牌 |
| 006 | 默认绑定回环地址，仅 local 启用接口文档 | 基础框架可直接调试；对外部署前须落实认证、授权及入口策略 |
