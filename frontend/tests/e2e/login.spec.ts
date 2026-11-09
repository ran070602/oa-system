import { expect, test, type Page } from '@playwright/test'

async function loginAs(page: Page, employeeNo: 'E001' | 'E002' | 'E003') {
  await page.goto('/login')
  await page.getByTestId(`demo-${employeeNo}`).click()
  await page.getByRole('button', { name: '登录' }).click()
  await expectPath(page, '/dashboard')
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

test('未登录重定向登录页并可快捷填写三个账号', async ({ page }) => {
  await page.goto('/organization/employees')
  await expectPath(page, '/login')
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expect(page.locator('.demo-account')).toHaveCount(3)
  await page.getByTestId('demo-E002').click()
  await expect(page.getByPlaceholder('请输入登录账号')).toHaveValue('demo.techlead')
  await expect(page.getByPlaceholder('请输入密码')).toHaveValue('oa-demo-only')
  await expect(page.getByPlaceholder('请输入密码')).toBeFocused()
})

test('普通员工登录后没有管理员菜单，认证信息只在内存', async ({ page }) => {
  await loginAs(page, 'E003')
  await expect(page.getByText('技术部员工，欢迎回来。', { exact: true })).toBeVisible()
  await expect(page.getByText('组织架构')).toHaveCount(0)
  await expectNoStoredCredentials(page)

  await page.evaluate(() => {
    history.pushState({}, '', '/organization/employees')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expectPath(page, '/403')
})

test('Mock 模式刷新后因没有 HttpOnly Cookie 回到登录页', async ({ page }) => {
  await loginAs(page, 'E003')
  await page.reload()
  await expectPath(page, '/login')
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expectNoStoredCredentials(page)
})

test('退出调用成功后回到登录页且不留下持久化凭据', async ({ page }) => {
  await loginAs(page, 'E003')
  await page.locator('.user-trigger').click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await expectPath(page, '/login')
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expectNoStoredCredentials(page)
})

test('管理员登录后可以访问组织管理', async ({ page }) => {
  await loginAs(page, 'E001')
  await page.getByText('组织架构', { exact: true }).click()
  await page.getByText('员工管理', { exact: true }).click()
  await expect(page.getByRole('heading', { name: '员工管理' })).toBeVisible()
  await expect(page.getByText('共 15 条')).toBeVisible()
  await expectNoStoredCredentials(page)
})

test('一个标签页退出后同步清理同源的其他标签页', async ({ page, context }) => {
  const otherPage = await context.newPage()
  await loginAs(page, 'E003')
  await loginAs(otherPage, 'E003')

  await page.locator('.user-trigger').click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()

  await expectPath(page, '/login')
  await expectPath(otherPage, '/login')
  await expect(otherPage.getByRole('heading', { name: '员工登录' })).toBeVisible()
})
