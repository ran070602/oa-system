import type { PageResult } from '../types/api'
import type { ImConversation, ImConversationQuery, ImMessage, ImMessageQuery } from '../types/im'
import { getData, postData } from './http'

/**
 * 即时通讯 V1 接口（契约：`docs/api/im-v1.md`）。
 *
 * 与其它模块同口径：接口层不放任何演示数据，测试替身只存在于测试文件里。
 * 请求只带 Bearer：Origin / `X-OA-CSRF` 那套边界校验只作用于
 * `/api/v1/auth/login|refresh|logout`（`SecurityConfig` 的 boundaryFilter）。
 */

/** 创建或复用与指定员工的单聊；同一对在职员工重复调用得到同一会话。返回会话 ID（十进制字符串）。 */
export function openDirectConversation(employeeId: number): Promise<string> {
  return postData('/v1/im/conversations/direct', { employeeId })
}

export function getConversations(query: ImConversationQuery = {}): Promise<PageResult<ImConversation>> {
  return getData('/v1/im/conversations', { params: query })
}

/** 当前员工未读消息总数（契约里就是一个数字，不是分页对象）。 */
export function getUnreadTotal(): Promise<number> {
  return getData('/v1/im/unread')
}

/**
 * 按序号游标取消息。
 * 不传游标或用 `before` 时按序号**倒序**取最近消息；`after` 按序号正序补拉。游标不含边界。
 */
export function getMessages(conversationId: string, query: ImMessageQuery = {}): Promise<ImMessage[]> {
  return getData(`/v1/im/conversations/${conversationId}/messages`, { params: query })
}

/**
 * 发送文字消息。
 *
 * `clientMessageId` 是幂等键：同一会话、同一发送人、同一 id 重试相同内容会返回**原消息**，
 * 换内容则 409。所以失败重试必须复用同一个 id，不能新生成。
 */
export function sendMessage(conversationId: string, clientMessageId: string, content: string): Promise<ImMessage> {
  return postData(`/v1/im/conversations/${conversationId}/messages`, { clientMessageId, content })
}

/** 上报「已实际展示给用户的最大序号」；服务端只允许前进。 */
export function markConversationRead(conversationId: string, sequence: string): Promise<null> {
  return postData(`/v1/im/conversations/${conversationId}/read`, { sequence })
}

/** 撤回本人发出的消息；服务端判定 2 分钟窗口，已撤回时重复调用返回成功。 */
export function recallMessage(messageId: string): Promise<null> {
  return postData(`/v1/im/messages/${messageId}/recall`, undefined)
}
