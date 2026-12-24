import {
  ApartmentOutlined,
  AuditOutlined,
  CalendarOutlined,
  CarryOutOutlined,
  CommentOutlined,
  FileTextOutlined,
  FormOutlined,
  HomeOutlined,
  NotificationOutlined,
  ProjectOutlined,
  TeamOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons-vue'
import type { Component } from 'vue'
import type { UserRole } from '../types/auth'

export interface NavigationItem {
  label: string
  /** 未开发入口没有真实路由，`path` 为空串 */
  path: string
  icon: Component
  roles?: UserRole[]
  children?: NavigationItem[]
  /**
   * 尚未实现的入口：侧栏照常显示（让人知道产品会有什么），
   * 但点击**不跳转**，并在条目右侧显示「待开放」小标。
   */
  soon?: boolean
  /**
   * 需要显示实时数量的入口。目前两种：即时通讯未读总数（`im-unread`）与
   * 通知中心未读数（`notification-unread`），都由 `AppLayout` 从对应 store 取值渲染成角标；
   * 导航表本身不持有数据。
   */
  badge?: 'im-unread' | 'notification-unread'
}

export interface NavigationGroup {
  key: string
  /** 分组标题（工作台 / 协同办公 / 系统管理 / 个人） */
  title: string
  items: NavigationItem[]
}

/**
 * 左侧导航。
 *
 * 排版参考设计稿：**分组标题 + 条目**的结构，比原来的一条平铺列表更好扫读。
 *
 * - 「审批中心」不做二级菜单：三个工作台在页面内用页签切换，但**仍然是真实路由**
 *   （/approvals/todo、/approvals/mine、/approvals/done）。导航条目指向**组的根路径**
 *   `/approvals`（路由里重定向到默认页）：这样切到「我的申请 / 我已审批」时，
 *   条目仍然命中选中态 —— 以前写死 `/approvals/todo`，切页签后侧栏高亮会整个消失；
 * - 「发起申请」保留在「协同办公」组 —— 它是请假/出差/报销的唯一创建入口，
 *   参考稿里没有这一项，但去掉会让用户无处发起申请；
 * - 「组织架构」是**管理入口**，仅 SYSTEM_ADMIN 可见，单独归入「系统管理」组；
 * - 「任务协同」是含四个子模块的子菜单（工作日报 / 协作任务 / 我的待办 / 我的日程）；
 * - 「通知中心」已上线（`/notifications`），未读数走 `notification-unread` 角标；
 * - 图标统一使用 @ant-design/icons-vue（外壳已迁移到 Ant Design Vue）。
 */
const navigationGroups: NavigationGroup[] = [
  {
    key: 'workspace',
    title: '工作台',
    items: [{ label: '我的工作台', path: '/dashboard', icon: HomeOutlined }],
  },
  {
    key: 'collaboration',
    title: '协同办公',
    items: [
      {
        label: '任务协同',
        path: '/collab',
        icon: ProjectOutlined,
        children: [
          { label: '工作日报', path: '/collab/reports', icon: FileTextOutlined },
          { label: '协作任务', path: '/collab/tasks', icon: CarryOutOutlined },
          { label: '我的待办', path: '/collab/todos', icon: UnorderedListOutlined },
          { label: '我的日程', path: '/collab/schedules', icon: CalendarOutlined },
        ],
      },
      { label: '审批中心', path: '/approvals', icon: AuditOutlined },
      { label: '发起申请', path: '/apply', icon: FormOutlined },
      { label: '组织通讯录', path: '/contacts', icon: TeamOutlined },
      { label: '即时通讯', path: '/im', icon: CommentOutlined, badge: 'im-unread' },
      { label: '通知中心', path: '/notifications', icon: NotificationOutlined, badge: 'notification-unread' },
    ],
  },
  {
    key: 'system',
    title: '系统管理',
    items: [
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
    ],
  },
  {
    key: 'personal',
    title: '个人',
    items: [{ label: '个人中心', path: '/profile', icon: UserOutlined }],
  },
]

/** 按角色过滤后的分组导航；整组没有可见条目时该组整体隐藏（例如普通员工看不到「系统管理」） */
export function visibleNavigation(roles: UserRole[]): NavigationGroup[] {
  return navigationGroups
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => allowed(item, roles))
        .map((item) => ({ ...item, children: item.children?.filter((child) => allowed(child, roles)) })),
    }))
    .filter((group) => group.items.length > 0)
}

function allowed(item: NavigationItem, roles: UserRole[]) {
  return !item.roles?.length || item.roles.some((role) => roles.includes(role))
}
