import type { PageResult } from '../types/api'
import type {
  DailyReport,
  DailyReportEdit,
  DailyReportQuery,
  NewDailyReport,
  NewWorkTask,
  WorkTask,
  WorkTaskAssignee,
  WorkTaskQuery,
  WorkTaskStatus,
} from '../types/collaboration'
import { getData, postData, putData } from './http'

/**
 * 任务协同接口：日报 + 协作任务（契约：`docs/api/work-collaboration-v1.md`）。
 *
 * 与其它模块同口径：接口层不放演示数据，测试替身只存在于测试文件里。
 * 请求只带 Bearer（Origin / `X-OA-CSRF` 那套边界校验只作用于认证三个端点）。
 *
 * 契约要点：
 * - 列表统一 `page`（默认 1）+ `size`（默认 20，上限 100）；
 * - 日报每人每天一份，重复创建返回 409；
 * - 保存 / 提交日报、修改 / 取消日程都要带上最新 `revision`，旧版本由服务端判 409；
 * - 任务状态流转：负责人推进、发起人取消，非法流转返回 409、越权返回 403。
 */

/** 日报列表：`MINE` 查本人（含草稿），`TEAM` 查当前直属下属**已提交**的日报 */
export function getDailyReports(query: DailyReportQuery = {}): Promise<PageResult<DailyReport>> {
  return getData('/v1/daily-reports', { params: query })
}

export function getDailyReport(id: string): Promise<DailyReport> {
  return getData(`/v1/daily-reports/${id}`)
}

/** 创建草稿：可补写历史日期，不接受未来日期 */
export function createDailyReport(body: NewDailyReport): Promise<DailyReport> {
  return postData('/v1/daily-reports', body)
}

/** 保存草稿：内容字段省略表示清空 */
export function updateDailyReport(id: string, body: DailyReportEdit): Promise<DailyReport> {
  return putData(`/v1/daily-reports/${id}`, body)
}

/** 提交日报：以最新 `revision` 为准，提交后只读 */
export function submitDailyReport(id: string, revision: number): Promise<DailyReport> {
  return postData(`/v1/daily-reports/${id}/submit`, { revision })
}

/** 协作任务列表：`ASSIGNED` 分配给我，`CREATED` 我发起的 */
export function getWorkTasks(query: WorkTaskQuery = {}): Promise<PageResult<WorkTask>> {
  return getData('/v1/work-tasks', { params: query })
}

export function getWorkTask(id: string): Promise<WorkTask> {
  return getData(`/v1/work-tasks/${id}`)
}

export function createWorkTask(body: NewWorkTask): Promise<WorkTask> {
  // 后端 `assigneeId` 是数值主键（`@Positive Long`），页面里主键统一按字符串流转
  return postData('/v1/work-tasks', { ...body, assigneeId: Number(body.assigneeId) })
}

export function changeWorkTaskStatus(id: string, status: WorkTaskStatus): Promise<WorkTask> {
  return postData(`/v1/work-tasks/${id}/status`, { status })
}

/**
 * 可指派的负责人：本人 + 启用账号的在职直属下属。
 *
 * 后端创建任务时以 `e.id=me OR e.direct_manager_id=me` 校验，选错直接 403，
 * 所以候选必须来自这个只读接口，不能拿通讯录全量列表代替。
 * 接口返回前会先按「本人」排在第一位。
 */
export function getWorkTaskAssignees(): Promise<WorkTaskAssignee[]> {
  return getData('/v1/work-tasks/assignees')
}
