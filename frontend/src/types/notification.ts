/**
 * 通知中心（`docs/api/notification-center-v1.md`）的响应类型。
 *
 * 契约要点：
 * - `id` 是**字符串**（后端 `CAST(id AS CHAR)`），不要当数字用；
 * - 时间是北京时间带 `+08:00` 的偏移时间串，前端只做展示，不自己造时间；
 * - `readAt = null` 表示未读；已读时间一旦写入就不再变化（重复已读保留首次时间）。
 */
export interface NotificationItem {
  id: string
  title: string
  body: string
  /** 创建时间（北京时间，形如 2026-11-20T18:03:12.345+08:00） */
  createdAt: string
  /** 阅读时间；null = 未读 */
  readAt: string | null
}

export interface NotificationListResult {
  page: number
  size: number
  total: number
  records: NotificationItem[]
}

export interface NotificationQuery {
  /** true 只看未读；默认 false（全部） */
  unreadOnly?: boolean
  /** 从 1 开始；默认 1 */
  page?: number
  /** 默认 20，后端上限 100 */
  size?: number
}

export interface NotificationUnreadCount {
  unreadCount: number
}

export interface NotificationReadAllResult {
  updatedCount: number
}
