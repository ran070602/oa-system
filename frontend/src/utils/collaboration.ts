/**
 * 任务协同的纯函数：日期窗口与月历网格、展示文案、状态操作判定。
 *
 * 这里只放**不依赖组件与网络**的逻辑，便于单测覆盖；页面里的请求编排放在各自的 store。
 *
 * 时间口径（与后端一致）：
 * - 「日期」一律 `YYYY-MM-DD`；「带偏移的日期时间」一律 `YYYY-MM-DDTHH:mm:ss+08:00`；
 * - 后端返回的日报提交时间 / 任务创建时间是**本地日期时间、不带偏移**，只做裁剪展示；
 * - 所有「今天」都按**北京时间**算，不能用浏览器本地时区（部署到别的时区会错一天）。
 */

import type { DailyReport, WorkTask } from '../types/collaboration'
import type { Schedule, ScheduleDeadline, TodoItem } from '../types/personal-work'

/** 字段上限，与后端 `@Size` 注解一致 */
export const TASK_TITLE_MAX = 160
export const TASK_DESCRIPTION_MAX = 4000
export const REPORT_FIELD_MAX = 4000
export const SCHEDULE_TITLE_MAX = 160
export const SCHEDULE_DESCRIPTION_MAX = 4000

/** 日历窗口上限（后端校验最长 93 天） */
export const SCHEDULE_WINDOW_MAX_DAYS = 93

const BEIJING_TIME_ZONE = 'Asia/Shanghai'

/** 北京时间的今天，`YYYY-MM-DD` */
export function todayDate(): string {
  // en-CA 的日期格式就是 YYYY-MM-DD，避免手写补零
  return new Date().toLocaleDateString('en-CA', { timeZone: BEIJING_TIME_ZONE })
}

/** 北京时间此刻，`YYYY-MM-DDTHH:mm:ss` */
function nowBeijingDateTime(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: BEIJING_TIME_ZONE,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(new Date())) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  // 24:00 是 Intl 在 hour12:false 下的已知边界，归一到 00:00:00
  const hour = parts.hour === '24' ? '00' : parts.hour
  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}:${parts.second}`
}

/** 当前北京时间用于和「不含偏移的本地日期时间」比较 */
function beijingNowWithoutOffset(): string {
  return nowBeijingDateTime()
}

/**
 * 判断不带偏移的本地日期时间是否已经过去（用于「过去时段应被本地拦下」这类预校验）。
 * 字符串都是同一时区的定长格式，直接比较即可，不做 Date 解析。
 */
export function isPastLocalDateTime(value: string): boolean {
  return stripDateTime(value) < beijingNowWithoutOffset()
}

/** 取日期时间的前 16 位（`YYYY-MM-DDTHH:mm`），兼容带偏移与不带偏移两种返回 */
export function toMinutePrecision(value: string): string {
  return value.slice(0, 16)
}

/** 去掉 `T` 与秒，变成 `YYYY-MM-DD HH:mm`；空值给空串 */
function stripDateTime(value: string): string {
  return value.replace('T', ' ').slice(0, 16)
}

/** 展示用的日期时间：`2026-11-20 18:32`；null 返回空串 */
export function formatDateTimeText(value: string | null | undefined): string {
  if (!value) return ''
  return stripDateTime(value)
}

/** 展示用的日期：`YYYY-MM-DD`；null 显示占位符 */
export function formatDateText(value: string | null | undefined, placeholder = '—'): string {
  return value ? value.slice(0, 10) : placeholder
}

/** 带偏移的日程时间 → 北京时间的 `YYYY-MM-DD`（只取日期部分，不换时区） */
export function scheduleDate(schedule: Pick<Schedule, 'startAt'>): string {
  return schedule.startAt.slice(0, 10)
}

/** 日程时间区间展示：`14:00 – 15:00`（同一天）或 `11-23 14:00 – 11-24 09:00`（跨天） */
export function scheduleTimeRange(schedule: Pick<Schedule, 'startAt' | 'endAt'>): string {
  const startDate = schedule.startAt.slice(0, 10)
  const endDate = schedule.endAt.slice(0, 10)
  const startTime = schedule.startAt.slice(11, 16)
  const endTime = schedule.endAt.slice(11, 16)
  if (startDate === endDate) return `${startTime} – ${endTime}`
  return `${startDate.slice(5)} ${startTime} – ${endDate.slice(5)} ${endTime}`
}

/** 编辑日程：把带偏移的开始/结束时间拆成日期与时刻，供两个控件分别使用 */
export function splitScheduleDateTime(value: string): { date: string; time: string } {
  return { date: value.slice(0, 10), time: value.slice(11, 16) }
}

/**
 * 组装日程时间：`YYYY-MM-DD` + `HH:mm` → `YYYY-MM-DDTHH:mm:00+08:00`。
 * 后端字段是 `OffsetDateTime`，必须带偏移，否则会被当成 UTC 解析。
 */
export function joinScheduleDateTime(date: string, time: string): string {
  return `${date}T${time}:00+08:00`
}

/** 结束时间必须晚于开始时间；两个值偏移相同，直接字符串比较 */
export function isEndAfterStart(startAt: string, endAt: string): boolean {
  return endAt > startAt
}

// ---- 日报 ----

/** 日报是否已提交 */
export function isReportSubmitted(report: Pick<DailyReport, 'submittedAt'>): boolean {
  return report.submittedAt !== null
}

/** 日报列表摘要：今日完成的第一行，空则给占位 */
export function reportSummary(report: Pick<DailyReport, 'completed'>): string {
  const text = (report.completed ?? '').trim()
  if (!text) return '（未填写今日完成）'
  const firstLine = text.split('\n')[0] ?? ''
  return firstLine.length > 40 ? `${firstLine.slice(0, 40)}…` : firstLine
}

/** 日报日期是否可写：不能是未来日期 */
export function isReportDateAllowed(date: string, today = todayDate()): boolean {
  return date <= today
}

// ---- 月历 ----

interface DateParts {
  year: number
  month: number
  day: number
}

function parseDateParts(date: string): DateParts {
  const [year, month, day] = date.split('-').map((part) => Number(part))
  return { year: year ?? 0, month: month ?? 1, day: day ?? 1 }
}

function toDateString(parts: DateParts): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`
}

/** 以 UTC 计算日期加减，避免本地时区与夏令时影响 */
function shiftDate(date: string, days: number): string {
  const { year, month, day } = parseDateParts(date)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return toDateString({
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  })
}

/**
 * 月历窗口：`[本月 1 日, 下月 1 日)`，左闭右开，交给 `/schedules` 与 `/schedules/task-deadlines`。
 * 一个月最多 31 天，远小于后端 93 天上限。
 */
export function monthWindow(year: number, month: number): { from: string; to: string } {
  const next = shiftMonth(year, month, 1)
  return { from: toDateString({ year, month, day: 1 }), to: toDateString({ year: next.year, month: next.month, day: 1 }) }
}

/** 月份加减，返回归一化后的年月 */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const zeroBased = month - 1 + delta
  return { year: year + Math.floor(zeroBased / 12), month: ((zeroBased % 12) + 12) % 12 + 1 }
}

/**
 * 月历网格：周一开头的 6 行 × 7 列 = 42 个日期，包含上下月用于补齐的日期。
 * 固定 42 格是为了翻月时高度不跳动。
 */
export function monthGridDates(year: number, month: number): string[] {
  const first = toDateString({ year, month, day: 1 })
  const { year: firstYear, month: firstMonth, day: firstDay } = parseDateParts(first)
  // getUTCDay：0=周日，这里换算成「周一=0」的偏移
  const weekday = new Date(Date.UTC(firstYear, firstMonth - 1, firstDay)).getUTCDay()
  const offset = (weekday + 6) % 7
  const start = shiftDate(first, -offset)
  return Array.from({ length: 42 }, (_, index) => shiftDate(start, index))
}

/** 是否属于指定年月（月历里区分上下月的补位格子） */
export function isSameMonth(date: string, year: number, month: number): boolean {
  const parts = parseDateParts(date)
  return parts.year === year && parts.month === month
}

/** 日期在月历里的日号（去掉前导零的展示形式） */
export function dayOfMonth(date: string): number {
  return parseDateParts(date).day
}

/** 中文星期，用于选中日期的标题 */
export function weekdayText(date: string): string {
  const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
  const { year, month, day } = parseDateParts(date)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return labels[(weekday + 6) % 7] ?? ''
}

/** 「11 月 20 日 周五」 */
export function dateHeading(date: string): string {
  const { month, day } = parseDateParts(date)
  return `${month} 月 ${day} 日 ${weekdayText(date)}`
}

/** 日程是否覆盖某一天（同一天内按日期比较，跨天日程会出现在它覆盖的每一天） */
export function scheduleCoversDate(schedule: Pick<Schedule, 'startAt' | 'endAt'>, date: string): boolean {
  const startDate = schedule.startAt.slice(0, 10)
  // 结束时间是右开区间：结束当天 00:00 不算覆盖那一天
  const endDate = schedule.endAt.slice(11, 16) === '00:00' ? shiftDate(schedule.endAt.slice(0, 10), -1) : schedule.endAt.slice(0, 10)
  return startDate <= date && date <= endDate
}

/** 按日期聚合日程，供月历单元格与当日清单使用；每天内部按开始时间升序 */
export function groupSchedulesByDate(schedules: Schedule[], dates: string[]): Map<string, Schedule[]> {
  const grouped = new Map<string, Schedule[]>()
  for (const date of dates) {
    const matched = schedules.filter((schedule) => scheduleCoversDate(schedule, date))
    if (matched.length) grouped.set(date, sortSchedules(matched))
  }
  return grouped
}

/** 按日期聚合任务截止日标记（只读，不可在日历里编辑） */
export function groupDeadlinesByDate(deadlines: ScheduleDeadline[]): Map<string, ScheduleDeadline[]> {
  const grouped = new Map<string, ScheduleDeadline[]>()
  for (const deadline of deadlines) {
    const existing = grouped.get(deadline.dueDate)
    if (existing) existing.push(deadline)
    else grouped.set(deadline.dueDate, [deadline])
  }
  return grouped
}

/** 某一天的日程按开始时间排序（后端已升序，这里兜底） */
export function sortSchedules(schedules: Schedule[]): Schedule[] {
  return [...schedules].sort((left, right) => left.startAt.localeCompare(right.startAt) || left.id.localeCompare(right.id))
}

// ---- 协作任务 ----

export type WorkTaskAction = 'START' | 'COMPLETE' | 'CANCEL'

export interface WorkTaskActionAvailability {
  /** 可执行的操作，按展示顺序排列 */
  actions: WorkTaskAction[]
  /** 主操作（每个区域只允许一个 primary）；没有可执行操作时为 null */
  primary: WorkTaskAction | null
}

/**
 * 任务可执行的操作。
 *
 * 后端规则（`CollaborationService.changeTask`）：
 * - 非取消流转**只有负责人**能做：OPEN → IN_PROGRESS / COMPLETED，IN_PROGRESS → COMPLETED；
 * - **取消只有发起人**能做，且只能取消未完成的任务；
 * - 已完成 / 已取消是终态，任何人都不能再改（页面因此不渲染操作按钮）。
 */
export function workTaskActions(task: Pick<WorkTask, 'status' | 'creatorId' | 'assigneeId'>, myEmployeeId: string): WorkTaskActionAvailability {
  if (task.status !== 'OPEN' && task.status !== 'IN_PROGRESS') return { actions: [], primary: null }

  const actions: WorkTaskAction[] = []
  const isAssignee = task.assigneeId === myEmployeeId
  const isCreator = task.creatorId === myEmployeeId

  if (isAssignee) {
    if (task.status === 'OPEN') actions.push('START')
    actions.push('COMPLETE')
  }
  if (isCreator) actions.push('CANCEL')

  // 主操作优先「推进任务」，取消永远不是主操作（不可逆，必须有二次确认）
  const primary = actions.find((action) => action !== 'CANCEL') ?? null
  return { actions, primary }
}

export const WORK_TASK_ACTION_LABELS: Record<WorkTaskAction, string> = {
  START: '开始处理',
  COMPLETE: '标记完成',
  CANCEL: '取消任务',
}

/** 任务是否已截止（截止日早于今天且未完成） */
export function isTaskOverdue(task: Pick<WorkTask, 'status' | 'dueDate'>, today = todayDate()): boolean {
  if (!task.dueDate) return false
  if (task.status !== 'OPEN' && task.status !== 'IN_PROGRESS') return false
  return task.dueDate < today
}

// ---- 我的待办 ----

/**
 * 待办列表标识：契约要求用 `source + taskId`。
 * 审批条目的 `id` 是业务申请 ID、`taskId` 是 Flowable 任务 ID，两者不能混用。
 */
export function todoKey(item: Pick<TodoItem, 'source' | 'taskId'>): string {
  return `${item.source}:${item.taskId}`
}

/** 待办标题：审批来源补上申请人（后端标题是固定的「请假审批」这类类型名） */
export function todoTitle(item: Pick<TodoItem, 'title' | 'applicantName'>): string {
  return item.applicantName ? `${item.applicantName} · ${item.title}` : item.title
}

/**
 * 「去处理」目标：
 * - 协作任务 → 协作任务页并用 `?task=` 预选；
 * - 三类审批 → 审批中心待办页并用 `?task=` 预选 Flowable 任务；
 * 未知来源返回 null，页面据此不渲染跳转入口（不猜目标）。
 */
export function todoTarget(item: Pick<TodoItem, 'source' | 'taskId'>): { path: string; query: Record<string, string> } | null {
  switch (item.source) {
    case 'WORK_TASK':
      return { path: '/collab/tasks', query: { task: item.taskId } }
    case 'LEAVE':
    case 'BUSINESS_TRIP':
    case 'TRAVEL_EXPENSE':
      return { path: '/approvals/todo', query: { task: item.taskId } }
    default:
      return null
  }
}

/** 列表分页参数兜底，避免把 0 / 负数传给后端 */
export function normalizePage(page: number, size: number): { page: number; size: number } {
  return { page: page < 1 ? 1 : page, size: size < 1 ? 20 : size }
}
