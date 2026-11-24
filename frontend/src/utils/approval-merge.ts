/**
 * 审批中心「三业务合并单列表」的归一化与归并逻辑（纯函数，可单测）。
 *
 * ## 为什么需要这一层
 * 请假、出差、差旅报销是**三套独立契约**：字段名不同（`reason` / `purpose`）、
 * 详情结构不同（请假的 `currentTask` 是对象，出差/报销的 `currentTaskId` 是字符串）、
 * 已办行的形状也不同（请假是平铺，出差/报销是 `{application, taskId, ...}` 嵌套）。
 * 页面只认一种行，所以先各自归一，再合并。
 *
 * ## 排序规则（已确认）
 * - 主键：**时间倒序**。待办 / 我的申请用 `submittedAt`；已办用 `handledAt`。
 * - 并列：**业务类型升序**（固定声明顺序 leave → business-trip → travel-expense）。
 * - 同源内：**保持该来源返回的顺序**，永不重排。
 *
 * 实现上用**稳定 K 路归并**而不是"取回来重新排序"：
 * 归并只在主键上比较，并列时取声明顺序更靠前的那个来源的队首，每个来源内部只前进不重排。
 * 这样"各源取前 N 条即可推出全局前 N 条"这个前提由构造保证，
 * 也不会因为各源自身次级键不同（列表按表 id、已办按事件 id）而在翻页边界漏行或重复。
 */
import type {
  ExpenseDetail,
  ExpenseDoneItem,
  ExpenseSummary,
  TripDetail,
  TripDoneItem,
  TripSummary,
} from '../types/travel'
import type { LeaveDetail, LeaveDoneItem, LeaveSummary, LeaveTodoItem } from '../types/leave'
import type { StaffDetail, StaffDoneItem, StaffSummary } from '../types/staff-application'
import type { ExpenseApplicationDone, ExpenseApplicationDetail, ExpenseApplicationSummary } from '../types/expense'
import { overtimeTypeLabel } from './staff-application'
import { formatDuration, wireToDisplay } from './leave'

/**
 * 业务类型。取值与后端 `businessType` 一致。
 *
 * 人事三兄弟（加班 / 转正 / 离职）共用同一套后端契约
 * （`/api/v1/staff-applications/{type}`，见 `docs/api/staff-applications-v1.md`），
 * 但在这里仍是**三个独立来源**：它们的列表 / 待办 / 已办各自分页，
 * 归并层需要按来源独立取数与独立失败。
 *
 * `travel-expense`（差旅报销，`/travel-expenses`）与 `expense`（普通费用报销，`/expense-applications`）
 * 是**两套端点与两张数据表**，不能合并成一个来源。
 */
export type ApprovalBusiness =
  | 'leave'
  | 'business-trip'
  | 'travel-expense'
  | 'overtime'
  | 'regularization'
  | 'resignation'
  | 'expense'

/** 声明顺序 = 并列时的先后顺序（不要随意调整，它决定翻页稳定性） */
export const APPROVAL_BUSINESS_ORDER: readonly ApprovalBusiness[] = [
  'leave',
  'business-trip',
  'travel-expense',
  'overtime',
  'regularization',
  'resignation',
  'expense',
]

export const APPROVAL_BUSINESS_LABEL: Record<ApprovalBusiness, string> = {
  leave: '请假',
  'business-trip': '出差',
  'travel-expense': '差旅报销',
  overtime: '加班',
  regularization: '转正',
  resignation: '离职',
  expense: '费用报销',
}

/** 人事三类（路径值 = 后端 `{type}`）；**其余业务不在此列** */
export const STAFF_APPROVAL_BUSINESSES: readonly ApprovalBusiness[] = [
  'overtime',
  'regularization',
  'resignation',
]

/** 是否为人事类业务（加班/转正/离职）。调用方据此选 API 与错误分类器 */
export function isStaffBusiness(business: ApprovalBusiness): boolean {
  return STAFF_APPROVAL_BUSINESSES.includes(business)
}

/** 归一后的审批历史事件。三个业务的字段形状本来就一致，这里只把 `action` 放宽为 string */
export interface ApprovalHistoryItem {
  action: string
  actorName: string
  nodeName?: string | null
  occurredAt: string
  comment?: string | null
  /**
   * 通用审批扩展动作的目标人（转办 / 加签 / 回退才有）。
   * 契约：`targetEmployeeId`、`targetEmployeeName`、`taskKind`（BUSINESS / ADD_SIGN_BEFORE / ADD_SIGN_AFTER）。
   */
  targetEmployeeId?: string | null
  targetEmployeeName?: string | null
  taskKind?: string | null
}

/** 归一后的流程节点 */
export interface ApprovalNode {
  nodeKey?: string | null
  nodeName?: string | null
  assigneeName?: string | null
}

/** 归一后的详情（右栏「审批流程」只用这三项 + 当前节点） */
export interface ApprovalDetail {
  history: ApprovalHistoryItem[]
  currentNode: ApprovalNode | null
  /** 当前任务 ID。请假的详情给的是对象，这里统一取成字符串 */
  currentTaskId: string | null
  /** 可执行动作，**只以服务端返回为准** */
  allowedActions: string[]
  /**
   * 仅详情里才有的长文本（例如转正的试用期工作小结、离职的交接说明）。
   * 列表摘要不含这些字段，所以只能等详情到达后再展示。
   */
  sections?: Array<{ label: string; text: string }>
}

/**
 * 归一后的列表行 —— 审批中心左栏卡片与右栏详情共用的唯一行类型。
 * `timeKey` 是归并排序用的时间（待办/我的申请=提交时间，已办=办理时间）。
 */
export interface ApprovalRow {
  /** 列表 key：同一单在不同页签要能区分 */
  key: string
  business: ApprovalBusiness
  /** 业务名，卡片标题用它（请假 / 出差 / 差旅报销） */
  businessLabel: string
  applicationId: string
  taskId: string | null
  applicantName: string
  departmentName: string
  /** 子类型字段的标签：假别 / 出差类型 / 报销类型 */
  typeFieldLabel: string
  /** 子类型取值：事假 / 客户拜访 … */
  typeLabel: string
  /** 事由字段的标签：请假事由 / 出差事由 / 报销说明 */
  reasonLabel: string
  reason: string
  startTime: string
  endTime: string
  durationHours: number
  status: string
  submittedAt: string
  timeKey: string
  currentNode: ApprovalNode | null
  /** 该业务独有的只读字段（城市、金额等），渲染在详情字段网格里 */
  extraFields: Array<{ label: string; value: string }>
  /**
   * 列表行自带的可执行动作。**只有请假的列表接口返回它**；
   * 出差/报销的列表不返回，只能等详情。详情到达前用它兜底，详情到达后以详情为准。
   */
  allowedActions: string[]
  /** 已办行才有 */
  action?: string | null
  handledAt?: string | null
}

/* -------------------------------------------------------------------------- */
/* 三方归一                                                                     */
/* -------------------------------------------------------------------------- */

function joinCity(from: string | null | undefined, to: string | null | undefined): string {
  const a = (from ?? '').trim()
  const b = (to ?? '').trim()
  if (!a && !b) return ''
  if (!a) return b
  if (!b) return a
  return `${a} → ${b}`
}

function moneyText(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return String(value)
  return `¥ ${num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** 请假行。`leaveTypeLabel` 由调用方注入，避免本模块反向依赖 leave 视图层工具 */
export function normalizeLeaveRow(
  row: LeaveSummary | LeaveTodoItem | LeaveDoneItem,
  leaveTypeLabel: (value: string) => string,
): ApprovalRow {
  const done = row as LeaveDoneItem
  const taskId = (row as LeaveTodoItem).taskId ?? null
  return {
    key: `leave:${row.applicationId}:${taskId ?? ''}`,
    business: 'leave',
    businessLabel: APPROVAL_BUSINESS_LABEL.leave,
    applicationId: row.applicationId,
    taskId,
    applicantName: row.applicantName,
    departmentName: row.departmentName,
    typeFieldLabel: '假别',
    typeLabel: leaveTypeLabel(row.leaveType),
    reasonLabel: '请假事由',
    reason: row.reason ?? '',
    startTime: row.startTime,
    endTime: row.endTime,
    durationHours: row.durationHours,
    status: row.status,
    submittedAt: row.submittedAt,
    timeKey: done.handledAt || row.submittedAt,
    currentNode: row.currentNode ?? null,
    extraFields: [],
    allowedActions: row.allowedActions ?? [],
    action: done.action ?? null,
    handledAt: done.handledAt ?? null,
  }
}

/** 出差行 */
export function normalizeTripRow(
  row: TripSummary,
  tripTypeLabel: (value: string) => string,
): ApprovalRow {
  return {
    key: `business-trip:${row.applicationId}:${row.taskId ?? ''}`,
    business: 'business-trip',
    businessLabel: APPROVAL_BUSINESS_LABEL['business-trip'],
    applicationId: row.applicationId,
    taskId: row.taskId ?? null,
    applicantName: row.applicantName,
    departmentName: row.departmentName,
    typeFieldLabel: '出差类型',
    typeLabel: tripTypeLabel(row.tripType),
    reasonLabel: '出差事由',
    reason: row.purpose ?? '',
    startTime: row.startTime,
    endTime: row.endTime,
    durationHours: row.durationHours,
    status: row.status,
    submittedAt: row.submittedAt,
    timeKey: row.submittedAt,
    currentNode: row.currentNode ?? null,
    extraFields: [
      { label: '出发城市', value: row.departureCity || '—' },
      { label: '目的城市', value: row.destinationCity || '—' },
    ],
    allowedActions: [],
  }
}

/** 出差已办行（嵌套结构） */
export function normalizeTripDoneRow(
  row: TripDoneItem,
  tripTypeLabel: (value: string) => string,
): ApprovalRow {
  const base = normalizeTripRow({ ...row.application, taskId: row.taskId }, tripTypeLabel)
  return { ...base, key: `business-trip:${row.application.applicationId}:${row.taskId}`, action: row.action, handledAt: row.handledAt, timeKey: row.handledAt }
}

/** 报销行 */
export function normalizeExpenseRow(
  row: ExpenseSummary,
  tripTypeLabel: (value: string) => string,
): ApprovalRow {
  return {
    key: `travel-expense:${row.applicationId}:${row.taskId ?? ''}`,
    business: 'travel-expense',
    businessLabel: APPROVAL_BUSINESS_LABEL['travel-expense'],
    applicationId: row.applicationId,
    taskId: row.taskId ?? null,
    applicantName: row.applicantName,
    departmentName: row.departmentName,
    typeFieldLabel: '报销类型',
    typeLabel: tripTypeLabel(row.expenseType),
    reasonLabel: '报销说明',
    reason: row.purpose ?? '',
    startTime: row.startTime,
    endTime: row.endTime,
    durationHours: row.durationHours,
    status: row.status,
    submittedAt: row.submittedAt,
    timeKey: row.submittedAt,
    currentNode: row.currentNode ?? null,
    extraFields: [],
    allowedActions: [],
  }
}

/** 报销已办行（嵌套结构） */
export function normalizeExpenseDoneRow(
  row: ExpenseDoneItem,
  tripTypeLabel: (value: string) => string,
): ApprovalRow {
  const base = normalizeExpenseRow({ ...row.application, taskId: row.taskId }, tripTypeLabel)
  return { ...base, key: `travel-expense:${row.application.applicationId}:${row.taskId}`, action: row.action, handledAt: row.handledAt, timeKey: row.handledAt }
}

/* -------------------------------------------------------------------------- */
/* 人事三类（加班 / 转正 / 离职）归一                                             */
/* -------------------------------------------------------------------------- */

/**
 * 人事申请行。三类共用一套契约，差异只在字段：
 * - 加班：带类型与起止时间，时长由服务端算（`durationHours`）；
 * - 转正 / 离职：没有时段，只有生效日期 —— 把生效日期放进「类型」那一格，
 *   并且**不填** `startTime` / `endTime` / `durationHours`（右栏按空值隐藏对应字段，
 *   不显示「— 小时」这种不存在的量）。
 * - 转正的工作小结、离职的交接说明都**不在列表摘要里**（契约第 86 行转正的 reason 为 null），
 *   只能等详情，因此这里不臆造内容。
 */
export function normalizeStaffRow(row: StaffSummary, type: ApprovalBusiness): ApprovalRow {
  const isOvertime = type === 'overtime'
  return {
    key: `${type}:${row.applicationId}:${row.taskId ?? ''}`,
    business: type,
    businessLabel: APPROVAL_BUSINESS_LABEL[type],
    applicationId: row.applicationId,
    taskId: row.taskId ?? null,
    applicantName: row.applicantName,
    departmentName: row.departmentName,
    typeFieldLabel: isOvertime ? '加班类型' : '生效日期',
    typeLabel: isOvertime ? overtimeTypeLabel(row.overtimeType) : (row.effectiveDate ?? '—'),
    reasonLabel: type === 'overtime' ? '加班事由' : type === 'regularization' ? '试用期工作小结' : '离职原因',
    reason: row.reason ?? '',
    startTime: isOvertime ? (row.startTime ?? '') : '',
    endTime: isOvertime ? (row.endTime ?? '') : '',
    durationHours: isOvertime ? (row.durationHours ?? 0) : 0,
    status: row.status,
    submittedAt: row.submittedAt,
    timeKey: row.submittedAt,
    currentNode: row.currentNode ?? null,
    extraFields: [],
    allowedActions: [],
  }
}

/** 人事已办行（嵌套结构，与出差/报销一致） */
export function normalizeStaffDoneRow(row: StaffDoneItem, type: ApprovalBusiness): ApprovalRow {
  const base = normalizeStaffRow({ ...row.application, taskId: row.taskId }, type)
  return {
    ...base,
    key: `${type}:${row.application.applicationId}:${row.taskId}`,
    action: row.action,
    handledAt: row.handledAt,
    timeKey: row.handledAt,
  }
}

/**
 * 审批弹窗的「对象」描述。曾经验在页面里按「开始 ~ 结束（时长）」拼，
 * 但转正 / 离职没有时段，硬拼会得到「 ~ （0 小时）」这种读不通的字符串，
 * 所以按业务给一句人话。
 */
export function approvalRowSubject(row: ApprovalRow): string {
  const head = `${row.applicantName} · ${row.businessLabel}`
  /*
   * 普通费用报销没有起止时间与时长（契约里只有预算部门、金额、费用类型），
   * 不能套用下面的「起止 ~ 时长」模板 —— 那会拼出「~ （—）」这种没有意义的标题。
   */
  if (row.business === 'expense') {
    const amount = row.extraFields?.find((field) => field.label === '报销金额')?.value
    return amount ? `${head} · ${row.typeLabel} · ${amount}` : `${head} · ${row.typeLabel}`
  }
  if (row.business === 'overtime') {
    return `${head} · ${row.typeLabel} · ${wireToDisplay(row.startTime)} ~ ${wireToDisplay(row.endTime)}（${formatDuration(row.durationHours)}）`
  }
  if (row.business === 'regularization' || row.business === 'resignation') {
    return `${head} · 生效日期 ${row.typeLabel}`
  }
  return `${head} · ${row.typeLabel} · ${wireToDisplay(row.startTime)} ~ ${wireToDisplay(row.endTime)}（${formatDuration(row.durationHours)}）`
}

/** 人事详情：字段名与请假/出差不同，这里归一成同一形状 */
export function normalizeStaffDetail(detail: StaffDetail): ApprovalDetail {
  const sections: Array<{ label: string; text: string }> = []
  // 只有真正有内容的才成段展示，避免空白段占版面
  if (detail.workSummary?.trim()) sections.push({ label: '试用期工作小结', text: detail.workSummary })
  if (detail.handoverPlan?.trim()) sections.push({ label: '交接说明', text: detail.handoverPlan })
  return {
    // 两个接口的历史项结构一致（目标人与任务类型都是可选字段），不需要断言压平类型
    history: detail.history ?? [],
    currentNode: detail.application?.currentNode ?? null,
    currentTaskId: detail.currentTaskId ?? null,
    allowedActions: detail.allowedActions ?? [],
    sections,
  }
}

/* -------------------------------------------------------------------------- */
/* 普通费用报销（/expense-applications）归一                                     */
/* -------------------------------------------------------------------------- */

/**
 * 金额是**十进制字符串**（契约明确：避免浏览器大金额精度丢失），
 * 因此这里只做千分位排版，**绝不 parseFloat**：整数部分按三位加逗号，小数部分原样保留。
 */
export function formatAmountString(value: string | null | undefined): string {
  const raw = (value ?? '').trim()
  if (!raw) return '—'
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(raw)
  if (!match) return raw
  const [, sign, integer, decimals = ''] = match
  return `${sign}¥ ${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${decimals}`
}

/**
 * 普通费用报销行。它没有时段、没有时长、也没有事由（只有费用类型与金额），
 * 所以 startTime / endTime / durationHours / reason 一律**留空**，
 * 右栏按空值隐藏这些字段，不显示「— 小时」这种不存在的量。
 */
export function normalizeGeneralExpenseRow(row: ExpenseApplicationSummary): ApprovalRow {
  return {
    key: `expense:${row.applicationId}:${row.taskId ?? ''}`,
    business: 'expense',
    businessLabel: APPROVAL_BUSINESS_LABEL.expense,
    applicationId: row.applicationId,
    taskId: row.taskId ?? null,
    applicantName: row.applicantName,
    departmentName: row.departmentName,
    typeFieldLabel: '费用类型',
    typeLabel: row.expenseType || '—',
    reasonLabel: '费用说明',
    reason: '',
    startTime: '',
    endTime: '',
    durationHours: 0,
    status: row.status,
    submittedAt: row.submittedAt,
    timeKey: row.submittedAt,
    currentNode: row.currentNode ?? null,
    extraFields: [
      { label: '预算部门', value: row.budgetDepartmentName || '—' },
      { label: '报销金额', value: formatAmountString(row.requestedAmount) },
    ],
    allowedActions: [],
  }
}

/** 普通费用报销已办行（嵌套结构，与出差/差旅报销一致） */
export function normalizeGeneralExpenseDoneRow(row: ExpenseApplicationDone): ApprovalRow {
  const base = normalizeGeneralExpenseRow({ ...row.application, taskId: row.taskId })
  return {
    ...base,
    key: `expense:${row.application.applicationId}:${row.taskId}`,
    action: row.action,
    handledAt: row.handledAt,
    timeKey: row.handledAt,
  }
}

/** 普通费用报销详情：与其它业务同形，没有列表不具备的长文本 */
export function normalizeGeneralExpenseDetail(detail: ExpenseApplicationDetail): ApprovalDetail {
  return {
    // 两个接口的历史项结构一致（目标人与任务类型都是可选字段），不需要断言压平类型
    history: detail.history ?? [],
    currentNode: detail.application?.currentNode ?? null,
    currentTaskId: detail.currentTaskId ?? null,
    allowedActions: detail.allowedActions ?? [],
  }
}

/* -------------------------------------------------------------------------- */
/* 详情归一                                                                     */
/* -------------------------------------------------------------------------- */
export function normalizeLeaveDetail(detail: LeaveDetail): ApprovalDetail {
  return {
    // 两个接口的历史项结构一致（目标人与任务类型都是可选字段），不需要断言压平类型
    history: detail.history ?? [],
    currentNode: detail.currentNode ?? null,
    // 请假详情的当前任务是个对象；出差/报销是字符串。这里统一成字符串
    currentTaskId: detail.currentTask?.taskId ?? null,
    allowedActions: detail.allowedActions ?? [],
  }
}

export function normalizeTripDetail(detail: TripDetail): ApprovalDetail {
  return {
    // 两个接口的历史项结构一致（目标人与任务类型都是可选字段），不需要断言压平类型
    history: detail.history ?? [],
    currentNode: detail.application?.currentNode ?? null,
    currentTaskId: detail.currentTaskId ?? null,
    allowedActions: detail.allowedActions ?? [],
  }
}

export function normalizeExpenseDetail(detail: ExpenseDetail): ApprovalDetail {
  return {
    // 两个接口的历史项结构一致（目标人与任务类型都是可选字段），不需要断言压平类型
    history: detail.history ?? [],
    currentNode: detail.application?.currentNode ?? null,
    currentTaskId: detail.currentTaskId ?? null,
    allowedActions: detail.allowedActions ?? [],
  }
}

/* -------------------------------------------------------------------------- */
/* 稳定 K 路归并                                                                */
/* -------------------------------------------------------------------------- */

/** 时间倒序比较：a 比 b 新返回负数（用于排序语义），相等返回 0。解析不出来的一律当最旧 */
function compareTimeDesc(a: string, b: string): number {
  const ta = Date.parse(a)
  const tb = Date.parse(b)
  const va = Number.isNaN(ta) ? -Infinity : ta
  const vb = Number.isNaN(tb) ? -Infinity : tb
  if (va === vb) return 0
  return va > vb ? -1 : 1
}

/**
 * 稳定 K 路归并：`lists` 必须**按 `APPROVAL_BUSINESS_ORDER` 的顺序**传入，
 * 每个 list 内部必须已按时间倒序排好（后端保证）。
 *
 * 并列时取下标更小的 list 的队首 —— 因为下标就是声明顺序，
 * 于是"并列按业务类型升序"和"同源内不重排"同时成立。
 */
export function mergeApprovalRows(lists: ApprovalRow[][]): ApprovalRow[] {
  const cursors = lists.map(() => 0)
  const merged: ApprovalRow[] = []
  for (;;) {
    let picked = -1
    for (let i = 0; i < lists.length; i += 1) {
      if (cursors[i] >= lists[i].length) continue
      if (picked === -1) {
        picked = i
        continue
      }
      // 只在主键上比较；相等时保持 picked（更靠前的来源）—— 这就是并列 tiebreak
      if (compareTimeDesc(lists[i][cursors[i]].timeKey, lists[picked][cursors[picked]].timeKey) < 0) {
        picked = i
      }
    }
    if (picked === -1) break
    merged.push(lists[picked][cursors[picked]])
    cursors[picked] += 1
  }
  return merged
}

/**
 * 把三个来源的结果拼成"第 page 页"。
 *
 * 要拿到全局前 `offset + size` 条，只需从每个来源各取 `offset + size` 条就够
 * （不在自己那类前 N 名的记录，不可能进入全局前 N 名）。
 */
export function sliceApprovalPage(
  lists: ApprovalRow[][],
  page: number,
  size: number,
): ApprovalRow[] {
  const need = Math.max(0, (page - 1) * size)
  const merged = mergeApprovalRows(lists)
  return merged.slice(need, need + size)
}
