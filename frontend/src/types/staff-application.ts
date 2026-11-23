/**
 * 加班、转正、离职（人事类申请）的接口类型。
 *
 * 契约：`docs/api/staff-applications-v1.md`（后端提交 `ff95bd8`）。
 * 三类共用同一套路径 `/api/v1/staff-applications/{type}`，**只有表单字段与业务校验不同**，
 * 因此列表 / 待办 / 已办 / 详情 / 办理的形状完全一致，只有加班带时段、转正与离职带生效日期。
 *
 * 字段口径（不要凭前端猜测）：
 * - ID 一律字符串；不适用字段服务端返回 `null`（例如转正的 `reason` 是 null，工作小结在详情里）；
 * - 时间响应带 `+08:00`，日期是无时区日期，前端固定按北京时间展示；
 * - 详情里的 `allowedActions` 是服务端实时给出的动作子集，**页面不得按状态自行推断**。
 */

/** 路径参数：三种人事申请 */
export type StaffApplicationType = 'overtime' | 'regularization' | 'resignation'

/** 加班类型。V1 无节假日日历，由员工自选 */
export type OvertimeType = 'WORKDAY' | 'REST_DAY' | 'PUBLIC_HOLIDAY'

export type StaffApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'

/** 服务端可执行动作。与请假一致：APPROVE / REJECT / WITHDRAW */
export type StaffAllowedAction = 'APPROVE' | 'REJECT' | 'WITHDRAW'

export interface StaffNode {
  nodeKey?: string | null
  nodeName?: string | null
  assigneeName?: string | null
}

/** 申请摘要（本人列表 / 待办 / 已办 / 详情里的 `application` 都是它） */
export interface StaffSummary {
  applicationId: string
  businessType: string
  applicantId: string
  applicantName: string
  departmentName: string
  /** 仅加班有值 */
  overtimeType: OvertimeType | null
  /** 仅加班有值 */
  startTime: string | null
  /** 仅加班有值 */
  endTime: string | null
  /** 仅加班有值，服务端按自然小时计算 */
  durationHours: number | null
  /** 仅转正 / 离职有值，`yyyy-MM-dd` */
  effectiveDate: string | null
  /** 转正为 null（工作小结在详情里） */
  reason: string | null
  status: StaffApplicationStatus | string
  submittedAt: string
  currentNode: StaffNode | null
  /** 待办列表有值；本人/已办摘要与「详情里非当前办理人」为 null */
  taskId: string | null
}

/** 待办行：与摘要同形，`taskId` 必有值（契约第 89 行） */
export type StaffTodoItem = StaffSummary

/** 已办行：嵌套结构，`application` 是当前结果 */
export interface StaffDoneItem {
  application: StaffSummary
  taskId: string
  action: string
  handledAt: string
  comment: string | null
}

export interface StaffHistoryItem {
  action: string
  actorName: string
  nodeName: string | null
  occurredAt: string
  comment: string | null
}

export interface StaffDetail {
  application: StaffSummary
  /** 仅转正有值 */
  workSummary: string | null
  /** 仅离职有值 */
  handoverPlan: string | null
  history: StaffHistoryItem[]
  currentTaskId: string | null
  allowedActions: string[]
}

export interface StaffSubmitReceipt {
  applicationId: string
  submittedAt: string
}

export interface StaffPreviewNode {
  nodeKey?: string | null
  nodeName?: string | null
  assigneeName?: string | null
}

/** 预计审批路径。契约第 74 行：仅作预计，提交时服务端重新解析 */
export interface StaffPreviewResult {
  /** 仅加班有值 */
  durationHours: number | null
  estimatedNodes: StaffPreviewNode[]
}

/** 提交请求。按业务只带各自字段，不适用的字段**省略**而不是填 null（契约第 20 行） */
export interface StaffSubmitRequest {
  overtimeType?: OvertimeType
  startTime?: string
  endTime?: string
  effectiveDate?: string
  workSummary?: string
  reason?: string
  handoverPlan?: string
  /** 幂等键，规范小写 UUID；预览与提交必须用同一个键 */
  requestId: string
}

export type StaffPreviewRequest = StaffSubmitRequest

export interface StaffPageQuery {
  page: number
  size: number
}

/** 表单字段级错误键（与契约字段名一致，便于直接标注到 `a-form-item`） */
export type StaffFieldError =
  | 'overtimeType'
  | 'startTime'
  | 'endTime'
  | 'reason'
  | 'effectiveDate'
  | 'workSummary'
  | 'handoverPlan'
  | 'form'

export interface StaffFieldErrors {
  fieldErrors?: Partial<Record<StaffFieldError, string>>
}
