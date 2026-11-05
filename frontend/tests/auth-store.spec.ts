import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { CurrentUser } from '../src/types/auth'

const { login, getCurrentUser } = vi.hoisted(() => ({ login: vi.fn(), getCurrentUser: vi.fn() }))
vi.mock('../src/api/auth', () => ({ login, getCurrentUser }))

import { useAuthStore } from '../src/stores/auth'

const employee: CurrentUser = {
  userId: 3, employeeId: 3, employeeNo: 'E003', name: '技术部员工',
  departmentCode: 'TECH', departmentName: '技术部', positionName: 'Java 工程师',
  roles: ['EMPLOYEE'], permissions: ['leave:apply'],
}

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    login.mockReset()
    getCurrentUser.mockReset()
  })

  it('登录后保存 token 和服务端返回的员工身份', async () => {
    login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 1800 })
    getCurrentUser.mockResolvedValue(employee)
    const store = useAuthStore()
    await store.login({ loginName: 'demo.engineer', password: 'input-only' })
    expect(store.isAuthenticated).toBe(true)
    expect(store.currentUser?.employeeNo).toBe('E003')
  })

  it('当前用户接口失败时清空认证状态', async () => {
    login.mockResolvedValue({ accessToken: 'invalid-token', tokenType: 'Bearer', expiresIn: 1800 })
    getCurrentUser.mockRejectedValue(new Error('Token 无效'))
    const store = useAuthStore()
    await expect(store.login({ loginName: 'demo.engineer', password: 'wrong' })).rejects.toThrow('Token 无效')
    expect(store.token).toBeNull()
    expect(store.currentUser).toBeNull()
  })

  it('退出或过期后清除内存状态', async () => {
    login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 1800 })
    getCurrentUser.mockResolvedValue(employee)
    const store = useAuthStore()
    await store.login({ loginName: 'demo.engineer', password: 'input-only' })
    store.expireSession()
    expect(store.isAuthenticated).toBe(false)
  })
})
