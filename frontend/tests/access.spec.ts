import { describe, expect, it } from 'vitest'
import { resolveRouteAccess } from '../src/router/access'
import { visibleNavigation } from '../src/router/navigation'

describe('route and navigation access', () => {
  it('未登录访问受保护页面时跳登录', () => {
    expect(resolveRouteAccess({ requiresAuth: true }, false, [])).toBe('login')
  })

  it('普通员工看不到组织管理入口且不能访问管理员路由', () => {
    expect(visibleNavigation(['EMPLOYEE']).some((item) => item.path === '/organization')).toBe(false)
    expect(resolveRouteAccess({ requiresAuth: true, roles: ['SYSTEM_ADMIN'] }, true, ['EMPLOYEE'])).toBe('forbidden')
  })

  it('管理员可以看到并访问组织管理', () => {
    expect(visibleNavigation(['SYSTEM_ADMIN']).some((item) => item.path === '/organization')).toBe(true)
    expect(resolveRouteAccess({ requiresAuth: true, roles: ['SYSTEM_ADMIN'] }, true, ['SYSTEM_ADMIN'])).toBe('allow')
  })
})
