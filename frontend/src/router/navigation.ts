import {
  ApartmentOutlined,
  AuditOutlined,
  FormOutlined,
  HomeOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons-vue'
import type { Component } from 'vue'
import type { UserRole } from '../types/auth'

export interface NavigationItem {
  label: string
  path: string
  icon: Component
  roles?: UserRole[]
  children?: NavigationItem[]
}

/**
 * 左侧导航（V1 设计稿的五项一级导航）。
 *
 * - 审批中心不再做成二级菜单：三个工作台在页面内用页签切换，但**仍然是真实路由**
 *   （/approvals/todo、/approvals/mine、/approvals/done），导航只指向上面的默认页。
 * - 「组织架构」是**管理入口**，仅 SYSTEM_ADMIN 可见（普通员工不显示，见任务书第三节）。
 * - 图标统一使用 @ant-design/icons-vue（外壳已迁移到 Ant Design Vue）。
 */
const navigation: NavigationItem[] = [
  { label: '工作台', path: '/dashboard', icon: HomeOutlined },
  { label: '审批中心', path: '/approvals/todo', icon: AuditOutlined },
  { label: '发起申请', path: '/apply', icon: FormOutlined },
  { label: '组织通讯录', path: '/contacts', icon: TeamOutlined },
  {
    label: '组织架构',
    path: '/organization',
    icon: ApartmentOutlined,
    roles: ['SYSTEM_ADMIN'],
    children: [
      { label: '部门管理', path: '/organization/departments', icon: ApartmentOutlined, roles: ['SYSTEM_ADMIN'] },
      { label: '员工管理', path: '/organization/employees', icon: UserOutlined, roles: ['SYSTEM_ADMIN'] },
    ],
  },
  { label: '个人中心', path: '/profile', icon: UserOutlined },
]

export function visibleNavigation(roles: UserRole[]) {
  return navigation
    .filter((item) => allowed(item, roles))
    .map((item) => ({ ...item, children: item.children?.filter((child) => allowed(child, roles)) }))
}

function allowed(item: NavigationItem, roles: UserRole[]) {
  return !item.roles?.length || item.roles.some((role) => roles.includes(role))
}
