/**
 * 请假审批 V1 的领域类型。
 *
 * 依据 `docs/api/请假审批V1接口契约.md`（集中评审稿）。**所有字段名严格照抄契约**，
 * 不自行改名、不自行增删；契约尚未定稿的点在注释里标出 `待契约确认`，
 * 前端按契约当前写法实现，便于后端就绪后直接对接。
 *
 * 注意：契约声明这些接口**尚未实现**。本文件描述的是约定形状，不是已可用能力。
 */

/** 假别。契约第 63 行：`PERSONAL` 事假 / `ANNUAL` 年假 / `SICK` 病假 / `COMPENSATORY` 调休 */
export type LeaveType = 'PERSONAL' | 'ANNUAL' | 'SICK' | 'COMPENSATORY'

/**
 * 业务结果状态。契约第 20-25 行定义的四个值，本期只用这四个。
 * （前端 `theme/approval-status.ts` 里另有 8 个历史展示值，属于旧演示口径，不要混用。）
 */
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'

/** 历史动作。契约第 63 行：历史动作另含 `SUBMIT`、`WITHDRAW` */
export type LeaveHistoryAction = 'SUBMIT' | 'WITHDRAW' | 'APPROVE' | 'REJECT'

/** 当前用户可执行的动作。契约第 29 行：`APPROVE`、`REJECT`、`WITHDRAW` 的子集 */
export type LeaveAllowedAction = 'APPROVE' | 'REJECT' | 'WITHDRAW'

/** 当前节点。契约第 42 行：流程办结时为 null */
export interface LeaveNode {
  nodeKey: string
  nodeName: string
  assigneeName: string | null
}

/** 当前任务。契约第 43 行：**仅当前实际办理人可获得**，其他查看者为 null */
export interface LeaveTaskRef {
  taskId: string
  nodeKey: string
  nodeName: string
}

/** 请假表单的字段级错误载荷。契约：400 `INVALID_ARGUMENT` 时 `data.fieldErrors` 按字段给出提示 */
export interface LeaveFieldErrors {
  leaveType?: string
  startTime?: string
  endTime?: string
  reason?: string
}

/**
 * 请假摘要（列表行）。字段以**实现文档 `leave-v1-implementation.md` 第 38 行的真实报文**为准，
 * 不是评审稿里的「摘要」提案 —— 两者有实质差异（真实报文含 `reason`，且带 `taskId`/`taskCreatedAt`）。
 *
 * 真实报文示例（本人申请列表）：
 * ```json
 * {"applicationId":"15","businessType":"leave","leaveType":"PERSONAL","applicantId":"3",
 *  "applicantName":"技术部员工","departmentName":"技术部",
 *  "startTime":"2048-10-22T16:00+08:00","endTime":"2048-10-25T16:00+08:00","durationHours":72,
 *  "reason":"integration fixture","status":"PENDING","submittedAt":"2026-11-06T16:47:49.702+08:00",
 *  "currentNode":{"nodeKey":"firstApproval","nodeName":"一级审批","assigneeName":"技术部负责人"},
 *  "allowedActions":[],"taskId":null,"taskCreatedAt":null}
 * ```
 */
export interface LeaveSummary {
  applicationId: string
  businessType: string
  leaveType: LeaveType
  applicantId: string
  applicantName: string
  departmentName: string
  /** 列表返回的是分钟精度（`…T16:00+08:00`），提交回执的 `submittedAt` 带毫秒 —— 展示时都按前 16 位截断 */
  startTime: string
  endTime: string
  /** 服务端计算并返回；前端算的只作即时回显 */
  durationHours: number
  /** **列表接口也会返回事由**（真实报文证实），可以直接展示 */
  reason: string
  status: LeaveStatus
  submittedAt: string
  /** 流程办结时为 null */
  currentNode?: LeaveNode | null
  /** 本批后端只返回空数组（没有办理与撤回能力） */
  allowedActions: LeaveAllowedAction[]
  /**
   * **仅待办列表返回真实的 `taskId`**；本人申请列表固定为 `null`
   * —— 实现文档明确「本人申请列表不泄露可办理的任务 ID」。
   */
  taskId?: string | null
  taskCreatedAt?: string | null
}

/**
 * 待办行。实现文档：待办记录同样包含申请摘要，并带有真实 `taskId`。
 * `applicationId`（查详情）与 `taskId`（办理）都必须保留，不可互相替代。
 */
export interface LeaveTodoItem extends LeaveSummary {
  taskId: string
  taskCreatedAt: string
}

/** 提交请求。契约第 54 行 */
export interface LeaveSubmitRequest {
  leaveType: LeaveType
  startTime: string
  endTime: string
  reason: string
  /** 幂等键，前端生成 UUID，同一笔申请重试沿用（契约第 67 行） */
  requestId: string
}

/** 提交回执。契约第 54 行：返回 `applicationId` 和 `submittedAt` */
export interface LeaveSubmitReceipt {
  applicationId: string
  submittedAt: string
}

/** 预览请求。契约第 55 行 */
export interface LeavePreviewRequest {
  leaveType: LeaveType
  startTime: string
  endTime: string
}

/** 预览节点。契约第 55 行建议字段为 `nodeName`、`assigneeName` —— 待契约定稿 */
export interface LeavePreviewNode {
  nodeName: string
  assigneeName: string | null
}

/** 预览结果。契约第 55 行：返回服务端计算的 `durationHours` 和 `estimatedNodes[]` */
export interface LeavePreviewResult {
  durationHours: number
  estimatedNodes: LeavePreviewNode[]
}

/** 分页查询参数。契约第 56-58 行 */
export interface LeavePageQuery {
  page: number
  size: number
}

/** 待办查询范围。本批只做 `todo`；`done` 不在本批范围 */
export type ApprovalTaskScope = 'todo' | 'done'

/* -------------------------------------------------------------------------- */
/* 第二批：详情 / 办理 / 撤回 / 已办                                            */
/* 接口尚未定稿、后端尚未实现。类型按评审稿提案写，字段名待契约定稿后校准。         */
/* -------------------------------------------------------------------------- */

/**
 * 审批历史一条。
 * ⚠️ 契约未定稿：`action` 的中文展示映射、是否包含 `SUBMIT`/`WITHDRAW` 事件，
 * 以及 `nodeName` 对撤回事件是否有意义，都需要与后端对齐。
 */
export interface LeaveHistoryItem {
  action: LeaveHistoryAction
  actorName: string
  /** 该动作发生在哪个节点；撤回/提交等由申请人发起的事件可能没有节点 */
  nodeName?: string | null
  occurredAt: string
  /** 审批意见。**驳回时必填**（负责人已确认），同意时可空 */
  comment?: string | null
}

/**
 * 详情响应。
 * ⚠️ 未定稿：权限矩阵（申请人/当前办理人/历史办理人/管理员）、不可见时返回 403 还是 404。
 */
export interface LeaveDetail {
  /** 完整申请表单（含 `reason`） */
  application: LeaveSummary
  /** 当前审批节点；流程办结时为 null */
  currentNode?: LeaveNode | null
  /** 审批历史，按时间与稳定次序排列 */
  history: LeaveHistoryItem[]
  /** 当前任务。**仅当前实际办理人非 null**，其他查看者为 null */
  currentTask?: LeaveTaskRef | null
  /** 当前用户此刻可执行的动作。前端**只依据它**决定按钮显隐，不按状态推断 */
  allowedActions: LeaveAllowedAction[]
}

/**
 * 已办一条。
 * ⚠️ 契约未定稿：是否需要 `finalStatus`（区分"我办了但后来被撤回"）。
 */
export interface LeaveDoneItem extends LeaveSummary {
  /** 历史任务 ID。只读记录，**不能凭它重复办理** */
  taskId: string
  action: 'APPROVE' | 'REJECT'
  handledAt: string
  comment?: string | null
}

/** 办理请求。契约说成功返回空 data，客户端重新读取 */
export interface CompleteTaskRequest {
  action: 'APPROVE' | 'REJECT'
  /**
   * 审批意见。
   * - `REJECT`：**必填且不能为空白**（负责人已确认）
   * - `APPROVE`：选填
   * 长度上限待契约对齐。
   */
  comment?: string
}

/** 撤回请求。契约未定是否需要原因，先保留为空对象语义 */
export interface WithdrawRequest {
  /** 撤回原因（契约未定，传了后端也可忽略） */
  reason?: string
}