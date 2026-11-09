import { oaSemantic } from './tokens'

/**
 * 审批状态颜色规范（唯一来源）
 *
 * 审批中心、各类业务申请（出差 / 报销 / 请假 / 加班 / 转正 / 离职）的状态展示
 * 必须复用这里的定义，不允许各业务模块自行发明状态颜色。
 *
 * 约定：
 * - PROCESSING（处理中）使用品牌蓝，表达“仍在流转”；
 * - SUCCESS（通过）使用语义绿；
 * - ERROR（驳回 / 终止）使用语义红；
 * - NEUTRAL（草稿 / 撤销 / 已取消）使用中性灰，避免用红色造成“失败”误导。
 */

/** 审批单据状态枚举（与后端 Flowable 流程状态对齐后可直接复用） */
export type ApprovalStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'APPROVING'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'CANCELLED'
  | 'TERMINATED'

/** 状态视觉档位，映射到 Ant Design Vue 的语义 */
export type ApprovalStatusTone = 'processing' | 'success' | 'error' | 'warning' | 'neutral'

export interface ApprovalStatusMeta {
  /** 中文展示名 */
  label: string
  /** 视觉档位 */
  tone: ApprovalStatusTone
  /** Tag / Badge 使用的颜色（Ant Design Vue `Tag` 的 color 属性） */
  color: string
  /** Badge 的 status 属性，用于“状态 + 文字”组合 */
  badgeStatus: 'processing' | 'success' | 'error' | 'default'
  /** Steps 组件的 status，用于审批进度条 */
  stepStatus: 'wait' | 'process' | 'finish' | 'error'
}

export const approvalStatusMeta: Record<ApprovalStatus, ApprovalStatusMeta> = {
  DRAFT: {
    label: '草稿',
    tone: 'neutral',
    color: 'default',
    badgeStatus: 'default',
    stepStatus: 'wait',
  },
  PENDING: {
    label: '待审批',
    tone: 'processing',
    color: 'processing',
    badgeStatus: 'processing',
    stepStatus: 'process',
  },
  APPROVING: {
    label: '审批中',
    tone: 'processing',
    color: 'processing',
    badgeStatus: 'processing',
    stepStatus: 'process',
  },
  APPROVED: {
    label: '已通过',
    tone: 'success',
    color: 'success',
    badgeStatus: 'success',
    stepStatus: 'finish',
  },
  REJECTED: {
    label: '已驳回',
    tone: 'error',
    color: 'error',
    badgeStatus: 'error',
    stepStatus: 'error',
  },
  WITHDRAWN: {
    label: '已撤回',
    tone: 'neutral',
    color: 'default',
    badgeStatus: 'default',
    stepStatus: 'wait',
  },
  CANCELLED: {
    label: '已取消',
    tone: 'neutral',
    color: 'default',
    badgeStatus: 'default',
    stepStatus: 'wait',
  },
  TERMINATED: {
    label: '已终止',
    tone: 'error',
    color: 'error',
    badgeStatus: 'error',
    stepStatus: 'error',
  },
}

/** 状态对应的主视觉色值，供需要自绘色块 / 图表的地方使用 */
export const approvalStatusColor: Record<ApprovalStatusTone, string> = {
  processing: oaSemantic.info,
  success: oaSemantic.success,
  error: oaSemantic.error,
  warning: oaSemantic.warning,
  neutral: oaSemantic.info, // 中性档位不用于色块强调，调用方应优先使用默认灰
}

/**
 * 审批中心三类工作台的统一文案。
 * 以 V1 设计稿为准：待我审批 / 我的申请 / 我已审批。
 * （旧稿曾用「待我处理 / 我已处理」，已按设计稿更正 —— 页面不要再硬编码这几个词。）
 */
export const approvalWorkbenchLabels = {
  todo: '待我审批',
  mine: '我的申请',
  done: '我已审批',
  create: '发起申请',
} as const

/**
 * 安全取值：后端返回未知状态时回退到“未知”，不抛错、不渲染空白。
 * 业务页面统一使用该函数，不要直接 `approvalStatusMeta[status]`。
 */
export function approvalStatusOf(status: string | null | undefined): ApprovalStatusMeta {
  if (status && status in approvalStatusMeta) {
    return approvalStatusMeta[status as ApprovalStatus]
  }
  return {
    label: '未知状态',
    tone: 'neutral',
    color: 'default',
    badgeStatus: 'default',
    stepStatus: 'wait',
  }
}

/** 下拉筛选用的状态选项 */
export const approvalStatusOptions = (
  Object.keys(approvalStatusMeta) as ApprovalStatus[]
).map((value) => ({ value, label: approvalStatusMeta[value].label }))

/* -------------------------------------------------------------------------- */
/* 请假审批 V1（接口契约口径）                                                   */
/* -------------------------------------------------------------------------- */

/**
 * 契约第 20-25 行定义的四个业务结果状态。请假 V1 的页面**只用这四个**，
 * 不要拿上面那 8 个历史值来渲染请假单据。
 */
export type LeaveV1Status = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'

export interface LeaveV1StatusMeta extends ApprovalStatusMeta {
  /** 是否占用请假时段（业务规则：待审批、已通过占用；已驳回、已撤回不占用） */
  occupiesSlot: boolean
}

/**
 * ⚠️ 注意 `PENDING` 的文案差异（**已向负责人反馈，待定稿**）：
 * - 契约口径（本表）：`PENDING` → 「审批中」
 * - 历史展示口径（上面的 `approvalStatusMeta`）：`PENDING` → 「待审批」，而「审批中」被 `APPROVING` 占用
 * 两者对同一个键给了不同文案。在负责人定稿前，请假页面统一用本表，
 * **不要去改上面的历史表** —— 它还被审批中心的历史演示口径使用。
 */
export const leaveV1StatusMeta: Record<LeaveV1Status, LeaveV1StatusMeta> = {
  PENDING: {
    label: '审批中',
    tone: 'processing',
    color: 'processing',
    badgeStatus: 'processing',
    stepStatus: 'process',
    occupiesSlot: true,
  },
  APPROVED: {
    label: '已通过',
    tone: 'success',
    color: 'success',
    badgeStatus: 'success',
    stepStatus: 'finish',
    occupiesSlot: true,
  },
  REJECTED: {
    label: '已驳回',
    tone: 'error',
    color: 'error',
    badgeStatus: 'error',
    stepStatus: 'error',
    occupiesSlot: false,
  },
  WITHDRAWN: {
    label: '已撤回',
    tone: 'neutral',
    color: 'default',
    badgeStatus: 'default',
    stepStatus: 'wait',
    occupiesSlot: false,
  },
}

/**
 * 请假状态安全取值。后端返回契约之外的值时回退「未知状态」，
 * 不抛错、不渲染空白（与 `approvalStatusOf` 同样的兜底策略）。
 */
export function leaveV1StatusOf(status: string | null | undefined): LeaveV1StatusMeta {
  if (status && status in leaveV1StatusMeta) {
    return leaveV1StatusMeta[status as LeaveV1Status]
  }
  return {
    label: '未知状态',
    tone: 'neutral',
    color: 'default',
    badgeStatus: 'default',
    stepStatus: 'wait',
    occupiesSlot: false,
  }
}
