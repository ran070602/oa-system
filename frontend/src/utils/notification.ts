/**
 * 通知中心的展示规则（纯函数，便于单测）。
 *
 * 通知列表按「事件发生多久了」读更自然，所以用相对时间：
 * 刚刚 / N 分钟前 / N 小时前 / 昨天 HH:mm / MM-DD / YYYY-MM-DD。
 * 时间串来自后端（北京时间 +08:00），这里只做格式化，不自己造时间。
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * 相对时间。
 * - 时间串非法 → 返回空串（调用方据此不渲染）；
 * - 时间在未来（客户端时钟略快）→ 按「刚刚」处理，不显示负数。
 */
export function formatNotificationTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''

  const diff = now.getTime() - date.getTime()
  if (diff < MINUTE) return '刚刚'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} 分钟前`

  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  if (sameDay) return `${Math.floor(diff / HOUR)} 小时前`

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  if (isYesterday) return `昨天 ${pad(date.getHours())}:${pad(date.getMinutes())}`

  if (date.getFullYear() === now.getFullYear()) return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
