import type { CurrentUser, LoginRequest, LoginResult } from '../types/auth'
import { runtime } from '../utils/runtime'
import { authGetData, authPostData } from './http'
import { mockLogin, mockLogout, mockMe, mockRefresh } from '../mocks/auth'

export function login(request: LoginRequest): Promise<LoginResult> {
  return runtime.apiMode === 'mock'
    ? mockLogin(request)
    : authPostData('/v1/auth/login', request)
}

export function refresh(): Promise<LoginResult> {
  return runtime.apiMode === 'mock'
    ? mockRefresh()
    : withCrossTabRefreshLock(() => authPostData('/v1/auth/refresh'))
}

export function getCurrentUser(token: string): Promise<CurrentUser> {
  return runtime.apiMode === 'mock'
    ? mockMe(token)
    : authGetData('/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } })
}

/**
 * 退出登录。
 *
 * **不携带 `Authorization`。** 服务端 `EmployeeLoginController.logout` 只通过
 * `@CookieValue` 读取 HttpOnly 的 `oa_refresh` Cookie 来定位并撤销会话，完全不读认证主体，
 * 所以 Access Token 对退出没有任何作用；退出是否成功只取决于那个 Cookie。
 *
 * 带上它反而有真实风险：Access Token 只有 15 分钟，用户空闲一会儿它必然过期，
 * 而只要请求上挂了无法解析的 Bearer，资源服务器的过滤器就会在进入控制器之前直接 401 ——
 * 退出接口根本不会执行，用户也就永远退不出去。去掉之后，前端不再依赖服务端对
 * 认证端点放行 Bearer 的任何补丁。
 */
export function logout(): Promise<void> {
  if (runtime.apiMode === 'mock') return mockLogout()
  return authPostData('/v1/auth/logout')
}

// 后端刷新凭证会在每次 refresh 后轮换。Web Locks 可避免同一浏览器的多个标签页
// 同时提交旧 Cookie；不支持该 API 的浏览器仍由当前标签页内的 single-flight 兜底。
function withCrossTabRefreshLock<T>(operation: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks) return operation()
  return navigator.locks.request('oa-auth-refresh', operation)
}
