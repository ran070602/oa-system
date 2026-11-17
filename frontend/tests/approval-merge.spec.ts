import { describe, expect, it } from 'vitest'
import {
  APPROVAL_BUSINESS_ORDER,
  mergeApprovalRows,
  normalizeExpenseDoneRow,
  normalizeExpenseRow,
  normalizeLeaveDetail,
  normalizeLeaveRow,
  normalizeTripDoneRow,
  normalizeTripRow,
  sliceApprovalPage,
} from '../src/utils/approval-merge'
import type { ApprovalRow } from '../src/utils/approval-merge'
import type { ExpenseSummary, TripDoneItem, TripSummary } from '../src/types/travel'
import type { LeaveSummary } from '../src/types/leave'

/** 与视图层同名的标签函数在测试里用最简实现，避免测试依赖主题/文案表 */
const tripTypeLabel = (value: string) => `类型:${value}`
const leaveTypeLabel = (value: string) => `假别:${value}`

const leaveSource = (over: Partial<LeaveSummary> = {}): LeaveSummary => ({
  applicationId: '1',
  businessType: 'leave',
  leaveType: 'PERSONAL',
  applicantId: '3',
  applicantName: '张三',
  departmentName: '技术部',
  startTime: '2026-11-18T09:00+08:00',
  endTime: '2026-11-19T18:00+08:00',
  durationHours: 8,
  reason: '家中有事',
  status: 'PENDING',
  submittedAt: '2026-11-17T10:41:00+08:00',
  currentNode: { nodeKey: 'first', nodeName: '一级审批', assigneeName: '技术部负责人' },
  allowedActions: ['APPROVE', 'REJECT'],
  taskId: 'T-1',
  taskCreatedAt: '2026-11-17T10:41:00+08:00',
  ...over,
})

const tripSource = (over: Partial<TripSummary> = {}): TripSummary => ({
  applicationId: '2',
  businessType: 'business-trip',
  tripType: 'CUSTOMER_VISIT',
  applicantId: '3',
  applicantName: '张三',
  departmentName: '技术部',
  departureCity: '上海',
  destinationCity: '杭州',
  startTime: '2026-11-20T09:00+08:00',
  endTime: '2026-11-22T18:00+08:00',
  durationHours: 81,
  purpose: '客户现场评审',
  status: 'PENDING',
  submittedAt: '2026-11-17T11:02:00+08:00',
  currentNode: { nodeKey: 'first', nodeName: '一级审批', assigneeName: '技术部负责人' },
  taskId: 'T-2',
  ...over,
})

const expenseSource = (over: Partial<ExpenseSummary> = {}): ExpenseSummary => ({
  applicationId: '3',
  businessType: 'travel-expense',
  expenseType: 'PROJECT_IMPLEMENTATION',
  applicantId: '3',
  applicantName: '张三',
  departmentName: '技术部',
  startTime: '2026-11-10T09:00+08:00',
  endTime: '2026-11-12T18:00+08:00',
  durationHours: 57,
  purpose: '上海行程交通住宿',
  status: 'APPROVED',
  submittedAt: '2026-11-17T09:15:00+08:00',
  currentNode: null,
  taskId: null,
  ...over,
})

/** 归并测试用的最小行工厂：只关心 key / timeKey */
const synthetic = (key: string, timeKey: string): ApprovalRow => ({
  key,
  business: 'leave',
  businessLabel: '请假',
  applicationId: key,
  taskId: null,
  applicantName: '张三',
  departmentName: '技术部',
  typeFieldLabel: '假别',
  typeLabel: '事假',
  reasonLabel: '请假事由',
  reason: '事由',
  startTime: '2026-11-18T09:00+08:00',
  endTime: '2026-11-19T18:00+08:00',
  durationHours: 8,
  status: 'PENDING',
  submittedAt: timeKey,
  timeKey,
  currentNode: null,
  extraFields: [],
  allowedActions: [],
})

describe('归一化：三类业务 → 同一种行', () => {
  it('请假行：假别/请假事由，无额外字段，时间键取提交时间', () => {
    const row = normalizeLeaveRow(leaveSource(), leaveTypeLabel)
    expect(row.business).toBe('leave')
    expect(row.businessLabel).toBe('请假')
    expect(row.typeFieldLabel).toBe('假别')
    expect(row.typeLabel).toBe('假别:PERSONAL')
    expect(row.reasonLabel).toBe('请假事由')
    expect(row.reason).toBe('家中有事')
    expect(row.extraFields).toEqual([])
    expect(row.timeKey).toBe('2026-11-17T10:41:00+08:00')
    // 请假列表自带 allowedActions，详情到达前可兜底
    expect(row.allowedActions).toEqual(['APPROVE', 'REJECT'])
  })

  it('出差行：出差类型/出差事由，城市进额外字段，列表不带 allowedActions', () => {
    const row = normalizeTripRow(tripSource(), tripTypeLabel)
    expect(row.businessLabel).toBe('出差')
    expect(row.typeFieldLabel).toBe('出差类型')
    expect(row.reasonLabel).toBe('出差事由')
    expect(row.reason).toBe('客户现场评审')
    expect(row.extraFields).toEqual([
      { label: '出发城市', value: '上海' },
      { label: '目的城市', value: '杭州' },
    ])
    expect(row.allowedActions).toEqual([])
  })

  it('报销行：报销类型/报销说明，事由取自 purpose', () => {
    const row = normalizeExpenseRow(expenseSource(), tripTypeLabel)
    expect(row.business).toBe('travel-expense')
    expect(row.businessLabel).toBe('差旅报销')
    expect(row.typeFieldLabel).toBe('报销类型')
    expect(row.reasonLabel).toBe('报销说明')
    expect(row.reason).toBe('上海行程交通住宿')
  })

  it('已办行：时间键取办理时间，并带上我的办理结果（嵌套结构也要正确展开）', () => {
    const tripDone: TripDoneItem = {
      application: tripSource({ status: 'APPROVED' }),
      taskId: 'T-9',
      action: 'APPROVE',
      handledAt: '2026-11-17T12:30:00+08:00',
      comment: '同意',
    }
    const row = normalizeTripDoneRow(tripDone, tripTypeLabel)
    expect(row.timeKey).toBe('2026-11-17T12:30:00+08:00')
    expect(row.action).toBe('APPROVE')
    expect(row.handledAt).toBe('2026-11-17T12:30:00+08:00')
    expect(row.taskId).toBe('T-9')

    const expenseDone = normalizeExpenseDoneRow(
      { application: expenseSource(), taskId: 'T-8', action: 'REJECT', handledAt: '2026-11-17T13:00:00+08:00', comment: '材料不齐' },
      tripTypeLabel,
    )
    expect(expenseDone.timeKey).toBe('2026-11-17T13:00:00+08:00')
    expect(expenseDone.action).toBe('REJECT')
  })

  it('请假详情的 currentTask 是对象，归一到 currentTaskId 字符串', () => {
    const detail = normalizeLeaveDetail({
      application: leaveSource(),
      currentNode: { nodeKey: 'second', nodeName: '二级审批', assigneeName: '人力资源部' },
      history: [{ action: 'SUBMIT', actorName: '张三', nodeName: null, occurredAt: '2026-11-17T10:41:00+08:00', comment: null }],
      currentTask: { taskId: 'T-1', nodeKey: 'second', nodeName: '二级审批' },
      allowedActions: ['APPROVE'],
    })
    expect(detail.currentTaskId).toBe('T-1')
    expect(detail.allowedActions).toEqual(['APPROVE'])
    expect(detail.currentNode?.nodeName).toBe('二级审批')
  })

  it('业务声明顺序固定为 请假 → 出差 → 差旅报销（并列时的先后依据）', () => {
    expect(APPROVAL_BUSINESS_ORDER).toEqual(['leave', 'business-trip', 'travel-expense'])
  })
})

describe('稳定 K 路归并', () => {
  it('按时间倒序合并三个来源', () => {
    const leave = [synthetic('L1', '2026-11-17T10:41:00+08:00'), synthetic('L2', '2026-11-16T09:00:00+08:00')]
    const trip = [synthetic('T1', '2026-11-17T11:02:00+08:00'), synthetic('T2', '2026-11-16T15:20:00+08:00')]
    const expense = [synthetic('E1', '2026-11-17T09:15:00+08:00')]

    const merged = mergeApprovalRows([leave, trip, expense])
    expect(merged.map((r) => r.key)).toEqual(['T1', 'L1', 'E1', 'T2', 'L2'])
  })

  it('时间完全相同时按业务声明顺序取，且各来源内部顺序不被打乱', () => {
    const same = '2026-11-17T10:00:00+08:00'
    const leave = [synthetic('L1', same), synthetic('L2', same)]
    const trip = [synthetic('T1', same), synthetic('T2', same)]
    const expense = [synthetic('E1', same)]

    const merged = mergeApprovalRows([leave, trip, expense])
    // 并列时先请假、再出差、最后报销；同源内保持原顺序
    expect(merged.map((r) => r.key)).toEqual(['L1', 'L2', 'T1', 'T2', 'E1'])
  })

  it('解析不出来的时间当最旧处理，不会把无效值排到最前', () => {
    const merged = mergeApprovalRows([
      [synthetic('BAD', '不是时间')],
      [synthetic('OK', '2026-11-17T10:00:00+08:00')],
      [],
    ])
    expect(merged.map((r) => r.key)).toEqual(['OK', 'BAD'])
  })

  it('空来源不影响结果', () => {
    const merged = mergeApprovalRows([[], [synthetic('T1', '2026-11-17T10:00:00+08:00')], []])
    expect(merged.map((r) => r.key)).toEqual(['T1'])
    expect(mergeApprovalRows([[], [], []])).toEqual([])
  })

  it('没有可比较项时保持传入顺序（稳定）', () => {
    const merged = mergeApprovalRows([
      [synthetic('L1', '2026-11-17T10:00:00+08:00')],
      [synthetic('T1', '2026-11-17T10:00:00+08:00')],
      [synthetic('E1', '2026-11-17T10:00:00+08:00')],
    ])
    expect(merged.map((r) => r.key)).toEqual(['L1', 'T1', 'E1'])
  })
})

describe('分页切片：翻页不重不漏', () => {
  /**
   * 造三个来源，每个都按时间倒序；每类各 6 条。
   * 用「每类取前 need 条」的方式模拟真实取数。
   */
  const buildSources = () => {
    const make = (prefix: string, base: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const hour = String(base - i).padStart(2, '0')
        return synthetic(`${prefix}${i}`, `2026-11-17T${hour}:00:00+08:00`)
      })
    return [make('L', 18), make('T', 17), make('E', 16)]
  }

  const pageOf = (sources: ApprovalRow[][], page: number, size: number) => {
    const need = page * size
    const truncated = sources.map((list) => list.slice(0, need))
    return sliceApprovalPage(truncated, page, size)
  }

  it('第 1 页就是全局前 N 条', () => {
    const sources = buildSources()
    const need = 4
    const all = mergeApprovalRows(sources.map((l) => l.slice(0, need)))
    expect(pageOf(sources, 1, 4).map((r) => r.key)).toEqual(all.slice(0, 4).map((r) => r.key))
  })

  it('第 1 页与第 2 页合起来 = 全局前 2N 条，且无重复', () => {
    const sources = buildSources()
    const size = 4
    const p1 = pageOf(sources, 1, size)
    const p2 = pageOf(sources, 2, size)
    const keys = [...p1, ...p2].map((r) => r.key)

    expect(new Set(keys).size).toBe(keys.length)
    const global = mergeApprovalRows(sources.map((l) => l.slice(0, 2 * size)))
    expect(keys).toEqual(global.slice(0, 2 * size).map((r) => r.key))
  })

  it('全部页拼起来等于全局序列，不重不漏', () => {
    const sources = buildSources()
    const size = 4
    const total = sources.reduce((sum, list) => sum + list.length, 0)
    const pages = Math.ceil(total / size)
    const keys: string[] = []
    for (let page = 1; page <= pages; page += 1) keys.push(...pageOf(sources, page, size).map((r) => r.key))

    const global = mergeApprovalRows(sources)
    expect(keys).toEqual(global.map((r) => r.key))
    expect(new Set(keys).size).toBe(total)
  })

  it('越界页返回空数组，不抛错', () => {
    const sources = buildSources()
    expect(pageOf(sources, 99, 4)).toEqual([])
  })
})
