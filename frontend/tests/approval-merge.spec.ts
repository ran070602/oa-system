import { describe, expect, it } from 'vitest'
import {
  APPROVAL_BUSINESS_ORDER,
  approvalRowSubject,
  formatAmountString,
  isStaffBusiness,
  mergeApprovalRows,
  normalizeExpenseDoneRow,
  normalizeExpenseRow,
  normalizeGeneralExpenseDetail,
  normalizeGeneralExpenseDoneRow,
  normalizeGeneralExpenseRow,
  normalizeLeaveDetail,
  normalizeLeaveRow,
  normalizeStaffDetail,
  normalizeStaffDoneRow,
  normalizeStaffRow,
  normalizeTripDoneRow,
  normalizeTripRow,
  sliceApprovalPage,
} from '../src/utils/approval-merge'
import type { ApprovalRow } from '../src/utils/approval-merge'
import type { ExpenseSummary, TripDoneItem, TripSummary } from '../src/types/travel'
import type { LeaveSummary } from '../src/types/leave'
import type { StaffSummary } from '../src/types/staff-application'
import type { ExpenseApplicationSummary } from '../src/types/expense'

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

/** 人事三类共用一套契约形状，测试里只按业务覆盖差异字段 */
const staffSource = (over: Partial<StaffSummary> = {}): StaffSummary => ({
  applicationId: '4',
  businessType: 'overtime',
  applicantId: '3',
  applicantName: '张三',
  departmentName: '技术部',
  overtimeType: 'WORKDAY',
  startTime: '2026-11-24T18:00:00+08:00',
  endTime: '2026-11-24T21:00:00+08:00',
  durationHours: 3,
  effectiveDate: null,
  reason: '发布保障',
  status: 'PENDING',
  submittedAt: '2026-11-23T09:00:00+08:00',
  currentNode: { nodeKey: 'first', nodeName: '技术部负责人', assigneeName: '技术部负责人' },
  taskId: 'T-10',
  ...over,
})

/** 普通费用报销（`/expense-applications`）的摘要：与差旅报销是两套端点，字段也不同 */
const expenseApplicationSource = (over: Partial<ExpenseApplicationSummary> = {}): ExpenseApplicationSummary => ({
  applicationId: '61',
  businessType: 'expense',
  applicantId: '3',
  applicantName: '技术部员工',
  departmentName: '技术部',
  budgetDepartmentId: '3',
  budgetDepartmentName: '技术部',
  expenseType: '办公用品',
  // 16 位整数 + 两位小数：用来证明展示层没有走 parseFloat
  requestedAmount: '9999999999999999.99',
  status: 'PENDING',
  submittedAt: '2026-11-24T09:12:00+08:00',
  currentNode: { nodeKey: 'firstApproval', nodeName: '技术部负责人', assigneeName: '技术部负责人' },
  taskId: 'T-76',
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

  it('业务声明顺序固定为 请假 → 出差 → 差旅报销 → 加班 → 转正 → 离职 → 费用报销（并列时的先后依据）', () => {
    // 新增来源一律**追加在末尾**：原有来源的并列先后关系不变，翻页稳定性不受影响
    expect(APPROVAL_BUSINESS_ORDER).toEqual([
      'leave',
      'business-trip',
      'travel-expense',
      'overtime',
      'regularization',
      'resignation',
      'expense',
    ])
  })

  it('普通费用报销的标题不拼「起止 ~ 时长」（它没有时段），只给费用类型与金额', () => {
    const subject = approvalRowSubject(normalizeGeneralExpenseRow(expenseApplicationSource()))
    expect(subject).toBe('技术部员工 · 费用报销 · 办公用品 · ¥ 9,999,999,999,999,999.99')
    // 回归防线：没有时段与时长时不能出现空区间与占位时长
    expect(subject).not.toContain('~')
    expect(subject).not.toContain('（—）')
  })

  it('普通费用报销行：没有时段/时长/事由（留空让右栏隐藏），预算部门与金额进额外字段，金额保留字符串精度', () => {
    const row = normalizeGeneralExpenseRow(expenseApplicationSource())
    expect(row.businessLabel).toBe('费用报销')
    expect(row.typeFieldLabel).toBe('费用类型')
    expect(row.typeLabel).toBe('办公用品')
    expect(row.startTime).toBe('')
    expect(row.endTime).toBe('')
    expect(row.durationHours).toBe(0)
    expect(row.reason).toBe('')
    expect(row.extraFields).toEqual([
      { label: '预算部门', value: '技术部' },
      // 16 位整数 + 两位小数：**不能**经过 parseFloat（会丢精度），原样加千分位
      { label: '报销金额', value: '¥ 9,999,999,999,999,999.99' },
    ])
  })

  it('金额格式化：只在整数部分加千分位，小数与号位原样保留；空值给占位符', () => {
    expect(formatAmountString('128.5')).toBe('¥ 128.5')
    expect(formatAmountString('1000000.00')).toBe('¥ 1,000,000.00')
    expect(formatAmountString('0.01')).toBe('¥ 0.01')
    expect(formatAmountString('')).toBe('—')
    expect(formatAmountString(null)).toBe('—')
    // 非法格式不猜不截断，原样回显
    expect(formatAmountString('1e3')).toBe('1e3')
  })

  it('普通费用报销已办行：时间键取办理时间；详情取 application.currentNode', () => {
    const done = normalizeGeneralExpenseDoneRow({
      application: expenseApplicationSource({ status: 'APPROVED' }),
      taskId: 'T-77',
      action: 'APPROVE',
      handledAt: '2026-11-24T10:30:00+08:00',
      comment: '同意',
    })
    expect(done.key).toBe('expense:61:T-77')
    expect(done.timeKey).toBe('2026-11-24T10:30:00+08:00')
    expect(done.action).toBe('APPROVE')

    const detail = normalizeGeneralExpenseDetail({
      application: expenseApplicationSource(),
      history: [
        {
          action: 'TRANSFER',
          actorName: '技术部负责人',
          nodeName: '直属负责人审批',
          occurredAt: '2026-11-24T10:00:00+08:00',
          comment: '改由他人处理',
          targetEmployeeId: '9',
          targetEmployeeName: '人事部负责人',
          taskKind: 'BUSINESS',
        },
      ],
      currentTaskId: 'T-78',
      allowedActions: ['TRANSFER', 'ADD_SIGN_BEFORE'],
    })
    expect(detail.currentTaskId).toBe('T-78')
    expect(detail.allowedActions).toEqual(['TRANSFER', 'ADD_SIGN_BEFORE'])
    expect(detail.currentNode?.nodeName).toBe('技术部负责人')
    // 扩展动作的目标人要能传到时间线上（否则看不出转办给了谁）
    expect(detail.history[0].targetEmployeeName).toBe('人事部负责人')
    expect(detail.history[0].taskKind).toBe('BUSINESS')
  })

  it('业务声明顺序固定为 请假 → 出差 → 差旅报销 → 加班 → 转正 → 离职（并列时的先后依据）', () => {
    // 兼容旧断言名：人事三类仍追加在原有三类之后
    expect(APPROVAL_BUSINESS_ORDER.slice(0, 6)).toEqual([
      'leave',
      'business-trip',
      'travel-expense',
      'overtime',
      'regularization',
      'resignation',
    ])
  })

  it('人事三类的 business 名就是后端 {type}，只有加班带时段与时长', () => {
    const overtime = normalizeStaffRow(staffSource({ overtimeType: 'WORKDAY', startTime: '2026-11-24T18:00:00+08:00', endTime: '2026-11-24T21:00:00+08:00', durationHours: 3, reason: '发布保障' }), 'overtime')
    expect(overtime.businessLabel).toBe('加班')
    expect(overtime.typeFieldLabel).toBe('加班类型')
    expect(overtime.typeLabel).toBe('工作日')
    expect(overtime.reasonLabel).toBe('加班事由')
    expect(overtime.durationHours).toBe(3)

    const regularization = normalizeStaffRow(
      staffSource({ overtimeType: null, startTime: null, endTime: null, durationHours: null, effectiveDate: '2026-12-01', reason: null }),
      'regularization',
    )
    expect(regularization.businessLabel).toBe('转正')
    expect(regularization.typeFieldLabel).toBe('生效日期')
    expect(regularization.typeLabel).toBe('2026-12-01')
    // 没有时段就不填时间与时长：右栏按空值隐藏，不显示「— 小时」这种不存在的量
    expect(regularization.startTime).toBe('')
    expect(regularization.endTime).toBe('')
    expect(regularization.durationHours).toBe(0)
    expect(regularization.reason).toBe('')

    const resignation = normalizeStaffRow(
      staffSource({ overtimeType: null, startTime: null, endTime: null, durationHours: null, effectiveDate: '2026-12-01', reason: '个人原因' }),
      'resignation',
    )
    expect(resignation.reasonLabel).toBe('离职原因')
    expect(resignation.reason).toBe('个人原因')
  })

  it('人事已办行：时间键取办理时间，并带上我的办理结果', () => {
    const done = normalizeStaffDoneRow(
      {
        application: staffSource({ status: 'APPROVED' }),
        taskId: 'T-20',
        action: 'APPROVE',
        handledAt: '2026-11-18T09:00:00+08:00',
        comment: '同意',
      },
      'overtime',
    )
    expect(done.timeKey).toBe('2026-11-18T09:00:00+08:00')
    expect(done.action).toBe('APPROVE')
    expect(done.handledAt).toBe('2026-11-18T09:00:00+08:00')
    expect(done.taskId).toBe('T-20')
  })

  it('人事详情：当前节点取 application.currentNode，长文本按业务成段（工作小结 / 交接说明）', () => {
    const regularization = normalizeStaffDetail({
      application: staffSource({ effectiveDate: '2026-12-01', reason: null }),
      workSummary: '试用期完成了 A 与 B',
      handoverPlan: null,
      history: [{ action: 'SUBMIT', actorName: '张三', nodeName: null, occurredAt: '2026-11-18T09:00:00+08:00', comment: null }],
      currentTaskId: 'T-30',
      allowedActions: ['APPROVE', 'REJECT'],
    })
    expect(regularization.currentTaskId).toBe('T-30')
    expect(regularization.currentNode?.nodeName).toBe('技术部负责人')
    expect(regularization.sections).toEqual([{ label: '试用期工作小结', text: '试用期完成了 A 与 B' }])

    const resignation = normalizeStaffDetail({
      application: staffSource({ reason: '个人原因', currentNode: null }),
      workSummary: null,
      handoverPlan: '待交接：客户资料',
      history: [],
      currentTaskId: null,
      allowedActions: ['WITHDRAW'],
    })
    expect(resignation.sections).toEqual([{ label: '交接说明', text: '待交接：客户资料' }])
    expect(resignation.currentNode).toBeNull()
  })

  it('空白的长文本不成段（不占版面），审批弹窗的对象描述按业务给一句人话', () => {
    const blank = normalizeStaffDetail({
      application: staffSource(),
      workSummary: '   ',
      handoverPlan: null,
      history: [],
      currentTaskId: null,
      allowedActions: [],
    })
    expect(blank.sections).toEqual([])

    const overtime = normalizeStaffRow(
      staffSource({ overtimeType: 'REST_DAY', startTime: '2026-11-24T18:00:00+08:00', endTime: '2026-11-24T21:00:00+08:00', durationHours: 3 }),
      'overtime',
    )
    expect(approvalRowSubject(overtime)).toContain('2026-11-24 18:00 ~ 2026-11-24 21:00')

    // 转正/离职没有时段，不能拼出「 ~ （0 小时）」
    const regularization = normalizeStaffRow(staffSource({ effectiveDate: '2026-12-01', startTime: null, endTime: null }), 'regularization')
    const subject = approvalRowSubject(regularization)
    expect(subject).toContain('生效日期 2026-12-01')
    expect(subject).not.toContain('小时')
    expect(subject).not.toContain('~')
  })

  it('人事三类被识别为人事业务，其余业务不受影响', () => {
    expect(isStaffBusiness('overtime')).toBe(true)
    expect(isStaffBusiness('regularization')).toBe(true)
    expect(isStaffBusiness('resignation')).toBe(true)
    expect(isStaffBusiness('leave')).toBe(false)
    expect(isStaffBusiness('business-trip')).toBe(false)
    expect(isStaffBusiness('travel-expense')).toBe(false)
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
