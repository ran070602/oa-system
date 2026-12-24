import { describe, expect, it } from 'vitest'
import type { GlobalSearchHit } from '../src/types/search'
import {
  SEARCH_PAGE_SIZE,
  SEARCH_QUERY_MAX,
  isSearchable,
  normalizeQuery,
  resultKey,
  searchTarget,
  typeLabelOf,
  typeOfFilter,
} from '../src/utils/search'

function hit(overrides: Partial<GlobalSearchHit> & { type: string; id: string }): GlobalSearchHit {
  return { title: '标题', subtitle: null, ...overrides }
}

describe('全局搜索 · 关键词归一化', () => {
  it('去掉首尾空白（契约：trim 后必填）', () => {
    expect(normalizeQuery('  张三 ')).toBe('张三')
  })

  it('中间空白保留：契约是字面子串匹配，不是分词', () => {
    expect(normalizeQuery(' 检查 报告 ')).toBe('检查 报告')
  })

  it('超过 80 字先截断，避免把后端 400 暴露给用户', () => {
    const long = '阿'.repeat(SEARCH_QUERY_MAX + 40)
    expect(normalizeQuery(long)).toHaveLength(SEARCH_QUERY_MAX)
  })

  it('空串 / 全空白不可搜（不发请求）', () => {
    expect(isSearchable('')).toBe(false)
    expect(isSearchable('   ')).toBe(false)
    expect(isSearchable(' a ')).toBe(true)
  })
})

describe('全局搜索 · 列表键与类型文案', () => {
  it('列表键是 type + id（不同类型可能有相同 id）', () => {
    expect(resultKey(hit({ type: 'EMPLOYEE', id: '1' }))).toBe('EMPLOYEE:1')
    expect(resultKey(hit({ type: 'SCHEDULE', id: '1' }))).toBe('SCHEDULE:1')
  })

  it('四个契约类型有中文标签', () => {
    expect(typeLabelOf('EMPLOYEE')).toBe('员工')
    expect(typeLabelOf('WORK_TASK')).toBe('任务')
    expect(typeLabelOf('SCHEDULE')).toBe('日程')
    expect(typeLabelOf('NOTIFICATION')).toBe('通知')
  })

  it('未知类型回退成「结果」，不让页面崩', () => {
    expect(typeLabelOf('APPROVAL')).toBe('结果')
  })

  it('筛选值 ALL 映射为 undefined（契约：省略 type 即全部）', () => {
    expect(typeOfFilter('ALL')).toBeUndefined()
    expect(typeOfFilter('WORK_TASK')).toBe('WORK_TASK')
  })

  it('每页 20 条（契约上限 50，所以不能给 100/页）', () => {
    expect(SEARCH_PAGE_SIZE).toBeLessThanOrEqual(50)
    expect(SEARCH_PAGE_SIZE).toBe(20)
  })
})

describe('全局搜索 · 按类型跳转', () => {
  it('员工 → 通讯录并选中该员工', () => {
    expect(searchTarget(hit({ type: 'EMPLOYEE', id: '7' }))).toEqual({
      path: '/contacts',
      query: { employee: '7' },
    })
  })

  it('任务 → 协作任务并打开该任务（复用既有 ?task= 深链）', () => {
    expect(searchTarget(hit({ type: 'WORK_TASK', id: '12' }))).toEqual({
      path: '/collab/tasks',
      query: { task: '12' },
    })
  })

  it('日程 / 通知 → 只能到模块页（这两页没有按 id 的深链，且搜索不标记通知已读）', () => {
    expect(searchTarget(hit({ type: 'SCHEDULE', id: '31' }))).toEqual({ path: '/collab/schedules' })
    expect(searchTarget(hit({ type: 'NOTIFICATION', id: '11' }))).toEqual({ path: '/notifications' })
  })

  it('未知类型不给跳转目标，调用方据此不渲染入口', () => {
    expect(searchTarget(hit({ type: 'APPROVAL', id: '9' }))).toBeNull()
  })
})
