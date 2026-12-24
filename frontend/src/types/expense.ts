/**
 * 普通费用报销（`/api/v1/expense-applications`）的接口类型。
 *
 * 契约：`docs/api/approval-operations-implementation.md` 的「## 费用报销」一节（后端 `c663781`）。
 * 普通费用报销与「差旅报销」是**不同端点、不同数据表**，字段不要互相套用。
 *
 * 字段口径（照契约，不要凭前端猜测）：
 * - **金额是十进制字符串**（`requestedAmount`）：为避免大金额在浏览器里丢精度，
 *   服务端返回 `toPlainString()`；前端展示时**不要** `Number()` / `parseFloat()` 后再格式化；
 * - **ID 是字符串**（`applicationId` / `budgetDepartmentId` / `taskId`），前端不要当数字处理；
 * - 时间带 `+08:00`；
 * - 状态只有 `PENDING` / `APPROVED` / `REJECTED` / `WITHDRAWN`，
 *   但类型放宽到 `| string`，避免服务端将来新增状态时页面崩溃（统一走 `approvalStatusOf`）；
 * - 详情里的 `allowedActions` 是服务端实时给出的动作子集，**页面不得按状态自行推断**。
 */

/** 费用报销单据状态（契约第 47 行） */
export type ExpenseApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'

/** 服务端可执行动作。本批详情会给出 WITHDRAW（申请人 + `leave.withdraw`）与审批动作 */
export type ExpenseAllowedAction = 'APPROVE' | 'REJECT' | 'WITHDRAW'

/** 审批节点：预计路径与摘要里的 `currentNode` 同形 */
export interface ExpenseApprovalNode {
  nodeKey?: string | null
  nodeName?: string | null
  assigneeName?: string | null
}

/**
 * 申请摘要（本人列表 / 待办 / 已办 / 详情里的 `application` 都是它）。
 *
 * `taskId`：待办列表必有值；本人列表与已办摘要为 `null`（详情里非当前办理人同样为 `null`）。
 */
export interface ExpenseApplicationSummary {
  applicationId: string
  /** 固定为 `expense`（普通费用报销），用于与差旅报销区分 */
  businessType: string
  applicantId: string
  applicantName: string
  /** 申请人所属部门名称 */
  departmentName: string
  /** 预算部门 ID（字符串） */
  budgetDepartmentId: string
  budgetDepartmentName: string
  /** 费用类型：自由文本，最多 64 Unicode 码点 */
  expenseType: string
  /** 报销金额（人民币元）的十进制字符串，例如 `1234.56` */
  requestedAmount: string
  status: ExpenseApplicationStatus | string
  submittedAt: string
  currentNode: ExpenseApprovalNode | null
  taskId: string | null
}

/**
 * 历史节点（详情 `history`）。
 *
 * `targetEmployeeId` / `targetEmployeeName` / `taskKind` 是本批通用审批扩展新增的可空字段
 * （转办 / 加签 / 回退会用到），普通提交与审批记录为 `null`。
 */
export interface ExpenseApplicationHistoryItem {
  action: string
  actorName: string
  nodeName: string | null
  occurredAt: string
  comment: string | null
  targetEmployeeId?: string | null
  targetEmployeeName?: string | null
  taskKind?: string | null
}

/** 详情。`currentTaskId` 为「当前办理人」才有值，其余为 `null` */
export interface ExpenseApplicationDetail {
  application: ExpenseApplicationSummary
  history: ExpenseApplicationHistoryItem[]
  currentTaskId: string | null
  allowedActions: string[]
}

/** 已办记录：嵌套结构，`application` 是当前结果 */
export interface ExpenseApplicationDone {
  application: ExpenseApplicationSummary
  taskId: string
  action: string
  handledAt: string
  comment: string | null
}

/**
 * 预计审批路径。契约第 44 行：**没有** `durationHours`（人事三类的预览才有）。
 * 只作「预计」，提交时服务端按申请人重新解析（契约第 42 行）。
 */
export interface ExpenseApplicationPreview {
  estimatedNodes: ExpenseApprovalNode[]
}

/** 提交成功回执（契约第 44 行） */
export interface ExpenseApplicationReceipt {
  applicationId: string
  submittedAt: string
}

/**
 * 提交 / 预览请求。
 *
 * - `budgetDepartmentId`：有效部门 ID（数值型，服务端字段是 `Long`）；预算部门**不改变**审批路径；
 * - `requestedAmount`：人民币元，大于 0、最多两位小数、必须小于 `10000000000000000`。
 *   允许字符串：金额控件开 `string-mode` 后产出的是十进制字符串，
 *   直接透传可避免「先转 Number 再回字符串」在大金额上丢精度；
 * - `expenseType`：自由文本，提交前由服务端 `strip()`，最多 64 Unicode 码点；
 * - `requestId`：规范小写 UUID 幂等键，预览与提交必须用同一个键（同键换内容会 409）。
 */
export interface ExpenseApplicationSubmitRequest {
  budgetDepartmentId: number
  requestedAmount: number | string
  expenseType: string
  requestId: string
}

/** 预览与提交字段相同（契约第 40 行），单独起名只为调用处可读 */
export type ExpenseApplicationPreviewRequest = ExpenseApplicationSubmitRequest

/** 分页查询：默认 20、最大 100（契约第 45 行） */
export interface ExpenseApplicationPageQuery {
  page: number
  size: number
}

/** 表单字段级错误键（与服务端 `data.fieldErrors` 的字段名一致，便于直接标到表单项上） */
export type ExpenseFieldError =
  | 'budgetDepartmentId'
  | 'requestedAmount'
  | 'expenseType'
  | 'requestId'
  | 'form'

export interface ExpenseFieldErrors {
  fieldErrors?: Partial<Record<ExpenseFieldError, string>>
}
