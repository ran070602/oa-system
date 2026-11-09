import { expect, test } from '@playwright/test'

test('生产构建隐藏快捷账号', async ({ page }) => {
  await page.route('**/api/v1/auth/refresh', (route) => route.fulfill({
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'UNAUTHENTICATED', message: '需要登录', data: null, traceId: 'production-test' }),
  }))
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expect(page.getByTestId('demo-accounts')).toHaveCount(0)
})
