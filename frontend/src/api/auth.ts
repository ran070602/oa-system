import type { CurrentUser, LoginRequest, LoginResult } from '../types/auth'
import { runtime } from '../utils/runtime'
import { getData, postData } from './http'
import { mockLogin, mockMe } from '../mocks/auth'

export function login(request: LoginRequest): Promise<LoginResult> {
  return runtime.apiMode === 'mock' ? mockLogin(request) : postData('/v1/auth/login', request)
}

export function getCurrentUser(token: string): Promise<CurrentUser> {
  return runtime.apiMode === 'mock' ? mockMe(token) : getData('/v1/auth/me')
}
