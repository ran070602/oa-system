# 通知中心 V1

站内通知与即时通讯、待办独立：待办表示仍需处理的业务，通知记录已发生的事件。读通知不会完成任务。

接口均需 Bearer Access Token，统一响应 `code,message,data,traceId`。接收账号取自会话，不接受客户端指定。

| 方法与路径 | 参数与响应 data |
| --- | --- |
| GET /api/v1/notifications | 可传 `unreadOnly=true`，默认全部；`page` 默认 1，`size` 默认 20，上限 100。返回 `page,size,total,records`。记录含 `id,title,body,createdAt,readAt`，ID 为字符串，时间为北京时间（带 `+08:00`），`readAt=null` 表示未读。按创建时间、ID 倒序。 |
| GET /api/v1/notifications/unread-count | `{"unreadCount":2}`，与分页无关。 |
| POST /api/v1/notifications/{id}/read | 无请求体，成功返回 `null`。重复调用成功且保留首次阅读时间。 |
| POST /api/v1/notifications/read-all | 无请求体，返回 `{"updatedCount":2}`，只标记当前账号的未读记录。 |

无效参数返回 400，未登录返回 401，不存在或不属于本人的通知返回 404。列表与未读数可在进入页面或完成已读操作后重新请求。

复用初始化脚本中的 `sys_notification`，无需新增迁移：`recipient_id` 外键指向账号，`read_at` 保存阅读时间，已有索引按接收人、已读时间和创建时间组织。任务通知的旧审批实例字段 `instance_id` 留空，保留历史记录和原外键。通知不接受用户直接发送，本批只在员工为他人指派任务、他人完成任务时写入，分别通知负责人和发起人；自己给自己办的任务不发通知。变更和通知在同一个事务中，失效接收账号不再写入。

本批不提供审批事件通知、公告、实时推送或业务详情跳转。
