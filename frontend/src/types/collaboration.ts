/**
 * 任务协同（日报 + 协作任务）的数据结构。
 *
 * 契约：`docs/api/work-collaboration-v1.md`，字段以后端
 * `CollaborationMapper.Report` / `CollaborationMapper.Task` 的真实返回为准：
 * - 业务 ID 一律是**十进制字符串**（后端 `CAST(id AS CHAR)`）；
 * - `reportDate` / `dueDate` 是 `YYYY-MM-DD`；
 * - `submittedAt` / `createdAt` 是**北京时间本地日期时间、不带偏移**（如 `2026-11-20T18:32:00`），
 *   所以前端只做展示裁剪，不要用 `new Date()` 再按浏览器时区还原；
 * - `completed` / `nextPlan` / `blockers` / `description` 允许为 null。
 */

/** 日报可见范围：本人 / 当前直属下属已提交的日报 */
export type DailyReportScope = 'MINE' | 'TEAM'

export interface DailyReport {
  id: string
  authorId: string
  authorName: string
  reportDate: string
  completed: string | null
  nextPlan: string | null
  blockers: string | null
  /** 草稿为 null */
  submittedAt: string | null
  /** 每次保存或提交加一；提交与保存都要带上它 */
  revision: number
}

export interface DailyReportQuery {
  scope?: DailyReportScope
  page?: number
  size?: number
}

/** 创建草稿：每人每天一份，可补写历史日期，不接受未来日期 */
export interface NewDailyReport {
  reportDate: string
  completed?: string
  nextPlan?: string
  blockers?: string
}

/** 保存草稿：三个内容字段省略表示清空 */
export interface DailyReportEdit {
  revision: number
  completed?: string | null
  nextPlan?: string | null
  blockers?: string | null
}

/** 协作任务状态；后端的非取消流转只有「负责人」能做，取消只有「发起人」能做 */
export type WorkTaskStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'

/** 任务可见范围：分配给我 / 我发起的 */
export type WorkTaskScope = 'ASSIGNED' | 'CREATED'

export interface WorkTask {
  id: string
  creatorId: string
  assigneeId: string
  assigneeName: string
  title: string
  description: string | null
  dueDate: string | null
  /** 后端返回字符串形式的状态，未知值不应导致页面崩溃 */
  status: string
  createdAt: string
}

export interface WorkTaskQuery {
  scope?: WorkTaskScope
  page?: number
  size?: number
}

/**
 * 可指派的负责人：本人 + 启用账号的在职直属下属。
 *
 * 后端创建任务时会校验 `e.id=me OR e.direct_manager_id=me`，选错直接 403，
 * 所以下拉候选必须来自这个只读接口，不能拿通讯录全量列表代替。
 */
export interface WorkTaskAssignee {
  id: string
  employeeNo?: string
  name: string
  departmentName?: string | null
}

export interface NewWorkTask {
  assigneeId: string
  title: string
  description?: string
  dueDate?: string | null
}
