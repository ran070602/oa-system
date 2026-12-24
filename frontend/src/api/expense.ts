/**
 * 普通费用报销的接口层（`/api/v1/expense-applications`）。
 *
 * 路径严格照抄契约 `docs/api/approval-operations-implementation.md` 第 37-49 行的「## 费用报销」：
 * `POST`（提交）、`POST /preview`、`GET`（本人列表）、`GET /todo`、`GET /done`、`GET /{id}`、
 * `POST /tasks/{taskId}/complete`、`POST /{id}/withdraw`。
 *
 * 注意：**普通费用报销与差旅报销是两个端点**（`/v1/expense-applications` vs `/v1/travel-expenses`），
 * 字段也不同，不要混用。
 *
 * ⚠️ 本文件不写任何本地演示分支：页面上的编号、状态、预计节点一律来自服务端；
 * 测试替身只存在于测试文件里。
 */
import type { PageResult } from '../types/api'
import type {
  ExpenseApplicationDetail,
  ExpenseApplicationDone,
  ExpenseApplicationPageQuery,
  ExpenseApplicationPreview,
  ExpenseApplicationPreviewRequest,
  ExpenseApplicationReceipt,
  ExpenseApplicationSubmitRequest,
  ExpenseApplicationSummary,
} from '../types/expense'
import { getData, postData } from './http'

/** 契约第 37 行：所有端点的公共前缀 */
const BASE = '/v1/expense-applications'

/**
 * 提交并启动 `oaExpenseV1` 流程。契约第 33、48 行：需要 `leave.submit`，
 * 成功返回 `{applicationId, submittedAt}`；同键同内容返回原回执，同键换内容 409。
 */
export function submitExpenseApplication(
  request: ExpenseApplicationSubmitRequest,
): Promise<ExpenseApplicationReceipt> {
  return postData(BASE, request)
}

/**
 * 预计审批路径。契约第 42、44 行：只读，**不保留名额、不产生单据**，
 * 提交时服务端按申请人重新解析；返回 `estimatedNodes`（没有 `durationHours`）。
 */
export function previewExpenseApplication(
  request: ExpenseApplicationPreviewRequest,
): Promise<ExpenseApplicationPreview> {
  return postData(`${BASE}/preview`, request)
}

/** 本人申请。契约第 45 行：分页沿用 `page/size/total/records`，默认 20、最大 100 */
export function getMyExpenseApplications(
  query: ExpenseApplicationPageQuery,
): Promise<PageResult<ExpenseApplicationSummary>> {
  return getData(BASE, { params: query })
}

/** 待我处理。本人**实际分配**的任务，需要 `leave.decide`；行内 `taskId` 必有值 */
export function getExpenseTodo(
  query: ExpenseApplicationPageQuery,
): Promise<PageResult<ExpenseApplicationSummary>> {
  return getData(`${BASE}/todo`, { params: query })
}

/** 我已审批。契约第 48 行：`{application, taskId, action, handledAt, comment}` */
export function getExpenseDone(
  query: ExpenseApplicationPageQuery,
): Promise<PageResult<ExpenseApplicationDone>> {
  return getData(`${BASE}/done`, { params: query })
}

/** 详情。契约第 48、49 行：摘要 + 历史 + `currentTaskId` + 服务端给出的 `allowedActions` */
export function getExpenseDetail(applicationId: string): Promise<ExpenseApplicationDetail> {
  return getData(`${BASE}/${applicationId}`)
}

/** 办理。契约第 38 行：`{action: APPROVE|REJECT, comment}`，已办理过返回 409 */
export function completeExpenseTask(
  taskId: string,
  request: { action: 'APPROVE' | 'REJECT'; comment?: string },
): Promise<null> {
  return postData(`${BASE}/tasks/${taskId}/complete`, request)
}

/** 撤回。契约第 49 行：本人申请 + `leave.withdraw`，空请求体 */
export function withdrawExpenseApplication(applicationId: string): Promise<null> {
  return postData(`${BASE}/${applicationId}/withdraw`, {})
}
