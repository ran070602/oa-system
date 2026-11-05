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
      {
        path: '/', component: AppLayout, meta: { requiresAuth: true }, children: [
          { path: 'dashboard', name: 'dashboard', component: () => import('../views/dashboard/DashboardView.vue'), meta: { title: '工作台', requiresAuth: true } },
          { path: 'approvals/mine', component: () => import('../views/approval/ApprovalPlaceholderView.vue'), meta: { title: '我的申请', requiresAuth: true } },
          { path: 'approvals/todo', component: () => import('../views/approval/ApprovalPlaceholderView.vue'), meta: { title: '我的待办', requiresAuth: true } },
          { path: 'approvals/done', component: () => import('../views/approval/ApprovalPlaceholderView.vue'), meta: { title: '我的已办', requiresAuth: true } },
          { path: 'organization/departments', component: () => import('../views/organization/DepartmentView.vue'), meta: { title: '部门管理', requiresAuth: true, roles: ['SYSTEM_ADMIN'] } },
          { path: 'organization/employees', component: () => import('../views/organization/EmployeeView.vue'), meta: { title: '员工管理', requiresAuth: true, roles: ['SYSTEM_ADMIN'] } },
          { path: 'profile', component: () => import('../views/profile/ProfileView.vue'), meta: { title: '个人中心', requiresAuth: true } },
        ],
      },
      { path: '/403', component: () => import('../views/error/ForbiddenView.vue'), meta: { title: '无权访问' } },
      { path: '/:pathMatch(.*)*', component: () => import('../views/error/NotFoundView.vue'), meta: { title: '页面不存在' } },
    ],
  })

  router.beforeEach((to) => {
    const auth = useAuthStore(pinia)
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
