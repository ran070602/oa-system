import { createRouter, createWebHistory } from 'vue-router'
import type { Pinia } from 'pinia'
import { useAuthStore } from '../stores/auth'
import { resolveRouteAccess } from './access'
import LoginView from '../views/auth/LoginView.vue'
import AppLayout from '../layouts/AppLayout.vue'

export function createAppRouter(pinia: Pinia) {
  const router = createRouter({
    history: createWebHistory(),
    routes: [
      { path: '/', redirect: '/dashboard' },
      { path: '/login', name: 'login', component: LoginView, meta: { title: '员工登录' } },
      { path: '/auth/recovery', name: 'auth-recovery', component: () => import('../views/auth/AuthRecoveryView.vue'), meta: { title: '恢复登录状态' } },
      {
        path: '/', component: AppLayout, meta: { requiresAuth: true }, children: [
          { path: 'dashboard', name: 'dashboard', component: () => import('../views/dashboard/DashboardView.vue'), meta: { title: '我的工作台', requiresAuth: true } },
          // 审批中心三个工作台是**真实路由**，页面内用页签切换，共用同一个列表/详情组件
          // 审批中心的组根路径：侧栏条目指向 /approvals，由这里重定向到默认工作台。
          // 这样 /approvals/mine、/approvals/done 也能命中侧栏选中态（导航高亮不再消失）。
          { path: 'approvals', redirect: '/approvals/todo' },
          { path: 'approvals/todo', name: 'approval-todo', component: () => import('../views/approval/ApprovalCenterView.vue'), meta: { title: '待我审批', requiresAuth: true } },
          { path: 'approvals/mine', name: 'approval-mine', component: () => import('../views/approval/ApprovalCenterView.vue'), meta: { title: '我的申请', requiresAuth: true } },
          { path: 'approvals/done', name: 'approval-done', component: () => import('../views/approval/ApprovalCenterView.vue'), meta: { title: '我已审批', requiresAuth: true } },
          // 发起申请：入口页 + 按业务类型分开的空壳页（未开发的业务只给入口与说明，不伪造功能）
          { path: 'apply', name: 'apply', component: () => import('../views/apply/ApplyCenterView.vue'), meta: { title: '发起申请', requiresAuth: true } },
          // 请假是 V1 第一个接入真实接口的申请类型，走独立页面；其余类型仍走空壳页。
          // 静态段声明在 `apply/:type` 之前，语义更清楚（vue-router 也会优先匹配静态段）。
          { path: 'apply/leave', name: 'apply-leave', component: () => import('../views/apply/LeaveApplyView.vue'), meta: { title: '请假申请', requiresAuth: true } },
          // 出差与差旅报销已接通后端 `modules/travel` 的真实端点，同样走独立页面；其余类型仍是空壳页。
          // 静态段声明在 `apply/:type` 之前，语义更清楚（vue-router 也会优先匹配静态段）。
          { path: 'apply/business-trip', name: 'apply-business-trip', component: () => import('../views/apply/TripApplyView.vue'), meta: { title: '出差申请', requiresAuth: true } },
          { path: 'apply/travel-expense', name: 'apply-travel-expense', component: () => import('../views/apply/TravelExpenseApplyView.vue'), meta: { title: '差旅报销', requiresAuth: true } },
          // 加班、转正、离职已接通 `/api/v1/staff-applications/{type}` 的提交与预计路径，同样走独立页面。
          // 静态段声明在 `apply/:type` 之前，语义更清楚（vue-router 也会优先匹配静态段）。
          { path: 'apply/overtime', name: 'apply-overtime', component: () => import('../views/apply/OvertimeApplyView.vue'), meta: { title: '加班申请', requiresAuth: true } },
          { path: 'apply/regularization', name: 'apply-regularization', component: () => import('../views/apply/RegularizationApplyView.vue'), meta: { title: '转正申请', requiresAuth: true } },
          { path: 'apply/resignation', name: 'apply-resignation', component: () => import('../views/apply/ResignationApplyView.vue'), meta: { title: '离职申请', requiresAuth: true } },
          // 费用报销已接通 `/api/v1/expense-applications` 的提交与预计路径（与差旅报销是两个端点），同样走独立页面。
          // 静态段声明在 `apply/:type` 之前，语义更清楚（vue-router 也会优先匹配静态段）。
          { path: 'apply/expense', name: 'apply-expense', component: () => import('../views/apply/ExpenseApplyView.vue'), meta: { title: '费用报销申请', requiresAuth: true } },
          { path: 'apply/:type', name: 'apply-type', component: () => import('../views/apply/ApplyStubView.vue'), meta: { title: '发起申请', requiresAuth: true } },
          { path: 'contacts', name: 'contacts', component: () => import('../views/contacts/ContactsView.vue'), meta: { title: '组织通讯录', requiresAuth: true } },
          // 任务协同：组根路径重定向到默认子模块，这样四个子路由都能命中侧栏选中态
          { path: 'collab', redirect: '/collab/reports' },
          { path: 'collab/reports', name: 'collab-reports', component: () => import('../views/collaboration/DailyReportsView.vue'), meta: { title: '工作日报', requiresAuth: true } },
          { path: 'collab/tasks', name: 'collab-tasks', component: () => import('../views/collaboration/WorkTasksView.vue'), meta: { title: '协作任务', requiresAuth: true } },
          { path: 'collab/todos', name: 'collab-todos', component: () => import('../views/collaboration/TodosView.vue'), meta: { title: '我的待办', requiresAuth: true } },
          { path: 'collab/schedules', name: 'collab-schedules', component: () => import('../views/collaboration/SchedulesView.vue'), meta: { title: '我的日程', requiresAuth: true } },
          // 全局搜索结果页：关键词/类型/页码都在 query 上（顶栏搜索框负责发起）
          { path: 'search', name: 'search', component: () => import('../views/search/SearchResultsView.vue'), meta: { title: '搜索结果', requiresAuth: true } },
          // 通知中心：站内通知与待办、即时通讯相互独立（契约 notification-center-v1.md）
          { path: 'notifications', name: 'notifications', component: () => import('../views/notifications/NotificationCenterView.vue'), meta: { title: '通知中心', requiresAuth: true } },
          // 即时通讯：会话 id 可选，深链 /im/<会话id> 与列表页 /im 共用一个组件
          { path: 'im/:conversationId?', name: 'im', component: () => import('../views/im/ImView.vue'), meta: { title: '即时通讯', requiresAuth: true } },
          { path: 'organization/departments', component: () => import('../views/organization/DepartmentView.vue'), meta: { title: '部门管理', requiresAuth: true, roles: ['SYSTEM_ADMIN'] } },
          { path: 'organization/employees', component: () => import('../views/organization/EmployeeView.vue'), meta: { title: '员工管理', requiresAuth: true, roles: ['SYSTEM_ADMIN'] } },
          { path: 'profile', name: 'profile', component: () => import('../views/profile/ProfileView.vue'), meta: { title: '个人中心', requiresAuth: true } },
        ],
      },
      { path: '/403', component: () => import('../views/error/ForbiddenView.vue'), meta: { title: '无权访问' } },
      { path: '/:pathMatch(.*)*', component: () => import('../views/error/NotFoundView.vue'), meta: { title: '页面不存在' } },
    ],
  })

  router.beforeEach(async (to) => {
    const auth = useAuthStore(pinia)
    const restoreResult = await auth.ensureInitialized()
    if (restoreResult === 'error' && to.name !== 'auth-recovery') {
      return { name: 'auth-recovery', query: { redirect: to.fullPath } }
    }
    if (to.name === 'auth-recovery') {
      if (restoreResult === 'authenticated') return redirectTarget(to.query.redirect)
      if (restoreResult === 'anonymous') return { name: 'login', query: { redirect: to.query.redirect } }
      return
    }
    if (to.name === 'login' && auth.isAuthenticated) return '/dashboard'
    const decision = resolveRouteAccess(to.meta, auth.isAuthenticated, auth.currentUser?.roles ?? [])
    if (decision === 'login') return { path: '/login', query: { redirect: to.fullPath } }
    if (decision === 'forbidden') return '/403'
  })

  router.afterEach((to) => {
    document.title = `${String(to.meta.title ?? '协同办公')} · 协同办公`
  })
  return router
}

function redirectTarget(value: unknown) {
  return typeof value === 'string' && value.startsWith('/') ? value : '/dashboard'
}
