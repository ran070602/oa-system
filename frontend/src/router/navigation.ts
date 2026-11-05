import { House, Stamp, User, OfficeBuilding } from '@element-plus/icons-vue'
import type { Component } from 'vue'
import type { UserRole } from '../types/auth'

export interface NavigationItem {
  label: string
  path: string
  icon: Component
  roles?: UserRole[]
  children?: NavigationItem[]
}

const navigation: NavigationItem[] = [
  { label: '工作台', path: '/dashboard', icon: House },
  { label: '审批中心', path: '/approvals', icon: Stamp, children: [
    { label: '我的申请', path: '/approvals/mine', icon: Stamp },
    { label: '我的待办', path: '/approvals/todo', icon: Stamp },
    { label: '我的已办', path: '/approvals/done', icon: Stamp },
  ] },
  { label: '组织架构', path: '/organization', icon: OfficeBuilding, roles: ['SYSTEM_ADMIN'], children: [
    { label: '部门管理', path: '/organization/departments', icon: OfficeBuilding, roles: ['SYSTEM_ADMIN'] },
    { label: '员工管理', path: '/organization/employees', icon: User, roles: ['SYSTEM_ADMIN'] },
  ] },
  { label: '个人中心', path: '/profile', icon: User },
]

export function visibleNavigation(roles: UserRole[]) {
  return navigation
    .filter((item) => allowed(item, roles))
    .map((item) => ({ ...item, children: item.children?.filter((child) => allowed(child, roles)) }))
}

function allowed(item: NavigationItem, roles: UserRole[]) {
  return !item.roles?.length || item.roles.some((role) => roles.includes(role))
}
