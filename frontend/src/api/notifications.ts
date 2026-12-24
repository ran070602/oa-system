/**
 * 通知中心接口（`docs/api/notification-center-v1.md`）。
 *
 * 四个端点都只作用于**当前登录账号**（接收人取自会话，不接受客户端指定）：
 * - 列表 / 未读数 / 单条已读 / 全部已读；
 * - 本批**没有实时推送**，列表与未读数由调用方在进入页面、已读操作后与切页时重新请求；
 * - 404 表示「通知不存在或不属于本人」，两者不区分（区分等于泄露他人数据是否存在）。
 */
import { getData, postData } from './http'
import type {
  NotificationListResult,
  NotificationQuery,
  NotificationReadAllResult,
  NotificationUnreadCount,
} from '../types/notification'

/** 通知列表：`unreadOnly` 省略即全部；分页默认 1 / 20，上限 100（由后端兜底） */
export function getNotifications(query: NotificationQuery = {}): Promise<NotificationListResult> {
  return getData<NotificationListResult>('/v1/notifications', { params: query })
}

/** 未读总数：与分页无关，用于侧栏 / 顶栏铃铛角标 */
export function getNotificationUnreadCount(): Promise<NotificationUnreadCount> {
  return getData<NotificationUnreadCount>('/v1/notifications/unread-count')
}

/** 单条已读：无请求体，成功返回 null；重复调用成功且保留首次阅读时间 */
export function markNotificationRead(id: string): Promise<null> {
  return postData<null>(`/v1/notifications/${id}/read`, undefined)
}

/** 全部已读：只标记当前账号的未读记录，返回本次更新条数 */
export function markAllNotificationsRead(): Promise<NotificationReadAllResult> {
  return postData<NotificationReadAllResult>('/v1/notifications/read-all', undefined)
}
