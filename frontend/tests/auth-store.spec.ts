import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { CurrentUser } from '../src/types/auth'
import { ApiError } from '../src/api/http'

const authApi = vi.hoisted(() => ({
  login: vi.fn(), refresh: vi.fn(), getCurrentUser: vi.fn(), logout: vi.fn(),
}))
const { broadcastLogout } = vi.hoisted(() => ({ broadcastLogout: vi.fn() }))
vi.mock('../src/api/auth', () => authApi)
vi.mock('../src/utils/auth-sync', () => ({ broadcastLogout }))

import { useAuthStore } from '../src/stores/auth'

const employee: CurrentUser = {
  userId: 3, employeeId: 3, employeeNo: 'E003', name: '技术部员工',
  departmentCode: 'TECH', departmentName: '技术部', positionName: 'Java 工程师',
  roles: ['EMPLOYEE'], permissions: ['leave:apply'],
}

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(authApi).forEach((mock) => mock.mockReset())
    broadcastLogout.mockReset()
  })

  it('登录后只在内存保存 token，并从服务端获取员工身份', async () => {
    authApi.login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    const store = useAuthStore()

    await store.login({ loginName: 'demo.engineer', password: 'input-only' })

    expect(store.token).toBe('short-token')
    expect(store.currentUser).toEqual(employee)
    expect(store.status).toBe('authenticated')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('页面启动通过 refresh 和 me 恢复身份', async () => {
    authApi.refresh.mockResolvedValue({ accessToken: 'renewed-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    const store = useAuthStore()

    await expect(store.ensureInitialized()).resolves.toBe('authenticated')

    expect(authApi.refresh).toHaveBeenCalledTimes(1)
    expect(authApi.getCurrentUser).toHaveBeenCalledWith('renewed-token')
    expect(store.isAuthenticated).toBe(true)
  })

  it('并发初始化只执行一次 refresh', async () => {
    authApi.refresh.mockResolvedValue({ accessToken: 'renewed-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    const store = useAuthStore()

    const results = await Promise.all([store.ensureInitialized(), store.ensureInitialized()])

    expect(results).toEqual(['authenticated', 'authenticated'])
    expect(authApi.refresh).toHaveBeenCalledTimes(1)
  })

  it('refresh 返回 401 时按未登录处理', async () => {
    authApi.refresh.mockRejectedValue(new ApiError('需要登录', 401, 'UNAUTHENTICATED'))
    const store = useAuthStore()

    await expect(store.ensureInitialized()).resolves.toBe('anonymous')
    expect(store.status).toBe('anonymous')
    expect(store.currentUser).toBeNull()
  })

  it('refresh 网络失败时进入可重试错误状态，不冒充认证失效', async () => {
    authApi.refresh.mockRejectedValue(new ApiError('无法连接服务器'))
    const store = useAuthStore()

    await expect(store.ensureInitialized()).resolves.toBe('error')
    expect(store.status).toBe('error')
    expect(store.restoreError).toContain('无法连接服务器')
  })

  it('logout 成功后清理内存、广播给其他标签页，并返回 revoked', async () => {
    authApi.login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    authApi.logout.mockResolvedValue(undefined)
    const store = useAuthStore()
    await store.login({ loginName: 'demo.engineer', password: 'input-only' })

    await expect(store.logout()).resolves.toBe('revoked')

    expect(store.isAuthenticated).toBe(false)
    expect(store.token).toBeNull()
    expect(broadcastLogout).toHaveBeenCalledOnce()
  })

  it('logout 返回 401 时清理本机状态并广播，但结果只能是会话已失效而非退出成功', async () => {
    authApi.login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    authApi.logout.mockRejectedValue(new ApiError('需要登录', 401, 'UNAUTHENTICATED'))
    const store = useAuthStore()
    await store.login({ loginName: 'demo.engineer', password: 'input-only' })

    await expect(store.logout()).resolves.toBe('session-invalid')

    // 本机凭证已不可用，必须清理；但不能把它当成「服务端已撤销」。
    expect(store.isAuthenticated).toBe(false)
    expect(store.token).toBeNull()
    expect(broadcastLogout).toHaveBeenCalledOnce()
  })

  it('logout 网络失败时保留当前登录状态且不广播（撤销结果未知）', async () => {
    authApi.login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    authApi.logout.mockRejectedValue(new ApiError('无法连接服务器'))
    const store = useAuthStore()
    await store.login({ loginName: 'demo.engineer', password: 'input-only' })

    await expect(store.logout()).rejects.toThrow('无法连接服务器')

    expect(store.isAuthenticated).toBe(true)
    expect(store.token).toBe('short-token')
    expect(broadcastLogout).not.toHaveBeenCalled()
  })

  it('logout 遇到 5xx 时同样按撤销结果未知处理，保留登录态', async () => {
    authApi.login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    authApi.logout.mockRejectedValue(new ApiError('服务暂时不可用', 500, 'INTERNAL_ERROR'))
    const store = useAuthStore()
    await store.login({ loginName: 'demo.engineer', password: 'input-only' })

    await expect(store.logout()).rejects.toThrow('服务暂时不可用')

    expect(store.isAuthenticated).toBe(true)
    expect(broadcastLogout).not.toHaveBeenCalled()
  })

  it('logout 遇到 403（来源/CSRF 被拒）时不当成会话已失效，保留登录态', async () => {
    authApi.login.mockResolvedValue({ accessToken: 'short-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    authApi.logout.mockRejectedValue(new ApiError('无权操作', 403, 'FORBIDDEN'))
    const store = useAuthStore()
    await store.login({ loginName: 'demo.engineer', password: 'input-only' })

    await expect(store.logout()).rejects.toThrow('无权操作')

    // 403 说明请求在进入控制器之前就被拒了，退出接口根本没执行 —— 撤销结果未知。
    expect(store.isAuthenticated).toBe(true)
    expect(broadcastLogout).not.toHaveBeenCalled()
  })
})
