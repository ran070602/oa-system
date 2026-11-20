import type { ImMessage } from '../types/im'

/** 契约：单条消息内容最多 2000 个 **Unicode 码点**（不是 UTF-16 长度） */
export const IM_CONTENT_MAX_CODE_POINTS = 2000

/** 契约：撤回窗口为发送后 2 分钟（服务端判定，前端只用来决定是否显示入口） */
export const IM_RECALL_WINDOW_MS = 2 * 60 * 1000

/**
 * 十进制字符串序号的比较。
 *
 * 序号是服务端自增的十进制字符串，**不能按字典序比**（"10" < "9" 会是 true）。
 * 这里用 BigInt 精确比较；解析失败时退化为字典序（不至于抛错让页面崩）。
 */
export function compareSequence(left: string, right: string): number {
  try {
    const a = BigInt(left)
    const b = BigInt(right)
    if (a < b) return -1
    if (a > b) return 1
    return 0
  } catch {
    return left.localeCompare(right)
  }
}

/** 按 Unicode 码点计数（超过 2000 码点服务端会拒） */
export function codePointLength(text: string): number {
  return [...text].length
}

/** 契约：content 必须是非空白文字 */
export function isBlankContent(text: string): boolean {
  return text.trim().length === 0
}

/**
 * 生成小写 UUID v4 作为 `clientMessageId`（契约要求小写 v4）。
 *
 * 发送失败重试必须复用同一个 id：这样服务端能识别重试并返回原消息，
 * 而不是存成两条。
 */
export function newClientMessageId(): string {
  const bytes = new Uint8Array(16)
  const cryptoApi = globalThis.crypto
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  // RFC 4122：版本 4、变体 10xx
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * 合并消息：按 `id` 去重（**后者覆盖前者**，用于刷新撤回与已读状态），结果按 `sequence` 升序。
 * 不改动入参数组。
 */
export function mergeMessages(current: readonly ImMessage[], incoming: readonly ImMessage[]): ImMessage[] {
  const byId = new Map<string, ImMessage>()
  for (const message of current) byId.set(message.id, message)
  for (const message of incoming) byId.set(message.id, message)
  return [...byId.values()].sort((a, b) => compareSequence(a.sequence, b.sequence))
}

/** 我的消息里已展示的最大序号（用于上报已读；没有我的可见消息时返回 null） */
export function maxSequence(messages: readonly ImMessage[]): string | null {
  let max: string | null = null
  for (const message of messages) {
    if (max === null || compareSequence(message.sequence, max) > 0) max = message.sequence
  }
  return max
}

/** 撤回提示文案（契约：撤回后 content 为 null，前端显示撤回提示） */
export function recalledLabel(isMine: boolean): string {
  return isMine ? '你撤回了一条消息' : '对方撤回了一条消息'
}

/**
 * 会话列表的摘要文案。
 * 撤回最后一条时契约给 `lastRecalled=true` 且 `lastContent=null`，优先显示撤回提示。
 */
export function conversationPreview(lastContent: string | null, lastRecalled: boolean): string {
  if (lastRecalled) return '已撤回一条消息'
  const text = (lastContent ?? '').trim()
  return text.length > 0 ? text : '暂无消息'
}

/** 是否为同一天（本地时区） */
function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * 会话列表的时间：今天 `HH:mm`、昨天 `昨天 HH:mm`、今年 `MM-DD`、更早 `YYYY-MM-DD`。
 * 服务端给的是 UTC ISO 串，这里按浏览器本地时区展示。
 */
export function formatConversationTime(iso: string, now: Date = new Date()): string {
  const time = new Date(iso)
  if (Number.isNaN(time.getTime())) return ''
  if (isSameDay(time, now)) return `${pad(time.getHours())}:${pad(time.getMinutes())}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (isSameDay(time, yesterday)) return `昨天 ${pad(time.getHours())}:${pad(time.getMinutes())}`
  if (time.getFullYear() === now.getFullYear()) return `${pad(time.getMonth() + 1)}-${pad(time.getDate())}`
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`
}

/** 消息流里的时刻：`HH:mm` */
export function formatMessageTime(iso: string): string {
  const time = new Date(iso)
  if (Number.isNaN(time.getTime())) return ''
  return `${pad(time.getHours())}:${pad(time.getMinutes())}`
}

/** 消息流里的日期分隔标签：今天 / 昨天 / YYYY-MM-DD */
export function formatDayLabel(iso: string, now: Date = new Date()): string {
  const time = new Date(iso)
  if (Number.isNaN(time.getTime())) return ''
  if (isSameDay(time, now)) return '今天'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (isSameDay(time, yesterday)) return '昨天'
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`
}

/**
 * 是否在自己的撤回窗口内。
 *
 * 窗口**由服务端判定**（`CURRENT_TIMESTAMP <= sent_at + 120s`），这里只用本地时钟
 * 决定要不要显示入口，避免用户点了必然失败。服务端拒绝时按 409/404 如实提示。
 */
export function isWithinRecallWindow(sentAt: string, now: Date = new Date()): boolean {
  const sent = new Date(sentAt)
  if (Number.isNaN(sent.getTime())) return false
  const elapsed = now.getTime() - sent.getTime()
  return elapsed >= 0 && elapsed <= IM_RECALL_WINDOW_MS
}
