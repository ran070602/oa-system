import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 工作台排版改版的验收用例（设计稿：`design-mockups/dashboard-v2.html`）。
 *
 * 本批排版约定（用户已确认）：
 * 1. 顺序：快捷入口（4 个）→ 待办事项 → 考勤信息 + 我的消息（顶部 hero 卡片已整站删除）；
 * 2. **删除**顶部统计卡与「我的日程」面板（用户明确「不保留」）；
 * 3. 四个快捷入口都已接通：我的任务 → /collab/tasks、审批中心 → /approvals/todo、
 *    写日报 → /collab/reports、个人中心 → /profile；快捷入口**不带角标** ——
 *    早前那个红点数字来自本页演示数据，属于假数字，已去掉；
 * 4. 底部「考勤信息」与「我的消息」两张卡片**等高**；
 * 5. 「待办事项」的「全部待办 →」进任务协同的「我的待办」（/collab/todos），
 *    行内「去审批」才进审批中心 —— 审批只是待办的一个来源。
 *
 * 定位注意：侧栏菜单与顶栏用户下拉里也有「审批中心 / 个人中心」同名文本，
 * 所以快捷入口的断言一律**限定在 `.dashboard__shortcuts` 容器内**，
 * 否则会撞 Playwright 的 strict 模式。
 *
 * 访问令牌只在内存里，整页刷新会掉登录态，因此全程 SPA 导航（只在登录页用 `page.goto`）。
 */

/** 「我的待办」接口：点「全部待办」会真的请求它，不替身的话 401 会触发全局登出 */
const TODOS = /\/api\/v1\/my-todos(\?|$)/

function ok(data: unknown) {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }),
  }
}

const pageResult = (records: unknown[] = [], total = records.length) => ({ page: 1, size: 20, total, records })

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

test('工作台：内容区不再有「我的日程」面板，也没有顶部统计卡', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  // 侧栏现在有「我的日程」入口，这里只断言工作台内容区不再有旧面板
  await expect(page.locator('.oa-content').getByText('我的日程')).toHaveCount(0)
  await expect(page.locator('.oa-stat')).toHaveCount(0)
})

test('工作台：四个快捷入口齐全，且都已接通（没有「待开放」小标）', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  const names = await shortcuts(page).locator('.oa-shortcut__name').allTextContents()
  expect(names).toEqual(['我的任务', '审批中心', '写日报', '个人中心'])

  // 「我的任务」「写日报」已随任务协同接通，四个入口都不该再有「待开放」小标
  await expect(shortcuts(page).locator('.oa-shortcut__soon')).toHaveCount(0)
})

test('工作台：点「我的任务」「写日报」进入任务协同对应子模块', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  await shortcuts(page).getByText('我的任务', { exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/collab/tasks')

  await goBySidebar(page, '工作台')
  await shortcuts(page).getByText('写日报', { exact: true }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/collab/reports')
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

test('工作台：快捷入口不带演示数据角标（没有假红点）', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(400)

  // 早前「审批中心」卡片上的红点数字取自本页演示数据，不是真实待我审批数，已去掉
  await expect(shortcuts(page).locator('.ant-badge')).toHaveCount(0)
  await expect(shortcuts(page).locator('.oa-shortcut__badge')).toHaveCount(0)
})

test('工作台：「全部待办 →」进任务协同的「我的待办」，行内「去审批」仍进审批中心', async ({ page }) => {
  await page.route(TODOS, (r) => r.fulfill(ok(pageResult())))

  await login(page)
  await page.waitForTimeout(400)

  // 「全部待办」是跨来源的完整列表 → 任务协同的「我的待办」（审批只是其中一个来源）
  await page.getByRole('button', { name: /全部待办/ }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/collab/todos')

  // 行内「去审批」的语义是办理这一条审批任务 → 仍进审批中心
  await goBySidebar(page, '工作台')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /去审批/ }).first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/approvals/todo')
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
  await expect(page.locator('.oa-content').getByText('我的日程')).toHaveCount(0)
  await expect(blockTitle(page, '待办事项')).toBeVisible()
})
