/**
 * 加班、转正、离职的接口层。
 *
 * 路径严格照抄契约 `docs/api/staff-applications-v1.md` 第 26-42 行：
 * 统一前缀 `/api/v1/staff-applications/{type}`，`type` ∈ overtime | regularization | resignation。
 *
 * ⚠️ **本文件不写任何本地演示分支**：页面上出现的编号、状态、预计节点一律来自服务端；
 * 测试替身只存在于测试文件里。
 */
import type { PageResult } from '../types/api'
import type {
  StaffApplicationType,
  StaffDetail,
  StaffDoneItem,
  StaffPageQuery,
  StaffPreviewRequest,
  StaffPreviewResult,
  StaffSubmitReceipt,
  StaffSubmitRequest,
  StaffSummary,
  StaffTodoItem,
} from '../types/staff-application'
import { getData, postData } from './http'

/** 三类共用的路径前缀 */
function base(type: StaffApplicationType): string {
  return `/v1/staff-applications/${type}`
}

/** 提交并启动流程。契约第 33 行：需要 `leave.submit`，成功返回申请编号与提交时间 */
export function submitStaffApplication(
  type: StaffApplicationType,
  request: StaffSubmitRequest,
): Promise<StaffSubmitReceipt> {
  return postData(base(type), request)
}

/** 预计审批路径与时长。契约第 34 行：只读，不保留名额，提交时重新解析 */
export function previewStaffApplication(
  type: StaffApplicationType,
  request: StaffPreviewRequest,
): Promise<StaffPreviewResult> {
  return postData(`${base(type)}/preview`, request)
}

/** 本人申请。契约第 35 行：`page=1&size=20` */
export function getMyStaffApplications(
  type: StaffApplicationType,
  query: StaffPageQuery,
): Promise<PageResult<StaffSummary>> {
  return getData(base(type), { params: query })
}

/** 待我处理。契约第 36 行：本人**实际分配**的任务，需要 `leave.decide` */
export function getStaffTodoTasks(
  type: StaffApplicationType,
  query: StaffPageQuery,
): Promise<PageResult<StaffTodoItem>> {
  return getData(`${base(type)}/todo`, { params: query })
}

/** 我已审批。契约第 37 行：本人已同意或驳回的记录，不含撤回 */
export function getStaffDoneTasks(
  type: StaffApplicationType,
  query: StaffPageQuery,
): Promise<PageResult<StaffDoneItem>> {
  return getData(`${base(type)}/done`, { params: query })
}

/** 详情。契约第 38 行：含摘要、专属字段、历史与**服务端给出的可执行动作** */
export function getStaffApplicationDetail(
  type: StaffApplicationType,
  applicationId: string,
): Promise<StaffDetail> {
  return getData(`${base(type)}/${applicationId}`)
}

/** 办理。契约第 39、100 行：`{action: APPROVE|REJECT, comment}`，已办理过返回 409 */
export function completeStaffTask(
  type: StaffApplicationType,
  taskId: string,
  request: { action: 'APPROVE' | 'REJECT'; comment?: string },
): Promise<null> {
  return postData(`${base(type)}/tasks/${taskId}/complete`, request)
}

/** 撤回。契约第 40 行：本人申请 + `leave.withdraw`，空请求体 */
export function withdrawStaffApplication(
  type: StaffApplicationType,
  applicationId: string,
): Promise<null> {
  return postData(`${base(type)}/${applicationId}/withdraw`, {})
}
