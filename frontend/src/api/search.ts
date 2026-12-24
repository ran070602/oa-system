/**
 * 全局搜索接口（`docs/api/global-search-v1.md`）。
 *
 * `GET /v1/search?q=&type=&page=&size=`：服务端从会话确定员工与账号，
 * 只返回该员工有权看到的结果；`type` 省略即全部类型。
 * `q` 必须去掉首尾空白且不超过 80 字，`size` 上限 50 —— 都由 `utils/search.ts` 归一化后再传。
 */
import { getData } from './http'
import type { GlobalSearchQuery, GlobalSearchResult } from '../types/search'

export function globalSearch(query: GlobalSearchQuery): Promise<GlobalSearchResult> {
  return getData<GlobalSearchResult>('/v1/search', {
    params: {
      q: query.q,
      // undefined 的 type 不会被 axios 序列化，正好符合「省略即全部」
      type: query.type,
      page: query.page,
      size: query.size,
    },
  })
}
