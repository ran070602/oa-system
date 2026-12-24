/**
 * 我的待办与我的日程的数据结构。
 *
 * 契约：`docs/api/work-collaboration-v1.md`「我的待办与日程」一节，字段以后端
 * `TodoMapper.Todo` / `ScheduleMapper.Schedule` / `ScheduleMapper.Deadline` 的真实返回为准。
 *
 * 两个要点：
 * - 待办的 `source` 决定「去处理」跳到哪个业务页面；`id` 是**业务申请 ID**，
 *   `taskId` 是 Flowable 任务 ID（协作任务两者相同）。列表标识必须用 `source + taskId`，
 *   不能把审批的 `taskId` 当成申请 ID 去查详情。
 * - 日程时间统一是带 `+08:00` 偏移的 ISO 串；写回时也必须带偏移。
 */

/** 待办来源：协作任务 + 三类审批业务 */
export type TodoSource = 'WORK_TASK' | 'LEAVE' | 'BUSINESS_TRIP' | 'TRAVEL_EXPENSE'

/** 待办范围：全部 / 只看协作任务 / 只看审批（无审批权限时审批范围为空） */
export type TodoScope = 'ALL' | 'WORK' | 'APPROVAL'

export interface TodoItem {
  /** 后端返回字符串，可能是不认识的来源；页面按未知来源兜底展示 */
  source: string
  /** 业务申请 ID（协作任务时与 taskId 相同） */
  id: string
  /** Flowable 任务 ID（协作任务时与 id 相同） */
  taskId: string
  /**
   * 协作任务是任务标题；审批来源是**固定的类型名**（`请假审批` / `出差审批` / `差旅报销审批`），
   * 申请人姓名在 `applicantName` 里，页面要自己拼。
   */
  title: string
  /** 协作任务为 null */
  applicantName: string | null
  /** 协作任务是任务状态；审批来源固定为 `PENDING` */
  status: string
  /** 协作任务的截止日期；审批来源为 null */
  dueDate: string | null
}

export interface TodoQuery {
  scope?: TodoScope
  page?: number
  size?: number
}

export interface Schedule {
  id: string
  title: string
  description: string | null
  /** 带 `+08:00` 偏移 */
  startAt: string
  endAt: string
  /** 已取消的日程仍可查详情，但不再出现在日历列表里 */
  cancelledAt: string | null
  revision: number
}

/** 未完成协作任务的截止日标记：不占用日程时间，也不能在日历里编辑 */
export interface ScheduleDeadline {
  taskId: string
  title: string
  dueDate: string
  status: string
}

/** 日历窗口：左闭右开，最长 93 天 */
export interface ScheduleWindow {
  from: string
  to: string
}

export interface NewSchedule {
  title: string
  description?: string
  startAt: string
  endAt: string
}

export interface ScheduleEdit extends NewSchedule {
  revision: number
}
