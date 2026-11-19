import type {
  ChangePasswordRequest,
  CurrentUser,
  EmployeeProfile,
  LoginRequest,
  LoginResult,
} from '../types/auth'
import { authGetData, authPostData } from './http'

export function login(request: LoginRequest): Promise<LoginResult> {
  return authPostData('/v1/auth/login', request)
}

export function refresh(): Promise<LoginResult> {
  return withCrossTabRefreshLock(() => authPostData('/v1/auth/refresh'))
}

export function getCurrentUser(token: string): Promise<CurrentUser> {
  return authGetData('/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } })
}

/**
 * 读取本人在组织里的资料。
 *
 * 走 `authHttp`（认证客户端）并**显式带上 Bearer**：该客户端的请求拦截器不挂令牌
 * —— 它为 `/auth/login`、`/auth/refresh`、`/auth/logout` 服务，那三个端点必须不带 Bearer。
 * `getCurrentUser` 采用同样写法。
 */
export function getProfile(token: string): Promise<EmployeeProfile> {
  return authGetData('/v1/auth/profile', { headers: { Authorization: `Bearer ${token}` } })
}

/**
 * 修改本人密码。
 *
 * 服务端在同一事务里更新密码摘要并**撤销该账号的全部会话**，同时清除 Refresh Cookie。
 * 因此调用方在成功后必须丢弃本机 Access Token 并要求重新登录；
 * 也正因如此这里不能用带自动重试的 `http` 客户端：重放一次改密请求没有意义。
 */
export function changePassword(token: string, request: ChangePasswordRequest): Promise<void> {
  return authPostData('/v1/auth/password', request, { headers: { Authorization: `Bearer ${token}` } })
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
  return authPostData('/v1/auth/logout')
}

// 后端刷新凭证会在每次 refresh 后轮换。Web Locks 可避免同一浏览器的多个标签页
// 同时提交旧 Cookie；不支持该 API 的浏览器仍由当前标签页内的 single-flight 兜底。
function withCrossTabRefreshLock<T>(operation: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks) return operation()
  return navigator.locks.request('oa-auth-refresh', operation)
}
