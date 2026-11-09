import type { CurrentUser, LoginRequest, LoginResult } from '../types/auth'
import { runtime } from '../utils/runtime'
import { ApiError } from '../api/http'
import { mockUsers } from './accounts'

export async function mockLogin(request: LoginRequest): Promise<LoginResult> {
  await delay()
  const user = mockUsers[request.loginName]
  if (!runtime.demoPassword) throw new ApiError('本机未配置 VITE_DEMO_PASSWORD，无法使用演示认证')
  if (!user || request.password !== runtime.demoPassword) throw new ApiError('账号或密码错误', 401, 'UNAUTHENTICATED')
  return { accessToken: `mock:${user.employeeNo}:${crypto.randomUUID()}`, tokenType: 'Bearer', expiresIn: 1800 }
}

export async function mockMe(token: string): Promise<CurrentUser> {
  await delay()
  const employeeNo = token.split(':')[1]
  const user = Object.values(mockUsers).find((item) => item.employeeNo === employeeNo)
  if (!token.startsWith('mock:') || !user) throw new ApiError('演示登录已失效', 401, 'UNAUTHENTICATED')
  return structuredClone(user)
}

// 浏览器 Mock 无法创建 HttpOnly Cookie。刷新页面后的恢复流程按“没有会话”处理，
// 正式恢复能力由真实后端的 Refresh Cookie 验证。
export async function mockRefresh(): Promise<LoginResult> {
  await delay()
  throw new ApiError('演示登录已失效', 401, 'UNAUTHENTICATED')
}

export async function mockLogout(): Promise<void> {
  await delay()
}

function delay() {
  return new Promise((resolve) => setTimeout(resolve, 120))
}
