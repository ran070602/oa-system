import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 工作台排版改版的验收用例（设计稿：`design-mockups/dashboard-v2.html`）。
 *
 * 本批排版约定（用户已确认）：
 * 1. 顺序：我的工作台 hero → 快捷入口（4 个）→ 待办事项 → 考勤信息 + 我的消息；
 * 2. **删除**顶部统计卡与「我的日程」面板（用户明确「不保留」）；
 * 3. 快捷入口里「我的任务」「写日报」**暂无跳转目标**，带淡色「待开放」标记且点击不跳转；
 *    「审批中心」「个人中心」可正常跳转；
 * 4. 底部「考勤信息」与「我的消息」两张卡片**等高**。
 *
 * 定位注意：侧栏菜单与顶栏用户下拉里也有「审批中心 / 个人中心」同名文本，
 * 所以快捷入口的断言一律**限定在 `.dashboard__shortcuts` 容器内**，
 * 否则会撞 Playwright 的 strict 模式。
 *
 * 访问令牌只在内存里，整页刷新会掉登录态，因此全程 SPA 导航（只在登录页用 `page.goto`）。
 */

/** 登录：认证后端由 `support/auth.ts` 在网络层扮演（前端已无运行时 Mock 模式） */
async function login(page: Page) {
  await loginAs(page, 'E003')
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
})

/** 快捷入口区域（4 张卡片） */
function shortcuts(page: Page) {
  return page.locator('.dashboard__shortcuts')
}

/**
 * 区块标题定位。
 * 标题结构是「图标 + 标题文字 + 子 span（共 N 项 / 状态标签）」，整段文本不等于标题本身，
 * 所以 `getByText(name, { exact: true })` 匹配不到 —— 必须按类名 + hasText 过滤。
 */
function blockTitle(page: Page, name: string) {
  return page.locator('.dash-block__title').filter({ hasText: name }).first()
}

async function goBySidebar(page: Page, name: string) {
  await page.locator(`.oa-sider__menu li.ant-menu-item:has-text("${name}")`).first().click()
}

test('工作台：页面标题只在顶栏出现一次（去掉顶部卡片后的新口径）', async ({ page }) => {
  await login(page)

  const pageTitle = page.locator('h1.oa-header__title')
  await expect(pageTitle).toHaveCount(1)
  await expect(pageTitle).toHaveText('我的工作台')

  // 旧的顶部卡片已整站删除：页面里不应再出现 hero 标题（原断言的是它的副标题文案）
  await expect(page.locator('.oa-hero__title')).toHaveCount(0)
  await expect(page.getByText('技术部员工，欢迎回来。', { exact: true })).toHaveCount(0)
})

test('工作台：不再有「我的日程」，也没有顶部统计卡', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  await expect(page.getByText('我的日程')).toHaveCount(0)
  await expect(page.locator('.oa-stat')).toHaveCount(0)
})

test('工作台：四个快捷入口齐全，未接通的两个带「待开放」', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  const names = await shortcuts(page).locator('.oa-shortcut__name').allTextContents()
  expect(names).toEqual(['我的任务', '审批中心', '写日报', '个人中心'])

  // 「待开放」小标只出现在未接通的两个入口上
  const soon = await shortcuts(page).locator('.oa-shortcut__soon').allTextContents()
  expect(soon).toEqual(['待开放', '待开放'])
})

test('工作台：点「我的任务」「写日报」不发生路由跳转', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  // 这两个入口是普通容器（不是 disabled 按钮），点击后应留在原地
  const notWired = shortcuts(page).locator('.oa-shortcut').filter({ has: page.locator('.oa-shortcut__soon') })
  await expect(notWired).toHaveCount(2)

  await notWired.nth(0).click()
  await expect(page).toHaveURL((url) => url.pathname === '/dashboard')
  await notWired.nth(1).click()
  await expect(page).toHaveURL((url) => url.pathname === '/dashboard')
})

test('工作台：审批中心快捷入口跳到待我审批', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  await shortcuts(page).getByText('审批中心', { exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/approvals/todo')
})

test('工作台：个人中心快捷入口跳到 /profile', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  await shortcuts(page).getByText('个人中心', { exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/profile')
})

test('工作台：待办事项、考勤信息、我的消息三块都在，且底部两卡等高', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(500)

  await expect(blockTitle(page, '待办事项')).toBeVisible()
  await expect(blockTitle(page, '考勤信息')).toBeVisible()
  await expect(blockTitle(page, '我的消息')).toBeVisible()

  // 两张卡必须等高（设计稿确认项），允许 1px 的亚像素误差
  const attendance = page.locator('.ant-card.dash-block').filter({ hasText: '考勤信息' }).first()
  const messages = page.locator('.ant-card.dash-block').filter({ hasText: '我的消息' }).first()
  const a = await attendance.boundingBox()
  const b = await messages.boundingBox()
  expect(a, '考勤信息卡片应可见').not.toBeNull()
  expect(b, '我的消息卡片应可见').not.toBeNull()
  expect(Math.abs((a?.height ?? 0) - (b?.height ?? 0))).toBeLessThanOrEqual(1)
})

test('工作台：竖向顺序与设计稿一致（快捷入口 → 待办事项 → 考勤/消息）', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(500)

  const y = async (locator: Locator) => {
    const box = await locator.first().boundingBox()
    return box?.y ?? Number.NaN
  }
  const shortcut = await y(shortcuts(page).locator('.oa-shortcut__name'))
  const todos = await y(blockTitle(page, '待办事项'))
  const attendance = await y(blockTitle(page, '考勤信息'))

  expect(shortcut).toBeLessThan(todos)
  expect(todos).toBeLessThan(attendance)
})

test('工作台：从侧栏离开再回来仍是新排版（不残留旧面板）', async ({ page }) => {
  await login(page)
  await goBySidebar(page, '审批中心')
  await expect(page).toHaveURL((url) => url.pathname.startsWith('/approvals/'))

  await goBySidebar(page, '工作台')
  await expect(page).toHaveURL((url) => url.pathname === '/dashboard')
  await expect(page.getByText('我的日程')).toHaveCount(0)
  await expect(blockTitle(page, '待办事项')).toBeVisible()
})
