/**
 * 全局搜索（`docs/api/global-search-v1.md`）的响应类型。
 *
 * 契约要点：
 * - `id` 是**字符串**；列表键必须用 `type + id`（不同类型可能有相同 id）；
 * - `subtitle` 可能为 `null`（通知就是 null），页面要能接受；
 * - 结果只含这四个类型；未知类型不应让页面崩溃（后端将来可能新增）。
 */
export type GlobalSearchType = 'EMPLOYEE' | 'WORK_TASK' | 'SCHEDULE' | 'NOTIFICATION'

export interface GlobalSearchHit {
  type: GlobalSearchType | string
  id: string
  title: string
  subtitle: string | null
}

export interface GlobalSearchQuery {
  /** 去掉首尾空白后必填，最长 80（超长会被后端判 400，前端先截断） */
  q: string
  /** 省略表示全部类型；契约只允许指定一个 */
  type?: GlobalSearchType
  /** 从 1 开始，默认 1 */
  page?: number
  /** 默认 20，上限 50 */
  size?: number
}

export interface GlobalSearchResult {
  page: number
  size: number
  total: number
  records: GlobalSearchHit[]
}
