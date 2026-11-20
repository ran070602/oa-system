/**
 * 即时通讯 V1 类型（契约：`docs/api/im-v1.md`）。
 *
 * 契约要求 id、员工 ID、消息序号在响应中都是**十进制字符串**（避免精度问题），
 * 所以这里一律用 `string`，只在比较时转 BigInt，不要塞进 Number。
 * 时间为 UTC ISO 8601 字符串。
 */
export interface ImConversation {
  /** 会话 ID（十进制字符串） */
  id: string
  /** 对方员工 ID（十进制字符串） */
  peerId: string
  peerName: string
  lastSequence: string
  /** 我的已读位置（只前进） */
  readSequence: string
  /** 服务端算好的未读数：对方发的、未撤回、序号大于已读位置的消息数 */
  unread: number
  /** 最后一条内容；撤回后为 null */
  lastContent: string | null
  /** 最后一条是否已撤回（为真时 lastContent 为 null） */
  lastRecalled: boolean
  updatedAt: string
}

export interface ImMessage {
  id: string
  sequence: string
  senderId: string
  clientMessageId: string
  /** 撤回后为 null */
  content: string | null
  sentAt: string
  recalledAt: string | null
  /** 发送人用它展示单聊已读状态 */
  readByPeer: boolean
}

export interface ImConversationQuery {
  page?: number
  size?: number
}

/** `before` 与 `after` 互斥，游标均不含边界（契约明确） */
export interface ImMessageQuery {
  before?: string
  after?: string
  size?: number
}
