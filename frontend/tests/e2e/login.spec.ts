import { expect, test, type Page } from '@playwright/test'
import { AUTH_URLS, fulfilled, loginAs, stubAuthBackend, TEST_ACCOUNTS } from './support/auth'

/**
 * 登录 / 退出 / 权限 的浏览器用例。
 *
 * 前端删掉了运行时 Mock 模式，登录必须有人回答 `/api/v1/auth/*`：这里由
 * `stubAuthBackend()` 在网络层扮演认证后端（替身只存在于测试文件里，
 * 产品代码一律走真实 HTTP）。真实后端的登录与 Cookie / 会话刷新回归见 `tests/real/README.md`。
 */

const DEPARTMENTS_URL = '**/api/v1/departments/tree'
const EMPLOYEES_URL = /\/api\/v1\/employees(\?|$)/

const DEPARTMENT_TREE = [{
  id: 1, code: 'HQ', name: '总部', parentId: null, managerName: '总部负责人', employeeCount: 2,
  children: [{ id: 2, code: 'TECH', name: '技术部', parentId: 1, parentName: '总部', managerName: '技术部负责人', employeeCount: 2 }],
}]

const EMPLOYEES_PAGE = {
  page: 1,
  size: 10,
  total: 2,
  records: [
    { id: 1, employeeNo: 'E001', name: '总部负责人', departmentCode: 'HQ', departmentName: '总部', positionName: '系统管理员', employmentStatus: 'ACTIVE' },
    { id: 3, employeeNo: 'E003', name: '技术部员工', departmentCode: 'TECH', departmentName: '技术部', positionName: '工程师', employmentStatus: 'ACTIVE' },
  ],
}

function expectPath(page: Page, path: string) {
  return expect(page).toHaveURL((url) => url.pathname === path)
}

async function expectNoStoredCredentials(page: Page) {
  const storage = await page.evaluate(() => ({
    local: Object.values(localStorage),
    session: Object.values(sessionStorage),
  }))
  expect(storage).toEqual({ local: [], session: [] })
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
})

test('未登录访问受保护页面时回到登录页，且登录页没有任何快捷账号', async ({ page }) => {
  await page.goto('/organization/employees')
  await expectPath(page, '/login')
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expect(page.getByPlaceholder('请输入登录账号')).toBeVisible()
  await expect(page.getByPlaceholder('请输入密码')).toBeVisible()
  // 快捷账号是已删除的 Mock 模式入口，这里防止它被重新引入
  await expect(page.getByTestId('demo-accounts')).toHaveCount(0)
  await expect(page.locator('.demo-account')).toHaveCount(0)
})

test('空表单提交被必填校验拦下，不向后端发起登录请求', async ({ page }) => {
  const loginRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/auth/login')) loginRequests.push(request.url())
  })

  await page.goto('/login')
  await page.getByRole('button', { name: '登录' }).click()

  await expect(page.locator('.el-form-item__error').first()).toBeVisible()
  expect(loginRequests).toEqual([])
})

test('账号或密码错误时给出明确提示，且不进入系统', async ({ page }) => {
  await page.goto('/login')
  await page.getByPlaceholder('请输入登录账号').fill(TEST_ACCOUNTS.E003.loginName)
  await page.getByPlaceholder('请输入密码').fill('wrong-password')
  await page.getByRole('button', { name: '登录' }).click()

  await expect(page.getByText('登录账号或密码错误')).toBeVisible()
  await expectPath(page, '/login')
})

test('后端不可用时登录页明确提示无法连接服务器', async ({ page }) => {
  // 用例内后注册的路由优先级更高：覆盖默认替身，等价于后端没有启动
  await page.route(AUTH_URLS.login, (route) => route.abort('connectionrefused'))

  await page.goto('/login')
  await page.getByPlaceholder('请输入登录账号').fill(TEST_ACCOUNTS.E003.loginName)
  await page.getByPlaceholder('请输入密码').fill(TEST_ACCOUNTS.E003.password)
  await page.getByRole('button', { name: '登录' }).click()

  await expect(page.getByText('无法连接服务器，请检查网络后重试')).toBeVisible()
  await expectPath(page, '/login')
})

test('普通员工登录后没有管理员菜单，认证信息只在内存', async ({ page }) => {
  await loginAs(page, 'E003')
  // 登录成功的锚点：顶栏的页面标题（原来断言的是工作台 hero 的副标题，顶部卡片已删除）
  await expect(page.locator('h1.oa-header__title')).toHaveText('我的工作台')
  await expect(page.getByText('组织架构')).toHaveCount(0)
  await expectNoStoredCredentials(page)

  await page.evaluate(() => {
    history.pushState({}, '', '/organization/employees')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expectPath(page, '/403')
})

test('退出成功后回到登录页且不留下持久化凭据', async ({ page }) => {
  await loginAs(page, 'E003')
  await page.locator('.user-trigger').click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()

  await expectPath(page, '/login')
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expectNoStoredCredentials(page)
})

test('管理员登录后可以访问组织管理，列表数据来自接口', async ({ page }) => {
  await page.route(DEPARTMENTS_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(DEPARTMENT_TREE) }))
  await page.route(EMPLOYEES_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(EMPLOYEES_PAGE) }))

  await loginAs(page, 'E001')
  await page.getByText('组织架构', { exact: true }).click()
  await page.getByText('员工管理', { exact: true }).click()

  await expect(page.getByRole('heading', { name: '员工管理' })).toBeVisible()
  await expect(page.getByText('技术部员工', { exact: true })).toBeVisible()
  // 条数来自上面替身返回的 total，不再来自任何前端演示数据
  await expect(page.getByText('共 2 条')).toBeVisible()
  await expectNoStoredCredentials(page)
})

test('一个标签页退出后同步清理同源的其他标签页', async ({ page, context }) => {
  const otherPage = await context.newPage()
  await stubAuthBackend(otherPage)
  await loginAs(page, 'E003')
  await loginAs(otherPage, 'E003')

  await page.locator('.user-trigger').click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()

  await expectPath(page, '/login')
  await expectPath(otherPage, '/login')
  await expect(otherPage.getByRole('heading', { name: '员工登录' })).toBeVisible()
})
