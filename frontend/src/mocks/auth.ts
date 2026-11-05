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

function delay() {
  return new Promise((resolve) => setTimeout(resolve, 120))
}
