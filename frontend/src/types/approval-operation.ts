/**
 * 通用审批扩展动作（转办 / 前加签 / 后加签 / 回退）的接口类型。
 *
 * 契约**唯一事实来源**：`docs/api/approval-operations-implementation.md` 的「## 独立可选操作」一节
 * （后端提交 `c663781`）。三条不要走偏的约束：
 *
 * 1. 这四个动作是**独立端点**，不得塞进各业务的 `complete`（`complete` 只接受 APPROVE / REJECT）；
 * 2. ID 一律字符串 —— 候选人的 `employeeId` 也是字符串（后端用 `Long.toString` 输出），
 *    请求体的 `targetEmployeeId` 同样按字符串回传，避免大整数在前端被精度截断；
 * 3. 三个 POST 成功都是 HTTP 200 + `data=null`，**不返回新状态**：调用方随后必须重新读取列表与详情，
 *    本层不做任何本地状态推演或缓存。
 */
import type { PageResult } from './api'

/** 四个扩展动作。取值与后端审计里的 `action` / 详情的 `allowedActions` 一致 */
export type OperationKind = 'TRANSFER' | 'ADD_SIGN_BEFORE' | 'ADD_SIGN_AFTER' | 'RETURN_PREVIOUS'

/** 加签位置。契约 `POST T/add-sign` 的 `position` 只允许这两个值 */
export type AddSignPosition = 'BEFORE' | 'AFTER'

/**
 * 需要目标员工的三个动作（回退没有目标人）。
 * `/candidates` 的 `action` 参数只接受这三个值，传 `RETURN_PREVIOUS` 会被判 400。
 */
export type CandidateAction = 'TRANSFER' | 'ADD_SIGN_BEFORE' | 'ADD_SIGN_AFTER'

/** 路径参数 `businessType`。契约：七个受控业务 */
export type OperationBusinessType =
  | 'leave'
  | 'business-trip'
  | 'travel-expense'
  | 'expense'
  | 'overtime'
  | 'regularization'
  | 'resignation'

/** 候选人。服务端已排除申请人、当前操作人、下一业务审批人、停用或离职员工 */
export interface Candidate {
  /** 员工内部 ID，**字符串** */
  employeeId: string
  /** 工号 */
  employeeNo: string
  employeeName: string
  departmentName: string
}

/** 候选人分页。契约：`size` 默认 20、最大 100，`page` 从 1 开始 */
export type CandidatePage = PageResult<Candidate>

/** 候选人查询条件 */
export interface CandidateQuery {
  action: CandidateAction
  /** 可选关键词（姓名 / 工号）。服务端上限 100 字符 */
  keyword?: string
  page?: number
  size?: number
}

/** 表单字段级错误键（与契约字段名一致，便于直接标注到 `a-form-item`） */
export type OperationFieldError = 'comment' | 'targetEmployeeId' | 'position'

/** 转办请求体。`comment` 必填，最多 500 Unicode 码点 */
export interface TransferRequest {
  targetEmployeeId: string
  comment: string
}

/** 加签请求体（前加签 / 后加签共用，由 `position` 区分） */
export interface AddSignRequest {
  targetEmployeeId: string
  position: AddSignPosition
  comment: string
}

/** 回退请求体：只需意见 */
export interface ReturnPreviousRequest {
  comment: string
}
