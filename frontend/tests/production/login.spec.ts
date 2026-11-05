import { expect, test } from '@playwright/test'

test('生产构建隐藏快捷账号', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: '员工登录' })).toBeVisible()
  await expect(page.getByTestId('demo-accounts')).toHaveCount(0)
})
