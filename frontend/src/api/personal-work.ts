import type { PageResult } from '../types/api'
import type {
  NewSchedule,
  Schedule,
  ScheduleDeadline,
  ScheduleEdit,
  ScheduleWindow,
  TodoItem,
  TodoQuery,
} from '../types/personal-work'
import { getData, postData, putData } from './http'

/**
 * 我的待办与我的日程接口（契约：`docs/api/work-collaboration-v1.md`）。
 *
 * 待办是**只读聚合**：协作待办与审批待办实时读取各自来源，处理操作仍要回到原业务接口。
 * 日程窗口左闭右开、最长 93 天，时间字段必须带 `+08:00` 偏移。
 */

/** 我的待办：`ALL` / `WORK` / `APPROVAL`；无审批权限时审批范围为空 */
export function getMyTodos(query: TodoQuery = {}): Promise<PageResult<TodoItem>> {
  return getData('/v1/my-todos', { params: query })
}

/** 日历窗口内的未取消日程：与本人在窗口内有交集的都会返回 */
export function getSchedules(window: ScheduleWindow, page = 1, size = 100): Promise<PageResult<Schedule>> {
  return getData('/v1/schedules', { params: { ...window, page, size } })
}

/** 任务截止日标记：与日程分开请求，各自分页 */
export function getTaskDeadlines(window: ScheduleWindow, page = 1, size = 100): Promise<PageResult<ScheduleDeadline>> {
  return getData('/v1/schedules/task-deadlines', { params: { ...window, page, size } })
}

/** 日程详情：已取消的日程仍然可读 */
export function getSchedule(id: string): Promise<Schedule> {
  return getData(`/v1/schedules/${id}`)
}

export function createSchedule(body: NewSchedule): Promise<Schedule> {
  return postData('/v1/schedules', body)
}

/** 修改日程：带上最新 `revision`，版本过期返回 409 */
export function updateSchedule(id: string, body: ScheduleEdit): Promise<Schedule> {
  return putData(`/v1/schedules/${id}`, body)
}

/** 取消日程：保留记录，从日历移除；同样要带最新 `revision` */
export function cancelSchedule(id: string, revision: number): Promise<Schedule> {
  return postData(`/v1/schedules/${id}/cancel`, { revision })
}
