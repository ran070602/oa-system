import { describe, expect, it } from 'vitest'
import { dailyReportStatusOf, todoSourceOf, todoStatusOf, workTaskStatusOf } from '../src/theme'
import type { DailyReport, WorkTask } from '../src/types/collaboration'
import type { Schedule, ScheduleDeadline, TodoItem } from '../src/types/personal-work'
import {
  dateHeading,
  dayOfMonth,
  groupDeadlinesByDate,
  groupSchedulesByDate,
  isEndAfterStart,
  isPastLocalDateTime,
  isReportDateAllowed,
  isSameMonth,
  isTaskOverdue,
  joinScheduleDateTime,
  monthGridDates,
  monthWindow,
  reportSummary,
  scheduleCoversDate,
  scheduleTimeRange,
  shiftMonth,
  sortSchedules,
  splitScheduleDateTime,
  todoKey,
  todoTarget,
  todoTitle,
  workTaskActions,
} from '../src/utils/collaboration'

function task(overrides: Partial<WorkTask>): WorkTask {
  return {
    id: '1',
    creatorId: '9',
    assigneeId: '3',
    assigneeName: '技术部员工',
    title: '检查测试账号权限',
    description: null,
    dueDate: null,
    status: 'OPEN',
    createdAt: '2026-11-20T10:12:00',
    ...overrides,
  }
}

function schedule(overrides: Partial<Schedule>): Schedule {
  return {
    id: '1',
    title: '写测试报告',
    description: null,
    startAt: '2026-11-20T14:00:00+08:00',
    endAt: '2026-11-20T15:00:00+08:00',
    cancelledAt: null,
    revision: 0,
    ...overrides,
  }
}

describe('任务协同 · 日期与月历窗口', () => {
  it('月历窗口是 [本月 1 日, 下月 1 日)，跨年正确', () => {
    expect(monthWindow(2026, 11)).toEqual({ from: '2026-11-01', to: '2026-12-01' })
    expect(monthWindow(2026, 12)).toEqual({ from: '2026-12-01', to: '2027-01-01' })
    expect(monthWindow(2026, 1)).toEqual({ from: '2026-01-01', to: '2026-02-01' })
  })

  it('月份加减会归一化到合法年月', () => {
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 })
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 })
    expect(shiftMonth(2026, 6, 0)).toEqual({ year: 2026, month: 6 })
  })

  it('网格固定 42 格、周一开头，并包含上下月补位', () => {
    const dates = monthGridDates(2026, 11)
    expect(dates).toHaveLength(42)
    // 2026-11-01 是周日 → 该行往后排，网格从 10-26（周一）开始
    expect(dates[0]).toBe('2026-10-26')
    expect(dates[41]).toBe('2026-12-06')
    expect(dates.filter((date) => isSameMonth(date, 2026, 11))).toHaveLength(30)
  })

  it('二月与闰年网格仍然固定 42 格', () => {
    expect(monthGridDates(2028, 2)).toHaveLength(42)
    expect(monthGridDates(2026, 2)).toHaveLength(42)
    expect(monthGridDates(2026, 2).filter((date) => isSameMonth(date, 2026, 2))).toHaveLength(28)
  })

  it('日号、星期与标题文案', () => {
    expect(dayOfMonth('2026-11-01')).toBe(1)
    expect(dayOfMonth('2026-11-20')).toBe(20)
    expect(dateHeading('2026-11-20')).toBe('11 月 20 日 周五')
    expect(dateHeading('2026-11-22')).toBe('11 月 22 日 周日')
  })
})

describe('任务协同 · 日程时间', () => {
  it('日期 + 时刻拼成带 +08:00 的 ISO 串（后端是 OffsetDateTime）', () => {
    expect(joinScheduleDateTime('2026-11-23', '14:00')).toBe('2026-11-23T14:00:00+08:00')
  })

  it('拆分已有日程时间，供两个控件分别使用', () => {
    expect(splitScheduleDateTime('2026-11-23T14:05:00+08:00')).toEqual({ date: '2026-11-23', time: '14:05' })
  })

  it('结束必须晚于开始', () => {
    expect(isEndAfterStart('2026-11-20T14:00:00+08:00', '2026-11-20T15:00:00+08:00')).toBe(true)
    expect(isEndAfterStart('2026-11-20T15:00:00+08:00', '2026-11-20T15:00:00+08:00')).toBe(false)
  })

  it('时间区间展示：同日只显示时刻，跨天补日期', () => {
    expect(scheduleTimeRange(schedule({}))).toBe('14:00 – 15:00')
    expect(
      scheduleTimeRange(schedule({ startAt: '2026-11-23T14:00:00+08:00', endAt: '2026-11-24T09:00:00+08:00' })),
    ).toBe('11-23 14:00 – 11-24 09:00')
  })

  it('过去时段能被本地拦下（用于日程预校验）', () => {
    expect(isPastLocalDateTime('2000-01-01T00:00:00')).toBe(true)
    expect(isPastLocalDateTime('2999-01-01T00:00:00')).toBe(false)
  })
})

describe('任务协同 · 日历聚合', () => {
  it('跨天日程出现在它覆盖的每一天；结束当天 00:00 不算覆盖', () => {
    const spanning = schedule({ startAt: '2026-11-23T14:00:00+08:00', endAt: '2026-11-25T09:00:00+08:00' })
    expect(scheduleCoversDate(spanning, '2026-11-22')).toBe(false)
    expect(scheduleCoversDate(spanning, '2026-11-23')).toBe(true)
    expect(scheduleCoversDate(spanning, '2026-11-25')).toBe(true)
    expect(scheduleCoversDate(spanning, '2026-11-26')).toBe(false)

    const endsAtMidnight = schedule({ startAt: '2026-11-23T14:00:00+08:00', endAt: '2026-11-24T00:00:00+08:00' })
    expect(scheduleCoversDate(endsAtMidnight, '2026-11-23')).toBe(true)
    expect(scheduleCoversDate(endsAtMidnight, '2026-11-24')).toBe(false)
  })

  it('按日期聚合日程与截止日，并按开始时间排序', () => {
    const dates = monthGridDates(2026, 11)
    const grouped = groupSchedulesByDate(
      [
        schedule({ id: '2', startAt: '2026-11-20T16:30:00+08:00', endAt: '2026-11-20T17:30:00+08:00' }),
        schedule({ id: '1', startAt: '2026-11-20T14:00:00+08:00', endAt: '2026-11-20T15:00:00+08:00' }),
      ],
      dates,
    )
    expect(grouped.get('2026-11-20')?.map((item) => item.id)).toEqual(['1', '2'])
    expect(grouped.has('2026-11-21')).toBe(false)

    const deadlines: ScheduleDeadline[] = [
      { taskId: '11', title: '检查测试账号权限', dueDate: '2026-11-24', status: 'IN_PROGRESS' },
      { taskId: '12', title: '补接口用例', dueDate: '2026-11-24', status: 'OPEN' },
    ]
    expect(groupDeadlinesByDate(deadlines).get('2026-11-24')).toHaveLength(2)
  })

  it('sortSchedules 不改动入参', () => {
    const input = [schedule({ id: '2', startAt: '2026-11-20T16:30:00+08:00' }), schedule({ id: '1' })]
    expect(sortSchedules(input).map((item) => item.id)).toEqual(['1', '2'])
    expect(input.map((item) => item.id)).toEqual(['2', '1'])
  })
})

describe('任务协同 · 任务状态操作（与后端 changeTask 同一套规则）', () => {
  it('负责人：OPEN 可开始与完成，主操作是开始', () => {
    expect(workTaskActions(task({ status: 'OPEN', assigneeId: '3', creatorId: '9' }), '3')).toEqual({
      actions: ['START', 'COMPLETE'],
      primary: 'START',
    })
  })

  it('负责人：IN_PROGRESS 只能标记完成', () => {
    expect(workTaskActions(task({ status: 'IN_PROGRESS', assigneeId: '3', creatorId: '9' }), '3')).toEqual({
      actions: ['COMPLETE'],
      primary: 'COMPLETE',
    })
  })

  it('发起人：只能取消未完成的任务，且取消不是主操作', () => {
    expect(workTaskActions(task({ status: 'OPEN', assigneeId: '4', creatorId: '9' }), '9')).toEqual({
      actions: ['CANCEL'],
      primary: null,
    })
  })

  it('发起人兼任负责人：三个操作都在，主操作仍是推进', () => {
    expect(workTaskActions(task({ status: 'OPEN', assigneeId: '9', creatorId: '9' }), '9')).toEqual({
      actions: ['START', 'COMPLETE', 'CANCEL'],
      primary: 'START',
    })
  })

  it('无关的人、以及终态：没有任何操作', () => {
    expect(workTaskActions(task({ status: 'OPEN', assigneeId: '4', creatorId: '5' }), '3')).toEqual({ actions: [], primary: null })
    expect(workTaskActions(task({ status: 'COMPLETED', assigneeId: '3', creatorId: '3' }), '3')).toEqual({ actions: [], primary: null })
    expect(workTaskActions(task({ status: 'CANCELLED', assigneeId: '3', creatorId: '3' }), '3')).toEqual({ actions: [], primary: null })
  })

  it('已过期：截止日早于今天且未完成', () => {
    const today = '2026-11-20'
    expect(isTaskOverdue(task({ dueDate: '2026-11-19', status: 'OPEN' }), today)).toBe(true)
    expect(isTaskOverdue(task({ dueDate: '2026-11-20', status: 'OPEN' }), today)).toBe(false)
    expect(isTaskOverdue(task({ dueDate: '2026-11-19', status: 'COMPLETED' }), today)).toBe(false)
    expect(isTaskOverdue(task({ dueDate: null, status: 'OPEN' }), today)).toBe(false)
  })
})

describe('任务协同 · 我的待办', () => {
  const workTodo: TodoItem = {
    source: 'WORK_TASK',
    id: '12',
    taskId: '12',
    title: '检查测试账号权限',
    applicantName: null,
    status: 'IN_PROGRESS',
    dueDate: '2026-11-24',
  }
  const leaveTodo: TodoItem = {
    source: 'LEAVE',
    id: '88',
    taskId: '1001',
    title: '请假审批',
    applicantName: '陈明',
    status: 'PENDING',
    dueDate: null,
  }

  it('列表标识用 source + taskId（审批的业务 ID 与 Flowable 任务 ID 不能混用）', () => {
    expect(todoKey(workTodo)).toBe('WORK_TASK:12')
    expect(todoKey(leaveTodo)).toBe('LEAVE:1001')
  })

  it('标题：协作任务用任务标题，审批补上申请人', () => {
    expect(todoTitle(workTodo)).toBe('检查测试账号权限')
    expect(todoTitle(leaveTodo)).toBe('陈明 · 请假审批')
  })

  it('去处理目标：协作任务进协作任务页，审批进审批中心待办页，都带 task 预选', () => {
    expect(todoTarget(workTodo)).toEqual({ path: '/collab/tasks', query: { task: '12' } })
    expect(todoTarget(leaveTodo)).toEqual({ path: '/approvals/todo', query: { task: '1001' } })
    expect(todoTarget({ source: 'UNKNOWN', taskId: '1' })).toBeNull()
  })
})

describe('任务协同 · 日报', () => {
  const draft: DailyReport = {
    id: '1',
    authorId: '3',
    authorName: '技术部员工',
    reportDate: '2026-11-20',
    completed: '完成接口联调\n补齐入口',
    nextPlan: null,
    blockers: null,
    submittedAt: null,
    revision: 2,
  }

  it('摘要取今日完成的第一行，空内容给占位', () => {
    expect(reportSummary(draft)).toBe('完成接口联调')
    expect(reportSummary({ completed: '' })).toBe('（未填写今日完成）')
    expect(reportSummary({ completed: null })).toBe('（未填写今日完成）')
    expect(reportSummary({ completed: 'x'.repeat(60) })).toHaveLength(41)
  })

  it('不能写未来日期的日报', () => {
    expect(isReportDateAllowed('2026-11-19', '2026-11-20')).toBe(true)
    expect(isReportDateAllowed('2026-11-20', '2026-11-20')).toBe(true)
    expect(isReportDateAllowed('2026-11-21', '2026-11-20')).toBe(false)
  })
})

describe('任务协同 · 状态与来源文案（未知值不崩、不空白）', () => {
  it('任务状态', () => {
    expect(workTaskStatusOf('OPEN').label).toBe('待处理')
    expect(workTaskStatusOf('IN_PROGRESS').label).toBe('进行中')
    expect(workTaskStatusOf('COMPLETED').label).toBe('已完成')
    expect(workTaskStatusOf('CANCELLED').label).toBe('已取消')
    expect(workTaskStatusOf('WHATEVER').label).toBe('未知状态')
  })

  it('日报状态由 submittedAt 判定', () => {
    expect(dailyReportStatusOf(null).label).toBe('草稿')
    expect(dailyReportStatusOf('2026-11-20T18:32:00').label).toBe('已提交')
  })

  it('待办来源与状态', () => {
    expect(todoSourceOf('LEAVE').label).toBe('请假')
    expect(todoSourceOf('TRAVEL_EXPENSE').label).toBe('差旅报销')
    expect(todoSourceOf('NOPE').label).toBe('其他来源')
    expect(todoStatusOf('LEAVE', 'PENDING').label).toBe('待审批')
    expect(todoStatusOf('WORK_TASK', 'IN_PROGRESS').label).toBe('进行中')
  })
})
