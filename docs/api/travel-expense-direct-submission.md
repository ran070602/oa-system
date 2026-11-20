# 差旅报销一次提交接口

`POST /api/v1/travel-expenses` 支持 `multipart/form-data`。使用原有 Bearer 认证与 `leave.submit` 权限。

- `request`：必填 JSON part，类型为 `application/json`，字段为 `businessType`、`startTime`、`endTime`、`requestedAmount`（选填）、`purpose`、`requestId`。
- `files`：选填，可重复同名 part，最多 5 个 PDF / PNG / JPEG，每个最多 10 MiB。服务端校验大小、文件头与扩展名。应用请求上限为 52 MiB；部署时反向代理也应允许至少 52 MiB。
- 成功返回现有 `ApiResponse` 回执，`data` 包含字符串 `applicationId` 和原始 `submittedAt`。
- 同一申请人、同一 `requestId`、同一表单与附件顺序、文件名和内容，重试返回原回执。标识相同而内容不同返回 409；响应不确定时先原样重试，避免用新键重复发起。

继续复用报销单和附件表，无需数据库迁移。报销单、附件元数据及 Flowable 流程共用事务；数据库回滚会尝试清除该次已写入的文件。进程异常退出的孤儿文件仍需盘点。上线前配置受保护的 `OA_ATTACHMENT_DIR`。原 JSON 草稿提交入口保留，已提交的报销单不再接受追加附件，审批仍为一级。
