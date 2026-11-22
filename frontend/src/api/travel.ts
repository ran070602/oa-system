/**
 * 出差 / 差旅报销的接口层。
 *
 * 路径与请求体严格照抄后端 `modules/travel` 的 Controller，**不改动接口设计**。
 *
 * ⚠️ 与 `api/leave.ts` 同样的约定：**刻意不写 mock 分支**。
 * 真实业务数字必须来自服务端；测试替身只存在于测试文件里。
 */
import type {
  ExpenseAttachment,
  ExpenseDetail,
  ExpenseDonePage,
  ExpenseDraft,
  ExpenseDraftRequest,
  ExpensePage,
  ExpenseReceipt,
  ExpenseSubmitRequest,
  IdResponse,
  TripDetail,
  TripDonePage,
  TripPage,
  TripReceipt,
  TripSubmitRequest,
} from '../types/travel'
import { getData, getRawData, postData, postMultipart } from './http'

/** 分页参数。后端默认 page=1、size=20，上限 100 */
export interface TravelPageQuery {
  page?: number
  size?: number
}

/* ------------------------------- 出差 ------------------------------- */

/** 提交出差申请（需 `leave.submit`）。返回 applicationId 与 submittedAt */
export function submitBusinessTrip(request: TripSubmitRequest): Promise<TripReceipt> {
  return postData('/v1/business-trips', request)
}

/** 我的出差（本人视角） */
export function getMyBusinessTrips(query: TravelPageQuery = {}): Promise<TripPage> {
  return getData('/v1/business-trips', { params: query })
}

/** 待我审批的出差（需 `leave.decide`） */
export function getBusinessTripTodo(query: TravelPageQuery = {}): Promise<TripPage> {
  return getData('/v1/business-trips/todo', { params: query })
}

/** 我已办理的出差。注意 records 是 `{application, taskId, action, handledAt, comment}` 嵌套结构 */
export function getBusinessTripDone(query: TravelPageQuery = {}): Promise<TripDonePage> {
  return getData('/v1/business-trips/done', { params: query })
}

/** 出差详情。id 为数字字符串；无权限 403、不存在 404 */
export function getBusinessTripDetail(id: string): Promise<TripDetail> {
  return getData(`/v1/business-trips/${encodeURIComponent(id)}`)
}

/** 办理出差任务（同意 / 驳回）。成功返回空 data，客户端需重新读取 */
export function completeBusinessTripTask(taskId: string, decision: { action: string; comment?: string | null }): Promise<unknown> {
  return postData(`/v1/business-trips/tasks/${encodeURIComponent(taskId)}/complete`, decision)
}

/** 撤回出差申请（需 `leave.withdraw`）。流程结束前可撤回 */
export function withdrawBusinessTrip(id: string): Promise<unknown> {
  return postData(`/v1/business-trips/${encodeURIComponent(id)}/withdraw`, {})
}

/* ----------------------------- 差旅报销 ----------------------------- */

/**
 * 创建报销草稿。返回 `{id}`。
 * 后端目前只提供**草稿 + 附件**，没有提交审批 / 待办 / 已办 / 撤回端点 ——
 * 页面上不得出现任何假装已进入审批流的元素。
 */
export function createExpenseDraft(request: ExpenseDraftRequest): Promise<IdResponse> {
  return postData('/v1/travel-expense-drafts', request)
}

/** 我的报销草稿列表（后端不分页，最多 100 条） */
export function getMyExpenseDrafts(): Promise<ExpenseDraft[]> {
  return getData('/v1/travel-expense-drafts')
}

/** 某草稿的附件列表 */
export function getExpenseAttachments(draftId: string): Promise<ExpenseAttachment[]> {
  return getData(`/v1/travel-expense-drafts/${encodeURIComponent(draftId)}/attachments`)
}

/** 上传附件（multipart，字段名固定为 `file`）。≤10MB、仅 PDF/PNG/JPG、每草稿最多 5 个 */
export function uploadExpenseAttachment(draftId: string, file: File): Promise<IdResponse> {
  const form = new FormData()
  form.append('file', file)
  return postMultipart(`/v1/travel-expense-drafts/${encodeURIComponent(draftId)}/attachments`, form)
}

/** 下载附件原始字节。返回二进制，不能走统一 ApiResponse 解包 */
export function downloadExpenseAttachment(id: string): Promise<Blob> {
  return getRawData(`/v1/travel-expense-drafts/attachments/${encodeURIComponent(id)}`)
}

/**
 * 提交报销审批。把已保存的报销单交给 Flowable 启动审批流程。
 * 审批人规则与请假/出差一致（部门负责人），由后端解析，前端不参与。
 *
 * 后端该端点尚未部署时页面会拿到 404，此时如实提示「审批接口尚未接通」，不假装已提交。
 */
export function submitTravelExpense(request: ExpenseSubmitRequest): Promise<ExpenseReceipt> {
  return postData('/v1/travel-expenses', request)
}

export function submitTravelExpenseForm(request: ExpenseDraftRequest, files: readonly File[]): Promise<ExpenseReceipt> {
  const form = new FormData()
  form.append('request', new Blob([JSON.stringify(request)], { type: 'application/json' }))
  for (const file of files) form.append('files', file)
  return postMultipart('/v1/travel-expenses', form, { timeout: 120_000 })
}

/* --------------------- 报销的审批侧查询与动作（审批中心用） --------------------- */

/** 我的报销（本人视角，仅已提交的） */
export function getMyTravelExpenses(query: TravelPageQuery = {}): Promise<ExpensePage> {
  return getData('/v1/travel-expenses', { params: query })
}

/** 待我审批的报销（需 `leave.decide`） */
export function getTravelExpenseTodo(query: TravelPageQuery = {}): Promise<ExpensePage> {
  return getData('/v1/travel-expenses/todo', { params: query })
}

/** 我已办理的报销。records 为 `{application, taskId, action, handledAt, comment}` 嵌套结构 */
export function getTravelExpenseDone(query: TravelPageQuery = {}): Promise<ExpenseDonePage> {
  return getData('/v1/travel-expenses/done', { params: query })
}

/** 报销详情。权限不足 403，查不到 404 */
export function getTravelExpenseDetail(id: string): Promise<ExpenseDetail> {
  return getData(`/v1/travel-expenses/${encodeURIComponent(id)}`)
}

/** 办理报销任务（同意 / 驳回）。成功返回空 data，客户端需重新读取 */
export function completeTravelExpenseTask(
  taskId: string,
  decision: { action: string; comment?: string | null },
): Promise<unknown> {
  return postData(`/v1/travel-expenses/tasks/${encodeURIComponent(taskId)}/complete`, decision)
}

/** 撤回报销申请。流程结束前可撤回（含后续审批节点待办期间） */
export function withdrawTravelExpense(id: string): Promise<unknown> {
  return postData(`/v1/travel-expenses/${encodeURIComponent(id)}/withdraw`, {})
}
