/**
 * 任务协同状态与来源的文案 / 颜色规范（唯一来源）。
 *
 * 与 `approval-status.ts` 同样的定位：页面**不允许**自己发明任务状态或待办来源的颜色与文案，
 * 统一从这里取 `label` / `color` / `badgeStatus`。
 *
 * 为什么单独一份而不是复用 `approvalStatusOf`：协作任务的状态集合
 * （OPEN / IN_PROGRESS / COMPLETED / CANCELLED）与审批单据状态集合语义不同，
 * 硬套过去会出现「已取消」被当成审批通过之类的误读。
 */

import type { TodoSource } from '../types/personal-work'

/** 视觉档位，与审批状态保持同一套语义 */
export type WorkStatusTone = 'neutral' | 'processing' | 'success' | 'warning' | 'error'

export interface WorkStatusMeta {
  /** 中文展示名 */
  label: string
  /** 视觉档位 */
  tone: WorkStatusTone
  /** `a-tag` 的 color 属性 */
  color: string
  /** `a-badge` 的 status 属性 */
  badgeStatus: 'default' | 'processing' | 'success' | 'warning' | 'error'
}

/**
 * 协作任务状态。
 * 待处理与已取消都用中性档（与审批的草稿 / 已取消一致），靠文案区分，不用红色误导成失败。
 */
const WORK_TASK_STATUS_META: Record<string, WorkStatusMeta> = {
  OPEN: { label: '待处理', tone: 'neutral', color: 'default', badgeStatus: 'default' },
  IN_PROGRESS: { label: '进行中', tone: 'processing', color: 'processing', badgeStatus: 'processing' },
  COMPLETED: { label: '已完成', tone: 'success', color: 'success', badgeStatus: 'success' },
  CANCELLED: { label: '已取消', tone: 'neutral', color: 'default', badgeStatus: 'default' },
}

const UNKNOWN_STATUS: WorkStatusMeta = {
  label: '未知状态',
  tone: 'neutral',
  color: 'default',
  badgeStatus: 'default',
}

/** 任务状态元数据；未知状态回退为「未知状态」，不抛错、不渲染空白 */
export function workTaskStatusOf(status: string): WorkStatusMeta {
  return WORK_TASK_STATUS_META[status] ?? UNKNOWN_STATUS
}

/** 任务状态筛选项（不含「全部」，页面自己加） */
export const workTaskStatusOptions: { value: string; label: string }[] = Object.entries(
  WORK_TASK_STATUS_META,
).map(([value, meta]) => ({ value, label: meta.label }))

/** 待办来源文案：协作任务用其标题，审批来源在标题前补申请人 */
const TODO_SOURCE_META: Record<string, { label: string; color: string }> = {
  WORK_TASK: { label: '协作任务', color: 'processing' },
  LEAVE: { label: '请假', color: 'warning' },
  BUSINESS_TRIP: { label: '出差', color: 'processing' },
  TRAVEL_EXPENSE: { label: '差旅报销', color: 'default' },
}

/** 待办来源元数据；未知来源兜底展示，不让页面空白 */
export function todoSourceOf(source: string): { label: string; color: string } {
  return TODO_SOURCE_META[source] ?? { label: '其他来源', color: 'default' }
}

/** 判断是否已知的待办来源（「去处理」只有认识的来源才给跳转目标） */
export function isKnownTodoSource(source: string): source is TodoSource {
  return source in TODO_SOURCE_META
}

/**
 * 待办行状态：协作任务用任务状态，三类审批来源后端固定返回 `PENDING`（待审批）。
 */
export function todoStatusOf(source: string, status: string): WorkStatusMeta {
  if (source === 'WORK_TASK') return workTaskStatusOf(status)
  if (status === 'PENDING') {
    return { label: '待审批', tone: 'processing', color: 'processing', badgeStatus: 'processing' }
  }
  return workTaskStatusOf(status)
}

/** 日报状态：`submittedAt` 为 null 就是草稿（草稿只有本人可见） */
export function dailyReportStatusOf(submittedAt: string | null): WorkStatusMeta {
  return submittedAt
    ? { label: '已提交', tone: 'success', color: 'success', badgeStatus: 'success' }
    : { label: '草稿', tone: 'neutral', color: 'default', badgeStatus: 'default' }
}
