import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import {
  ApiError,
  authHttp,
  authPostData,
  createHttpClient,
  onAccessTokenRefresh,
  onUnauthorized,
  setAccessToken,
} from '../src/api/http'
import { logout } from '../src/api/auth'
import { runtime } from '../src/utils/runtime'

function unauthorized(config: InternalAxiosRequestConfig) {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
    data: { code: 'UNAUTHENTICATED', message: '需要登录', data: null, traceId: 'trace-1' },
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config,
  })
}

describe('http auth handling', () => {
  beforeEach(() => {
    setAccessToken('expired-token')
    onUnauthorized(() => undefined)
  })

  it('认证客户端携带 Cookie', () => {
    expect(authHttp.defaults.withCredentials).toBe(true)
  })

  it('认证 POST 按后端契约添加 CSRF 请求头', async () => {
    const originalAdapter = authHttp.defaults.adapter
    authHttp.defaults.adapter = async (config) => {
      expect(config.headers['X-OA-CSRF']).toBe('1')
      return {
        data: { code: 'OK', message: '成功', data: undefined },
        status: 200, statusText: 'OK', headers: {}, config,
      }
    }

    try {
      await authPostData('/v1/auth/logout')
    } finally {
      authHttp.defaults.adapter = originalAdapter
    }
  })

  it('退出请求不携带 Authorization —— 退出只依赖 HttpOnly Cookie', async () => {
    // 即使内存里有 Access Token，也不应该挂到退出请求上：
    // 服务端 logout 只按 Cookie 撤销会话，而挂上过期的 Bearer 会让请求在认证过滤器处
    // 直接 401，退出接口根本执行不到。
    const originalMode = runtime.apiMode
    const originalAdapter = authHttp.defaults.adapter
    const seen: Array<string | undefined> = []
    runtime.apiMode = 'real'
    authHttp.defaults.adapter = async (config) => {
      seen.push(config.headers.Authorization as string | undefined)
      return {
        data: { code: 'OK', message: '成功', data: null },
        status: 200, statusText: 'OK', headers: {}, config,
      }
    }

    try {
      await logout()
    } finally {
      authHttp.defaults.adapter = originalAdapter
      runtime.apiMode = originalMode
    }

    expect(seen).toEqual([undefined])
  })

  it('两个并发 GET 401 共享一次 refresh 并各自最多重试一次', async () => {
    const client = createHttpClient()
    const refresh = vi.fn(async () => {
      await Promise.resolve()
      setAccessToken('renewed-token')
      return 'renewed-token'
    })
    onAccessTokenRefresh(refresh)
    let attempts = 0
    client.defaults.adapter = async (config) => {
      attempts += 1
      if (config.headers.Authorization !== 'Bearer renewed-token') throw unauthorized(config)
      return { data: { code: 'OK', message: '成功', data: 'ok' }, status: 200, statusText: 'OK', headers: {}, config }
    }

    const results = await Promise.all([client.get('/one'), client.get('/two')])

    expect(results.map((item) => item.data.data)).toEqual(['ok', 'ok'])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(attempts).toBe(4)
  })

  it('POST 遇到 401 时刷新登录状态，但不自动重放写请求', async () => {
    const client = createHttpClient()
    const refresh = vi.fn(async () => 'renewed-token')
    onAccessTokenRefresh(refresh)
    let attempts = 0
    client.defaults.adapter = async (config) => {
      attempts += 1
      throw unauthorized(config)
    }

    await expect(client.post('/write', { value: 1 })).rejects.toMatchObject({ code: 'AUTH_RETRY_REQUIRED' })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(attempts).toBe(1)
  })

  it('refresh 认证失败时通知应用清理登录态，网络错误则不通知', async () => {
    const client = createHttpClient()
    const unauthorizedCallback = vi.fn()
    onUnauthorized(unauthorizedCallback)
    client.defaults.adapter = async (config) => { throw unauthorized(config) }

    onAccessTokenRefresh(async () => { throw new ApiError('需要登录', 401, 'UNAUTHENTICATED') })
    await expect(client.get('/protected')).rejects.toThrow('需要登录')
    expect(unauthorizedCallback).toHaveBeenCalledOnce()

    unauthorizedCallback.mockClear()
    onAccessTokenRefresh(async () => { throw new ApiError('网络错误') })
    await expect(client.get('/protected')).rejects.toThrow('网络错误')
    expect(unauthorizedCallback).not.toHaveBeenCalled()
  })

  it('403 不触发 refresh', async () => {
    const client = createHttpClient()
    const refresh = vi.fn()
    onAccessTokenRefresh(refresh)
    client.defaults.adapter = async (config) => {
      const response = {
        data: { code: 'FORBIDDEN', message: '无权操作', data: null }, status: 403,
        statusText: 'Forbidden', headers: {}, config,
      }
      throw new AxiosError('Forbidden', 'ERR_BAD_REQUEST', config, undefined, response)
    }

    await expect(client.get('/admin')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
    expect(refresh).not.toHaveBeenCalled()
  })
})
