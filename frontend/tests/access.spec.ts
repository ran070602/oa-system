import { describe, expect, it } from 'vitest'
import { resolveRouteAccess } from '../src/router/access'
import { visibleNavigation } from '../src/router/navigation'
import type { NavigationGroup } from '../src/router/navigation'

/** 导航已改为「分组」结构，断言前先扁平化取所有条目路径 */
function navPaths(groups: NavigationGroup[]): string[] {
  return groups.flatMap((group) => group.items.map((item) => item.path))
}

describe('route and navigation access', () => {
  it('未登录访问受保护页面时跳登录', () => {
    expect(resolveRouteAccess({ requiresAuth: true }, false, [])).toBe('login')
  })

  it('普通员工看不到组织管理入口且不能访问管理员路由', () => {
    expect(navPaths(visibleNavigation(['EMPLOYEE']))).not.toContain('/organization')
    expect(resolveRouteAccess({ requiresAuth: true, roles: ['SYSTEM_ADMIN'] }, true, ['EMPLOYEE'])).toBe('forbidden')
  })

  it('管理员可以看到并访问组织管理', () => {
    expect(navPaths(visibleNavigation(['SYSTEM_ADMIN']))).toContain('/organization')
    expect(resolveRouteAccess({ requiresAuth: true, roles: ['SYSTEM_ADMIN'] }, true, ['SYSTEM_ADMIN'])).toBe('allow')
  })
})
