/**
 * 通用审批扩展动作的接口层：转办 / 前加签 / 后加签 / 回退。
 *
 * 路径严格照抄契约 `docs/api/approval-operations-implementation.md` 的「## 独立可选操作」
 * （后端 `c663781`）：统一前缀 `/api/v1/approval-operations/{businessType}/tasks/{taskId}`。
 *
 * ⚠️ 这**不是**各业务 `complete` 的一部分：`complete` 只接受 APPROVE / REJECT，
 * 扩展动作各有独立端点，不要合并调用。
 *
 * ⚠️ 三个 POST 成功都是 200 + `data=null`，服务端**不回传新状态**。
 * 本文件只负责发请求，不做任何乐观更新 / 本地缓存：调用方拿到成功回执后
 * 必须重新读取列表与详情（任务 ID 会被替换，沿用旧 taskId 会拿到 409）。
 */
import type {
  AddSignRequest,
  CandidatePage,
  CandidateQuery,
  OperationBusinessType,
  ReturnPreviousRequest,
  TransferRequest,
} from '../types/approval-operation'
import { getData, postData } from './http'

/**
 * 任务级路径前缀。
 * `taskId` 是服务端最新返回的**不透明字符串**，前端不得解析或自行构造。
 */
function taskPath(businessType: OperationBusinessType, taskId: string): string {
  return `/v1/approval-operations/${businessType}/tasks/${taskId}`
}

/**
 * 候选人搜索（转办 / 前加签 / 后加签）。
 *
 * - `action` 只接受 TRANSFER / ADD_SIGN_BEFORE / ADD_SIGN_AFTER；
 * - `keyword` 为空时**不传该参数**，避免后端把空串当成一次关键词过滤；
 * - `page` 从 1 开始，`size` 默认 20、最大 100（越界服务端返回 400 `INVALID_ARGUMENT`）。
 */
export function getApprovalCandidates(
  businessType: OperationBusinessType,
  taskId: string,
  query: CandidateQuery,
): Promise<CandidatePage> {
  const params: Record<string, string | number> = { action: query.action }
  const keyword = query.keyword?.trim()
  if (keyword) params.keyword = keyword
  if (query.page !== undefined) params.page = query.page
  if (query.size !== undefined) params.size = query.size
  return getData(`${taskPath(businessType, taskId)}/candidates`, { params })
}

/**
 * 转办：原办理人失去该任务，接收人处理。
 * **转办不等于同意**，服务端只记 TRANSFER，不推进业务结论。
 */
export function transferTask(
  businessType: OperationBusinessType,
  taskId: string,
  request: TransferRequest,
): Promise<null> {
  return postData(`${taskPath(businessType, taskId)}/transfer`, request)
}

/**
 * 加签：`position` 为 BEFORE（前加签）或 AFTER（后加签）。
 * 后加签**只登记加签人**，原办理人仍需单独同意后才交给加签人。
 */
export function addSignTask(
  businessType: OperationBusinessType,
  taskId: string,
  request: AddSignRequest,
): Promise<null> {
  return postData(`${taskPath(businessType, taskId)}/add-sign`, request)
}

/**
 * 回退：退回上一级**实际作出同意**的业务办理人（跳过加签人）重审。
 * 目标资格失效时服务端保留当前待办并返回 422 `APPROVER_UNAVAILABLE`。
 */
export function returnPreviousTask(
  businessType: OperationBusinessType,
  taskId: string,
  request: ReturnPreviousRequest,
): Promise<null> {
  return postData(`${taskPath(businessType, taskId)}/return-previous`, request)
}
