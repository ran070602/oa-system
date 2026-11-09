/**
 * 请假审批 V1 接口层。
 *
 * 路径严格照抄 `docs/api/请假审批V1接口契约.md` 第 54-61 行。
 *
 * ⚠️ **本文件刻意不写 mock 分支**（与 `api/auth.ts`、`api/organization.ts` 不同）。
 * 原因：请假是真实业务，页面上任何数字都必须是服务端返回的结果。
 * 一旦在这里做本地演示数据，就很容易把演示数据当真实业务结果展示出去。
 * 因此：
 * - 真实模式：直接打真实接口；
 * - Mock 模式：同样打真实接口（会失败），页面进入明确的错误/未接通状态；
 * - 测试：在**测试文件里**用 axios adapter 或 Playwright 路由拦截做替身，不污染产品代码。
 *
 * 当前后端**尚未实现**这些端点（已用已认证请求逐个探测，全部 404）。
 * 所以本批页面的默认表现就是「接口未接通」的诚实状态，而不是假数据。
 */
import type { PageResult } from '../types/api'
import type {
  CompleteTaskRequest,
  LeaveDetail,
  LeaveDoneItem,
  LeavePageQuery,
  LeavePreviewRequest,
  LeavePreviewResult,
  LeaveSubmitReceipt,
  LeaveSubmitRequest,
  ApprovalTaskScope,
  LeaveSummary,
  LeaveTodoItem,
  WithdrawRequest,
} from '../types/leave'
import { getData, postData } from './http'

/** 提交请假。契约第 54 行：请求含 `requestId` 幂等键，返回 `applicationId` 与 `submittedAt` */
export function submitLeave(request: LeaveSubmitRequest): Promise<LeaveSubmitReceipt> {
  return postData('/v1/leave-applications', request)
}

/** 预计审批路径。契约第 55 行：只读计算，不创建申请、不预留时段、不启动流程 */
export function previewLeave(request: LeavePreviewRequest): Promise<LeavePreviewResult> {
  return postData('/v1/leave-applications/preview', request)
}

/** 我的申请。契约第 56 行：返回当前用户的请假摘要分页 */
export function getMyLeaveApplications(query: LeavePageQuery): Promise<PageResult<LeaveSummary>> {
  return getData('/v1/leave-applications', { params: query })
}

/** 待我处理。契约第 57 行：返回当前员工**实际分配**的待办分页（含 `taskId` 与 `applicationId`） */
export function getMyTodoTasks(query: LeavePageQuery): Promise<PageResult<LeaveTodoItem>> {
  return getData('/v1/approval-tasks', { params: { ...query, scope: 'todo' } })
}

/** 待我处理 / 我已审批 的通用分页入口。契约第 57、58 行 */
function getApprovalTasks<T>(scope: ApprovalTaskScope, query: LeavePageQuery): Promise<PageResult<T>> {
  return getData('/v1/approval-tasks', { params: { ...query, scope } })
}

/**
 * 我已审批（`scope=done`）。第二批能力，**后端尚未实现**。
 * 真实模式下调用会拿到 404，页面必须如实显示「接口尚未接通」，不能摆演示数据。
 */
export function getMyDoneTasks(query: LeavePageQuery): Promise<PageResult<LeaveDoneItem>> {
  return getApprovalTasks<LeaveDoneItem>('done', query)
}

/**
 * 申请详情。**后端尚未实现**。
 * 返回完整表单、当前节点、审批历史、当前任务与可执行动作。
 */
export function getLeaveDetail(applicationId: string): Promise<LeaveDetail> {
  return getData(`/v1/leave-applications/${encodeURIComponent(applicationId)}`)
}

/**
 * 办理审批（同意 / 驳回）。**后端尚未实现**。
 * 契约：成功返回空 data，客户端**必须重新读取**列表与详情，不能本地改状态。
 */
export function completeApprovalTask(taskId: string, request: CompleteTaskRequest): Promise<void> {
  return postData(`/v1/approval-tasks/${encodeURIComponent(taskId)}/complete`, request)
}

/**
 * 申请人撤回。**后端尚未实现**。
 * 规则：流程结束前可撤回，**包括二级待办期间**。
 */
export function withdrawLeaveApplication(applicationId: string, request: WithdrawRequest = {}): Promise<void> {
  return postData(`/v1/leave-applications/${encodeURIComponent(applicationId)}/withdraw`, request)
}