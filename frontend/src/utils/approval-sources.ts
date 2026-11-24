/**
 * 审批来源取数与归并（**七个业务来源统一入口**）。
 *
 * 为什么单独成文件：审批中心（`/approvals/*`）与工作台「待办事项」卡片都要按业务取数、
 * 归一、再按声明顺序归并。同一套七分支取数写两遍必然走样（新增业务时漏改一处），
 * 所以抽到这里，两处共用。
 *
 * 契约：各业务的列表 / 待办 / 已办端点与字段见 `docs/api/*`；
 * 七个 `businessType` 的取值与 `ApprovalBusiness` 一致。
 */
import {
  getMyDoneTasks,
  getMyLeaveApplications,
  getMyTodoTasks,
} from '../api/leave'
import {
  getBusinessTripDone,
  getBusinessTripTodo,
  getMyBusinessTrips,
  getMyTravelExpenses,
  getTravelExpenseDone,
  getTravelExpenseTodo,
} from '../api/travel'
import {
  getMyStaffApplications,
  getStaffDoneTasks,
  getStaffTodoTasks,
} from '../api/staff-application'
import {
  getExpenseDone,
  getExpenseTodo,
  getMyExpenseApplications,
} from '../api/expense'
import type { ExpenseDonePage, ExpensePage, TripDonePage, TripPage } from '../types/travel'
import type { LeaveDoneItem, LeaveSummary, LeaveTodoItem } from '../types/leave'
import type { StaffApplicationType, StaffDoneItem, StaffSummary } from '../types/staff-application'
import type { ExpenseApplicationDone, ExpenseApplicationSummary } from '../types/expense'
import {
  APPROVAL_BUSINESS_ORDER,
  isStaffBusiness,
  mergeApprovalRows,
  normalizeExpenseDoneRow,
  normalizeExpenseRow,
  normalizeGeneralExpenseDoneRow,
  normalizeGeneralExpenseRow,
  normalizeLeaveRow,
  normalizeStaffDoneRow,
  normalizeStaffRow,
  normalizeTripDoneRow,
  normalizeTripRow,
} from './approval-merge'
import type { ApprovalBusiness, ApprovalRow } from './approval-merge'
import { ApiError } from '../api/http'
import { leaveTypeLabel } from './leave'
import { tripTypeLabel } from './travel'

/** 页签：待我审批 / 我的申请 / 我已审批 */
export type ApprovalSourceTab = 'todo' | 'mine' | 'done'

/** 单个来源的一页数据 */
export interface ApprovalSourcePage<T> {
  records: T[]
  total: number
}

/** 后端单次分页上限 */
export const MAX_SOURCE_PAGE_SIZE = 100

/**
 * 取一个来源的前 `need` 条。
 *
 * 归并要拿到全局前 `need` 条，只需要每个来源各取自己前 `need` 条
 * （不在自己那类前 N 名的记录不可能进入全局前 N 名），所以 `need ≤ 100` 时**一次请求就够**。
 * 只有超过后端单次上限（size ≤ 100）时才按 100 一页累加。
 */
async function fetchSourceRows<T>(
  fetchPage: (page: number, size: number) => Promise<ApprovalSourcePage<T>>,
  need: number,
): Promise<ApprovalSourcePage<T>> {
  if (need <= MAX_SOURCE_PAGE_SIZE) {
    const result = await fetchPage(1, need)
    return { records: (result.records ?? []).slice(0, need), total: result.total ?? 0 }
  }

  const records: T[] = []
  let total = 0
  let page = 1
  for (;;) {
    const size = Math.min(need - records.length, MAX_SOURCE_PAGE_SIZE)
    if (size <= 0) break
    const result = await fetchPage(page, size)
    total = result.total ?? 0
    const pageRecords = result.records ?? []
    records.push(...pageRecords)
    if (!pageRecords.length || records.length >= need || records.length >= total) break
    page += 1
  }
  return { records: records.slice(0, need), total }
}

/** 按「业务 × 页签」取数并归一。抛错由调用方按来源分别兜住 */
export async function fetchApprovalSource(
  business: ApprovalBusiness,
  tab: ApprovalSourceTab,
  need: number,
): Promise<ApprovalSourcePage<ApprovalRow>> {
  if (business === 'leave') {
    if (tab === 'todo') {
      const r = await fetchSourceRows<LeaveTodoItem>((page, size) => getMyTodoTasks({ page, size }), need)
      return { records: r.records.map((row) => normalizeLeaveRow(row, leaveTypeLabel)), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<LeaveDoneItem>((page, size) => getMyDoneTasks({ page, size }), need)
      return { records: r.records.map((row) => normalizeLeaveRow(row, leaveTypeLabel)), total: r.total }
    }
    const r = await fetchSourceRows<LeaveSummary>((page, size) => getMyLeaveApplications({ page, size }), need)
    return { records: r.records.map((row) => normalizeLeaveRow(row, leaveTypeLabel)), total: r.total }
  }

  /*
   * 人事三类（加班 / 转正 / 离职）共用后端 `/staff-applications/{type}`：
   * 这里按业务名直接当 `{type}` 用（两者的取值集合一致），不必再维护一张映射表。
   */
  if (isStaffBusiness(business)) {
    const type = business as StaffApplicationType
    if (tab === 'todo') {
      const r = await fetchSourceRows<StaffSummary>((page, size) => getStaffTodoTasks(type, { page, size }), need)
      return { records: r.records.map((row) => normalizeStaffRow(row, business)), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<StaffDoneItem>((page, size) => getStaffDoneTasks(type, { page, size }), need)
      return { records: r.records.map((row) => normalizeStaffDoneRow(row, business)), total: r.total }
    }
    const r = await fetchSourceRows<StaffSummary>((page, size) => getMyStaffApplications(type, { page, size }), need)
    return { records: r.records.map((row) => normalizeStaffRow(row, business)), total: r.total }
  }

  /* 普通费用报销（`/expense-applications`）：与差旅报销是两套端点与数据表 */
  if (business === 'expense') {
    if (tab === 'todo') {
      const r = await fetchSourceRows<ExpenseApplicationSummary>((page, size) => getExpenseTodo({ page, size }), need)
      return { records: r.records.map(normalizeGeneralExpenseRow), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<ExpenseApplicationDone>((page, size) => getExpenseDone({ page, size }), need)
      return { records: r.records.map(normalizeGeneralExpenseDoneRow), total: r.total }
    }
    const r = await fetchSourceRows<ExpenseApplicationSummary>(
      (page, size) => getMyExpenseApplications({ page, size }),
      need,
    )
    return { records: r.records.map(normalizeGeneralExpenseRow), total: r.total }
  }

  if (business === 'business-trip') {
    if (tab === 'todo') {
      const r = await fetchSourceRows<TripPage['records'][number]>((page, size) => getBusinessTripTodo({ page, size }), need)
      return { records: r.records.map((row) => normalizeTripRow(row, tripTypeLabel)), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<TripDonePage['records'][number]>((page, size) => getBusinessTripDone({ page, size }), need)
      return { records: r.records.map((row) => normalizeTripDoneRow(row, tripTypeLabel)), total: r.total }
    }
    const r = await fetchSourceRows<TripPage['records'][number]>((page, size) => getMyBusinessTrips({ page, size }), need)
    return { records: r.records.map((row) => normalizeTripRow(row, tripTypeLabel)), total: r.total }
  }

  if (tab === 'todo') {
    const r = await fetchSourceRows<ExpensePage['records'][number]>((page, size) => getTravelExpenseTodo({ page, size }), need)
    return { records: r.records.map((row) => normalizeExpenseRow(row, tripTypeLabel)), total: r.total }
  }
  if (tab === 'done') {
    const r = await fetchSourceRows<ExpenseDonePage['records'][number]>((page, size) => getTravelExpenseDone({ page, size }), need)
    return { records: r.records.map((row) => normalizeExpenseDoneRow(row, tripTypeLabel)), total: r.total }
  }
  const r = await fetchSourceRows<ExpensePage['records'][number]>((page, size) => getMyTravelExpenses({ page, size }), need)
  return { records: r.records.map((row) => normalizeExpenseRow(row, tripTypeLabel)), total: r.total }
}

/** 「待我审批」的全局前 N 条（七个来源归并，按提交/办理时间倒序）+ 总条数 + 失败的来源数 */
export interface PendingApprovalTodos {
  rows: ApprovalRow[]
  /** 七个来源的待办总条数（不只是返回的这 N 条） */
  total: number
  /** 取数失败的来源数量：>0 时调用方必须如实说明「部分业务未取到」 */
  failed: number
}

/**
 * 工作台「待办事项」卡片用：一次拿到跨业务的待办前 N 条。
 *
 * 与审批中心同一套取数与归并口径；单个来源失败**不影响**其余来源。
 *
 * **403 不算失败**：普通员工没有审批权限，七个来源都会返回 403 —— 那是「你没有待办」，
 * 不是「接口坏了」。把 403 计成失败会让普通员工的工作台挂着一条「有 7 个来源未取到」的
 * 警告，属于误导。其余失败（网络 / 5xx / 500 等）才计入 `failed`，由页面如实提示。
 */
export async function fetchPendingApprovalTodos(limit: number): Promise<PendingApprovalTodos> {
  const settled = await Promise.allSettled(
    APPROVAL_BUSINESS_ORDER.map((business) => fetchApprovalSource(business, 'todo', limit)),
  )

  const lists: ApprovalRow[][] = []
  let total = 0
  let failed = 0
  settled.forEach((result) => {
    if (result.status === 'fulfilled') {
      lists.push(result.value.records)
      total += result.value.total
    } else if (!isPermissionDenied(result.reason)) {
      failed += 1
    }
  })

  // lists 的顺序 = APPROVAL_BUSINESS_ORDER 的顺序（allSettled 保序，失败的来源被跳过），
  // 正好满足 mergeApprovalRows 对「按声明顺序传入」的要求
  return { rows: mergeApprovalRows(lists).slice(0, limit), total, failed }
}

/** 403：当前账号没有该业务的审批权限（普通员工的正常情况），不是故障 */
function isPermissionDenied(reason: unknown): boolean {
  return reason instanceof ApiError && reason.status === 403
}
