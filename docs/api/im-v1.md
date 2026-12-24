# 即时通讯 V1 第一批

数据库升级执行 `database/19_im_direct.sql`，先核对目标库。脚本只新增三张表，MySQL DDL 隐式提交，失败后先核对实际表结构。该批支持员工单聊和文字，群聊属于第二批。

以下 HTTP 接口均在 `/api/v1/im` 下，使用既有 Bearer Access Token 和 `ApiResponse`。会话、消息、员工 ID 和消息序号在响应中为十进制字符串；请求可发送十进制字符串以保持精度。时间为 UTC ISO 8601。

| HTTP | 参数 | data |
|---|---|---|
| POST /conversations/direct | JSON `employeeId` | 单聊会话 ID 字符串。对同一对在职员工重复发起得到同一会话 |
| GET /conversations | `page=1&size=30`，每页最多 100 | 分页结果。每条有 `id, peerId, peerName, lastSequence, readSequence, unread, lastContent, lastRecalled, updatedAt` |
| GET /unread | 无 | 当前员工未读总数 |
| GET /conversations/{id}/messages | `size=50`，最多 100。`before` 与 `after` 互斥 | 不传游标或用 `before` 时按序号倒序取最近消息。`after` 按序号正序补拉。游标均不含边界 |
| POST /conversations/{id}/messages | `clientMessageId` 为小写 UUID v4，`content` 为非空白文字，最多 2000 个 Unicode 码点 | 已保存的消息。同一会话、发送人和客户端 ID 重试相同内容时返回原消息，换内容返回 409 |
| POST /conversations/{id}/read | `sequence` 为已实际展示给用户的最大序号 | null。阅读位置只能前进 |
| POST /messages/{id}/recall | 无请求体 | null。发送人可在服务端记录的发送时间后两分钟内撤回。已撤回时重复调用返回成功 |

消息字段为 `id, sequence, senderId, clientMessageId, content, sentAt, recalledAt, readByPeer`。发送人用 `readByPeer` 展示单聊已读状态。撤回后的 `content` 为 null，前端显示撤回提示。撤回的消息不计入未读。请求参数非法返回 400，无权查看的会话或无权撤回的消息返回 404，状态冲突返回 409。

浏览器通过同源代理连接 `/api/v1/im/ws`，代理须转发 WebSocket Upgrade，Origin 与 `oa.auth.web-origin` 一致。连接打开后在 5 秒内发送一条文本帧，内容为当前 Access Token。服务端验证签名、有效期及登录会话后返回 `{"type":"READY"}`。连接只接收服务端提示，Token 不放入 URL。Access Token 刷新后用新 Token 重连。服务端发通知前复查登录会话，空闲时也会定期关闭已过期、撤销或无法继续使用的连接。正式环境使用 HTTPS/WSS。

收到 `{"type":"CHANGED"}` 后刷新会话列表和未读数，并更新当前会话已加载的消息页。建立或重建连接时收到 READY 后也执行同样的同步。用 `after` 补新消息，并重新查询已加载区间以更新撤回和已读状态。WebSocket 通知可合并，MySQL 中提交的消息才是记录依据。消息发送失败时保留内容和原 `clientMessageId` 重试。

验收时用两名测试员工验证单聊只生成一次、对方即时收到提醒、阅读后发送方看到已读、撤回后双方显示撤回提示、离线重连补齐。第三名员工访问该会话应收到 404。后端隔离库用例通过 `OA_IM_IT=1` 启用，使用专用库凭据 `OA_DB_IT_USERNAME` 和 `OA_DB_IT_PASSWORD`，在 `backend` 执行 `mvn -B -ntp -Dtest=ImDatabaseIT test`。

准备步骤见 [后端集成测试数据库](../testing/integration-database.md)。
