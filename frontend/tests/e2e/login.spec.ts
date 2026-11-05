import { expect, test } from '@playwright/test'

test('未登录重定向登录页并可快捷填写三个账号', async ({ page }) => {
  await page.goto('/organization/employees')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expect(page.locator('.demo-account')).toHaveCount(3)
  await page.getByTestId('demo-E002').click()
  await expect(page.getByPlaceholder('请输入登录账号')).toHaveValue('demo.techlead')
  await expect(page.getByPlaceholder('请输入密码')).toHaveValue('oa-demo-only')
  await expect(page.getByPlaceholder('请输入密码')).toBeFocused()
})

test('普通员工登录后看不到管理员菜单且刷新后重新登录', async ({ page }) => {
  await page.goto('/login')
  await page.getByTestId('demo-E003').click()
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByText('技术部员工，欢迎回来。', { exact: true })).toBeVisible()
  await expect(page.getByText('组织架构')).toHaveCount(0)
  await page.reload()
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await page.getByTestId('demo-E003').click()
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.evaluate(() => {
    history.pushState({}, '', '/organization/employees')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page).toHaveURL(/\/403$/)
})

test('管理员登录后可以访问组织管理', async ({ page }) => {
  await page.goto('/login')
  await page.getByTestId('demo-E001').click()
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.getByText('组织架构', { exact: true }).click()
  await page.getByText('员工管理', { exact: true }).click()
  await expect(page.getByRole('heading', { name: '员工管理' })).toBeVisible()
  await expect(page.getByText('共 15 条')).toBeVisible()
})
