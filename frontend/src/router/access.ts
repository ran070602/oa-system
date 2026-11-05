import type { UserRole } from '../types/auth'

export interface RouteAccess {
  requiresAuth?: boolean
  roles?: UserRole[]
}

export function resolveRouteAccess(access: RouteAccess, authenticated: boolean, roles: UserRole[]) {
  if (access.requiresAuth && !authenticated) return 'login'
  if (access.roles?.length && !access.roles.some((role) => roles.includes(role))) return 'forbidden'
  return 'allow'
}
