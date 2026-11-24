import { expect, type Page } from '@playwright/test'
import type { CurrentUser } from '../../../src/types/auth'

/**
 * 认证后端替身（只存在于测试文件里）。
 *
 * 前端不再有运行时 Mock 模式，浏览器用例登录时必须有人回答 `/api/v1/auth/*`。
 * 这里用 Playwright 的 `page.route()` 在网络层扮演认证后端：前端照常发真实 HTTP 请求，
 * 应答由测试给出，产品代码里没有任何 Mock 分支。
 *
 * 它**不验证真实鉴权**：假令牌真实后端不认。真实后端的登录、Cookie 与会话刷新回归
 * 见 `tests/real/README.md`。
 */

export type TestEmployeeNo = 'E001' | 'E003'

export interface TestAccount {
  employeeNo: TestEmployeeNo
  loginName: string
  password: string
  user: CurrentUser
}

/** 仅供浏览器用例扮演身份使用的固定口令，与任何真实账号无关 */
export const TEST_PASSWORD = 'test-only-password'

export const TEST_ACCOUNTS: Record<TestEmployeeNo, TestAccount> = {
  E003: {
    employeeNo: 'E003',
    loginName: 'test.engineer',
    password: TEST_PASSWORD,
    user: {
      userId: 3, employeeId: 3, employeeNo: 'E003', name: '技术部员工',
      departmentCode: 'TECH', departmentName: '技术部', positionName: '工程师',
      roles: ['EMPLOYEE'], permissions: ['leave:apply'],
    },
  },
  E001: {
    employeeNo: 'E001',
    loginName: 'test.director',
    password: TEST_PASSWORD,
    user: {
      userId: 1, employeeId: 1, employeeNo: 'E001', name: '总部负责人',
      departmentCode: 'HQ', departmentName: '总部', positionName: '系统管理员',
      roles: ['EMPLOYEE', 'APPROVER', 'SYSTEM_ADMIN'],
      permissions: ['leave:apply', 'approval:handle', 'organization:read'],
    },
  },
}

export const AUTH_URLS = {
  login: '**/api/v1/auth/login',
  refresh: '**/api/v1/auth/refresh',
  me: '**/api/v1/auth/me',
  logout: '**/api/v1/auth/logout',
}

export function fulfilled(data: unknown) {
  return JSON.stringify({ code: 'OK', message: '成功', data, traceId: 'test-trace' })
}

function tokenResult(employeeNo: string) {
  return { accessToken: `test-token-${employeeNo}`, tokenType: 'Bearer', expiresIn: 900 }
}

function unauthenticated() {
  return {
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'UNAUTHENTICATED', message: '需要登录', data: null, traceId: 'test-trace' }),
  }
}

/**
 * 在指定页面上扮演认证后端。
 *
 * - `/auth/refresh` 在没人登录过时返回 401，等价于「这个浏览器里没有有效会话」，
 *   所以未登录访问受保护页面仍会被守卫送回登录页；
 * - 登录成功后 `/auth/refresh` 返回 200，整页刷新也能恢复登录态（真实环境靠 HttpOnly Cookie）；
 * - `/auth/logout` 成功后清掉会话，退出回到登录页后不会被守卫再推回工作台。
 */
/**
 * @param options.notificationStubs 是否注册通知接口的兜底替身（默认 true）。
 *   本函数注册的 route 遵循 Playwright「后注册优先」，所以**先**注册了自己通知替身的 spec
 *   必须传 false，否则自己的替身会被这里的空响应覆盖。
 * @param options.approvalTodoStubs 是否注册七个审批来源「待我审批」的兜底替身（默认 true）。
 *   工作台「待办事项」卡片会同时请求七个来源；任何会登录的用例都会经过工作台，
 *   不兜底就会有未拦截的请求打到真实后端并返回 401，触发全局登出、破坏该用例。
 *   要真待办数据的 spec 在自己的 `beforeEach` 里**之后**注册即可覆盖（后注册优先）。
 */
export async function stubAuthBackend(
  page: Page,
  options: { notificationStubs?: boolean; approvalTodoStubs?: boolean } = {},
) {
  let signedIn: CurrentUser | null = null

  await page.route(AUTH_URLS.login, (route) => {
    const body = (route.request().postDataJSON() ?? {}) as { loginName?: string; password?: string }
    const account = Object.values(TEST_ACCOUNTS).find((item) => item.loginName === body.loginName)
    if (!account || account.password !== body.password) {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'UNAUTHENTICATED', message: '账号或密码错误', data: null, traceId: 'test-trace' }),
      })
    }
    signedIn = account.user
    return route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(tokenResult(account.employeeNo)) })
  })

  await page.route(AUTH_URLS.refresh, (route) => (
    signedIn
      ? route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(tokenResult(signedIn.employeeNo)) })
      : route.fulfill(unauthenticated())
  ))

  await page.route(AUTH_URLS.me, (route) => (
    signedIn
      ? route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(signedIn) })
      : route.fulfill(unauthenticated())
  ))

  await page.route(AUTH_URLS.logout, (route) => {
    signedIn = null
    return route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(null) })
  })

  /*
   * 工作台「我的消息」卡片与布局层角标会在进入 /dashboard 时请求通知接口。
   * 这里统一兜一个空响应：否则每个 spec 都会多出一个打向真实后端的请求
   * （靠各处的 catch 才不至于触发全局登出，属于隐式耦合）。
   * 需要真数据的 spec 传 `{ notificationStubs: false }` 并自行注册（且要在本函数之前注册）。
   */
  if (options.notificationStubs !== false) {
    const notificationBody = (data: unknown) => ({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }),
    })
    await page.route(/\/api\/v1\/notifications(\?|$)/, (route) =>
      route.fulfill(notificationBody({ page: 1, size: 20, total: 0, records: [] })))
    await page.route(/\/api\/v1\/notifications\/unread-count$/, (route) =>
      route.fulfill(notificationBody({ unreadCount: 0 })))
  }

  /**
   * 七个审批来源的「待我审批」兜底替身：工作台「待办事项」卡片会一次性请求七个来源，
   * 而所有用例登录后都会经过工作台（`loginAs` 等 `#/dashboard`），不兜底就是七个
   * 未拦截请求轮流打真实后端 → 401 → 全局登出。要真待办的 spec 在之后注册 route 覆盖即可。
   */
  if (options.approvalTodoStubs !== false) {
    const pageBody = {
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'OK',
        message: '成功',
        data: { page: 1, size: 20, total: 0, records: [] },
        traceId: 't',
      }),
    }
    const emptyTodoSources = [
      /\/api\/v1\/approval-tasks(\?|$)/,
      /\/api\/v1\/business-trips\/todo(\?|$)/,
      /\/api\/v1\/travel-expenses\/todo(\?|$)/,
      /\/api\/v1\/staff-applications\/[^/]+\/todo(\?|$)/,
      /\/api\/v1\/expense-applications\/todo(\?|$)/,
    ]
    for (const url of emptyTodoSources) {
      await page.route(url, (route) => route.fulfill(pageBody))
    }
  }
}

/** 用普通登录表单登录（不再有快捷账号），并等到进入工作台 */
export async function loginAs(page: Page, employeeNo: TestEmployeeNo) {
  const account = TEST_ACCOUNTS[employeeNo]
  await page.goto('/login')
  await page.getByPlaceholder('请输入登录账号').fill(account.loginName)
  await page.getByPlaceholder('请输入密码').fill(account.password)
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/dashboard')
}
