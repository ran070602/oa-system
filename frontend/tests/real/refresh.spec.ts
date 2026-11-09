import { expect, test, type Page } from '@playwright/test'

const baseUrl = process.env.OA_REAL_E2E_BASE_URL
const delayedUrl = process.env.OA_REAL_E2E_DELAYED_BASE_URL
const password = process.env.OA_REAL_E2E_PASSWORD

test.skip(!baseUrl || !delayedUrl || !password, 'Real isolated backend and credentials must be configured')

async function login(page: Page, url: string) {
  await page.goto(`${url}/login`)
  await page.getByPlaceholder('请输入登录账号').fill('demo.engineer')
  await page.getByPlaceholder('请输入密码').fill(password!)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page).toHaveURL(`${url}/dashboard`)
  await expect(page.locator('.user-trigger')).toBeVisible()
}

async function logout(page: Page) {
  await page.locator('.user-trigger').click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await expect(page).toHaveURL(/\/login/)
}

test('连续刷新和审批页面直接刷新保留 URL', async ({ page }) => {
  await login(page, baseUrl!)
  for (let i = 0; i < 3; i++) {
    await page.reload()
    await expect(page).toHaveURL(`${baseUrl}/dashboard`)
    await expect(page.locator('.user-trigger')).toBeVisible()
  }
  const target = `${baseUrl}/approvals/todo?test=refresh`
  await page.goto(target)
  await expect(page.locator('.user-trigger')).toBeVisible()
  await page.reload()
  await expect(page).toHaveURL(target)
  await expect(page.locator('.user-trigger')).toBeVisible()
  await logout(page)
})

test('多个标签页同时刷新保持登录', async ({ page, context }) => {
  await login(page, baseUrl!)
  const other = await context.newPage()
  await other.goto(`${baseUrl}/approvals/mine`)
  await expect(other.locator('.user-trigger')).toBeVisible()
  await Promise.all([page.reload(), other.reload()])
  await expect(page).toHaveURL(`${baseUrl}/dashboard`)
  await expect(other).toHaveURL(`${baseUrl}/approvals/mine`)
  await expect(page.locator('.user-trigger')).toBeVisible()
  await expect(other.locator('.user-trigger')).toBeVisible()
  await logout(page)
  await expect(other).toHaveURL(/\/login/)
})

test('刷新响应丢失后再次刷新仍能恢复', async ({ page }) => {
  await login(page, delayedUrl!)
  const request = page.waitForRequest((r) => r.url().endsWith('/api/v1/auth/refresh'))
  await page.reload({ waitUntil: 'commit' })
  await request
  // The test proxy delays delivery for three seconds after the real backend response.
  await page.waitForTimeout(1200)
  await page.reload({ waitUntil: 'commit' })
  await expect(page).toHaveURL(`${delayedUrl}/dashboard`)
  await expect(page.locator('.user-trigger')).toBeVisible()
  await logout(page)
})
