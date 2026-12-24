/**
 * 出差与差旅报销的接口类型。
 *
 * 字段严格照抄后端实际契约（`D:\workspace\oa-system\backend` 的 `modules/travel`）：
 * - `BusinessTripRequest.java` / `TravelRules.java` —— 出差提交；
 * - `BusinessTripQueryRepository.java` —— 列表 / 详情 / 已办；
 * - `TravelExpenseDraftService.java` / `TravelExpenseAttachmentService.java` —— 报销草稿与附件。
 *
 * ⚠️ 接口设计由后端既定，前端不擅自增删字段或改语义。
 */

/** 出差业务类型枚举（后端 `BusinessTripRequest.TYPES`） */
export type TripBusinessType =
  | 'CUSTOMER_VISIT'
  | 'PROJECT_IMPLEMENTATION'
  | 'BUSINESS_NEGOTIATION'
  | 'MEETING_TRAINING'
  | 'INTERNAL_COLLABORATION'
  | 'OTHER'

/** 审批状态。后端在有活跃任务时返回 `PENDING`，否则返回流程变量 `leaveOutcome` */
export type TravelApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | string

/** 当前节点（后端 `Node`） */
export interface TravelNode {
  nodeKey: string | null
  nodeName: string | null
  assigneeName: string | null
}

/**
 * 出差列表行（后端 `BusinessTripQueryRepository.Summary`）。
 * 注意与请假的 Summary 不同：这里 `businessType` 恒为 `"business-trip"`，
 * 真正的出差类型在 `tripType`；且带出发/目的城市，没有 `reason`（事由字段叫 `purpose`）。
 */
export interface TripSummary {
  applicationId: string
  businessType: string
  tripType: TripBusinessType | string
  applicantId: string
  applicantName: string
  departmentName: string
  departureCity: string
  destinationCity: string
  startTime: string
  endTime: string
  durationHours: number
  purpose: string
  status: TravelApplicationStatus
  submittedAt: string
  currentNode: TravelNode | null
  /** 仅待办列表有值；我的申请为 null */
  taskId: string | null
}

/** 出差历史事件（后端 `Event`；首条为合成的 `SUBMIT`） */
export interface TripHistoryEvent {
  action: string
  actorName: string
  nodeName?: string | null
  occurredAt: string
  comment?: string | null
}

/**
 * 出差详情（后端 `Detail`）。
 * ⚠️ 这里是 `currentTaskId`（字符串），**不是**请假那种 `currentTask` 对象 —— 两业务结构不一致，
 * 前端按各自契约分别建模，不做统一假设。
 */
export interface TripDetail {
  application: TripSummary
  estimatedAmount: number | string | null
  remark: string | null
  history: TripHistoryEvent[]
  currentTaskId: string | null
  allowedActions: string[]
}

/** 出差已办一行（后端 `Done`） */
export interface TripDoneItem {
  application: TripSummary
  taskId: string
  action: string
  handledAt: string
  comment: string | null
}

/** 出差分页结果 */
export interface TripPage {
  page: number
  size: number
  total: number
  records: TripSummary[]
}

/** 出差已办分页结果（records 是嵌套结构，与列表不同形） */
export interface TripDonePage {
  page: number
  size: number
  total: number
  records: TripDoneItem[]
}

/**
 * 出差提交请求（后端 `BusinessTripRequest`）。
 * 校验口径来自后端：
 * - 起止时间必须是 `+08:00` 且**整点**（分/秒/纳秒为 0）；
 * - 结束必须晚于开始；开始**不能早于当前时间**；
 * - `departureCity` / `destinationCity` 必填，各 ≤255 字符；
 * - `purpose` 必填；`remark` 选填；
 * - `estimatedAmount` 选填，>0、最多 2 位小数；
 * - `requestId` 为规范小写 UUID。
 */
export interface TripSubmitRequest {
  businessType: TripBusinessType
  departureCity: string
  destinationCity: string
  startTime: string
  endTime: string
  estimatedAmount?: number | null
  purpose: string
  remark?: string | null
  requestId: string
}

/** 出差提交回执（后端 `Receipt`） */
export interface TripReceipt {
  applicationId: string
  submittedAt: string
}

/* -------------------------------------------------------------------------- */
/* 差旅报销：草稿 + 附件                                                        */
/* -------------------------------------------------------------------------- */

/**
 * 报销草稿创建请求（后端 `TravelExpenseDraftService.Request`）。
 * 与出差的差异（后端事实，不是前端选择）：
 * - 时间同样要求 `+08:00` 整点、结束晚于开始，但**允许过去的时间**（`allowPast = true`）；
 * - 金额字段名为 `requestedAmount`；
 * - 没有城市、备注字段。
 */
export interface ExpenseDraftRequest {
  businessType: TripBusinessType
  startTime: string
  endTime: string
  requestedAmount?: number | null
  purpose: string
  requestId: string
}

/** 报销草稿（后端 `Draft`）。`GET /travel-expense-drafts` 返回**数组**，不分页（上限 100） */
export interface ExpenseDraft {
  id: string
  businessType: string
  startTime: string
  endTime: string
  requestedAmount: number | string | null
  purpose: string
}

/** 附件元数据（后端 `Metadata`） */
export interface ExpenseAttachment {
  id: string
  name: string
  byteSize: number
}

/**
 * 差旅报销提交审批的请求体。
 * 报销单本身由 `POST /travel-expense-drafts` 先创建（附件也挂在它上面），
 * 提交审批时只把这条记录交给 Flowable，因此只需要 `draftId` + 幂等键。
 */
export interface ExpenseSubmitRequest {
  draftId: string
  requestId: string
}

/** 报销提交回执。形状与出差 `Receipt` 一致 */
export interface ExpenseReceipt {
  applicationId: string
  submittedAt: string
}

/**
 * 报销列表行（后端 `TravelExpenseQueryRepository.Summary`）。
 * ⚠️ 与出差的差异：**没有城市字段**，真正的业务类型在 `expenseType`，事由字段名是 `purpose`。
 */
export interface ExpenseSummary {
  applicationId: string
  businessType: string
  expenseType: TripBusinessType | string
  applicantId: string
  applicantName: string
  departmentName: string
  startTime: string
  endTime: string
  durationHours: number
  purpose: string
  status: TravelApplicationStatus
  submittedAt: string
  currentNode: TravelNode | null
  /** 仅待办列表有值 */
  taskId: string | null
}

/**
 * 报销详情（后端 `Detail`）。
 * ⚠️ 与出差不同：没有 `remark`，金额字段名是 `requestedAmount`；`currentTaskId` 同为字符串。
 */
export interface ExpenseDetail {
  application: ExpenseSummary
  requestedAmount: number | string | null
  history: TripHistoryEvent[]
  currentTaskId: string | null
  allowedActions: string[]
}

/** 报销已办一行（后端 `Done`，嵌套结构与出差一致） */
export interface ExpenseDoneItem {
  application: ExpenseSummary
  taskId: string
  action: string
  handledAt: string
  comment: string | null
}

/** 报销分页结果 */
export interface ExpensePage {
  page: number
  size: number
  total: number
  records: ExpenseSummary[]
}

/** 报销已办分页结果 */
export interface ExpenseDonePage {
  page: number
  size: number
  total: number
  records: ExpenseDoneItem[]
}

/** 后端 `Id` 包装 */
export interface IdResponse {
  id: string
}
