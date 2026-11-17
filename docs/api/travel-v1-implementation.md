# 出差与差旅报销开发说明

本文件描述开发中的实现，不代表正式上线验收。下文记录差旅报销草稿和附件接口。

差旅报销 V1 只解析申请人的上一级负责人。隔离库集成测试 TravelExpenseDatabaseIT 覆盖普通员工提交 71、72、73 小时的报销申请：三笔均仅生成部门负责人的一级待办；负责人同意后流程结束，没有总部待办。该测试通过业务服务提交和办理，浏览器联调另行验收。

## 前置条件

- 仅在经确认的隔离库按顺序审查并执行 09–12；MySQL DDL 隐式提交、脚本不可盲目重复执行。请假提交现在依赖 09。
- 后端使用 `local` 配置，`OA_ATTACHMENT_DIR` 指向服务端受保护、非静态公开目录；缺少该配置时附件上传和下载不可用。正式环境需独立确定持久化、备份与恢复机制。
- 当前出差接口复用 `leave.submit`、`leave.decide`、`leave.withdraw` 权限，是否拆分权限点须后续评审。不同员工的申请、任务和附件在服务端校验身份及归属。

## 出差接口

- `POST /api/v1/business-trips` 提交并启动 Flowable；请求包括 `businessType`、`departureCity`、`destinationCity`、`startTime`、`endTime`、`estimatedAmount`、`purpose`、`remark`、`requestId`。时间使用整点 `+08:00`，请求标识使用 UUID，同键同内容返回原申请。
- `GET /api/v1/business-trips` 查询本人申请；`GET /api/v1/business-trips/todo` 查询本人待办；`GET /api/v1/business-trips/done` 查询本人已办，均支持 `page`、`size`。
- `GET /api/v1/business-trips/{id}` 查看授权详情与历史；`POST /api/v1/business-trips/tasks/{taskId}/complete` 办理；`POST /api/v1/business-trips/{id}/withdraw` 撤回。驳回意见必填。
- 出差与请假共用员工行锁和时段检查；历史结果未知的记录保守阻止重叠。审批状态以 Flowable 为准。

## 差旅报销草稿

- `GET /api/v1/travel-expense-drafts` 查询本人最近 100 条草稿；`POST` 创建草稿，使用 `requestId` 防止相同请求重复创建。
- `GET /api/v1/travel-expense-drafts/{draftId}/attachments` 列出本人草稿附件；`POST` 同一路径上传单个附件；`GET /api/v1/travel-expense-drafts/attachments/{id}` 由本人下载。只允许 PDF、PNG、JPG，最多 5 个、每个不超过 10 MiB；服务端检查文件头和扩展名。
- 附件以随机 ID 存储，下载使用附件形式并禁止浏览器嗅探；数据库事务回滚时尝试删除本次新写文件。进程异常退出可能产生孤儿文件，正式部署前需制定安全盘点与清理方案，不得盲目删除文件。

## 验证边界

隔离库集成测试需要环境变量 `OA_LEAVE_IT=1`、`OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`，分别显式运行 `TravelDatabaseIT` 和 `TravelExpenseDatabaseIT`；默认 `mvn verify` 不会执行名称为 `*IT` 的测试。测试包含并发提交并保留标有 fixture 的申请，不得把测试库数据当作正式数据。不要记录凭据或令牌。
