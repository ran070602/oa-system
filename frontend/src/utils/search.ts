/**
 * 全局搜索的展示与跳转规则（纯函数，便于单测）。
 *
 * 契约（`docs/api/global-search-v1.md`）：
 * - `q` 去掉首尾空白后必填、最长 80；
 * - 每页默认 20、上限 50（所以分页器不能给 100/页的选项）；
 * - **前端按类型跳到对应模块**，搜索本身不标记通知已读、不返回正文/联系方式。
 */
import type { GlobalSearchHit, GlobalSearchType } from '../types/search'

/** 契约上限：q 最长 80 字（超过后端判 400，前端先截断，不给用户报错） */
export const SEARCH_QUERY_MAX = 80
/** 契约默认与上限：每页 20，最大 50 */
export const SEARCH_PAGE_SIZE = 20
/** 顶栏下拉预览的条数（结果页才是完整列表） */
export const SEARCH_PREVIEW_SIZE = 8
/** 输入防抖：边打字边查，但不至于每敲一个字打一次接口 */
export const SEARCH_DEBOUNCE_MS = 300

export const SEARCH_TYPE_ORDER: GlobalSearchType[] = ['EMPLOYEE', 'WORK_TASK', 'SCHEDULE', 'NOTIFICATION']

export const SEARCH_TYPE_LABELS: Record<GlobalSearchType, string> = {
  EMPLOYEE: '员工',
  WORK_TASK: '任务',
  SCHEDULE: '日程',
  NOTIFICATION: '通知',
}

/** 归一化关键词：去首尾空白 + 截断到契约上限；其余空白原样保留（字面子串匹配） */
export function normalizeQuery(input: string): string {
  return input.trim().slice(0, SEARCH_QUERY_MAX)
}

/** 归一化后是否够发起一次搜索（空串不发请求，后端也会判 400） */
export function isSearchable(keyword: string): boolean {
  return normalizeQuery(keyword).length > 0
}

/** 列表键：契约要求 `type + id`（不同类型可能有相同 id） */
export function resultKey(hit: GlobalSearchHit): string {
  return `${hit.type}:${hit.id}`
}

/** 类型标签；后端将来新增类型时回退成「结果」，不让页面崩 */
export function typeLabelOf(type: GlobalSearchHit['type']): string {
  return SEARCH_TYPE_LABELS[type as GlobalSearchType] ?? '结果'
}

/** 类型 → 筛选值；未知类型返回 undefined（等于「全部」） */
export function typeOfFilter(value: GlobalSearchType | 'ALL'): GlobalSearchType | undefined {
  return value === 'ALL' ? undefined : value
}

export interface SearchTarget {
  path: string
  query?: Record<string, string>
}

/**
 * 结果对应的模块地址。契约要求「按类型跳到对应模块」：
 * - 员工 → 通讯录并选中该员工（`?employee=` 由通讯录页消费）；
 * - 任务 → 协作任务并打开该任务（复用既有的 `?task=` 深链）；
 * - 日程 / 通知 → 只能落到模块页（这两页当前没有按 id 定位的深链，
 *   通知也没有详情页，且契约明确搜索**不会**把通知标记已读）。
 * 未知类型返回 null，调用方据此不渲染跳转。
 */
export function searchTarget(hit: GlobalSearchHit): SearchTarget | null {
  switch (hit.type) {
    case 'EMPLOYEE':
      return { path: '/contacts', query: { employee: hit.id } }
    case 'WORK_TASK':
      return { path: '/collab/tasks', query: { task: hit.id } }
    case 'SCHEDULE':
      return { path: '/collab/schedules' }
    case 'NOTIFICATION':
      return { path: '/notifications' }
    default:
      return null
  }
}
