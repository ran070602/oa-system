import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 工作台排版改版的验收用例（设计稿：`design-mockups/dashboard-v2.html`）。
 *
 * 本批排版约定（用户已确认）：
 * 1. 顺序：快捷入口（4 个）→ 待办事项 → 考勤信息 + 我的消息（顶部 hero 卡片已整站删除）；
 * 2. **删除**顶部统计卡与「我的日程」面板（用户明确「不保留」）；
 * 3. 四个快捷入口都已接通：我的任务 → /collab/tasks、审批中心 → /approvals/todo、
 *    写日报 → /collab/reports、个人中心 → /profile；「审批中心」的角标显示**真实**待办条数
 *    （七来源归并后的 total，取数失败时为 0 不渲染）；
 * 4. 底部「考勤信息」与「我的消息」两张卡片**等高**；
 * 5. 「待办事项」的「全部待办 →」进任务协同的「我的待办」（/collab/todos），
 *    行内「去审批」才进审批中心 —— 审批只是待办的一个来源。
 *
 * 数据来源现状（与用例对应，改断言前先读）：
 * - 「待办事项」是**真实数据**：七个业务来源的「待我审批」经 `utils/approval-sources.ts` 归并，
 *   `test.beforeEach`（`stubAuthBackend`）已为七个来源兜底空响应 —— 工作台的这一请求
 *   在**任何**登录用例里都会发生，不兜底就会有未拦截请求打到真实后端返回 401、触发全局登出；
 *   要真待办的用例在本文件的 beforeEach **之后**再注册 route 覆盖即可（后注册优先）；
 * - 「考勤信息」仍是**页面内演示数据**（打卡/排班无后端接口），页面顶部 `<OaDemoNotice />`
 *   的文案已收窄到只说明考勤；
 * - 「我的消息」已改为真实通知接口（`getNotifications({ page: 1, size: 3 })`）：
 *   `test.beforeEach` **必须**替身 `/api/v1/notifications`（理由同上）；
 * - 通知行按契约**不可跳转**，唯一入口是卡片右上角「全部消息 →」→ `/notifications`。
 *
 * 定位注意：侧栏菜单与顶栏用户下拉里也有「审批中心 / 个人中心」同名文本，
 * 所以快捷入口的断言一律**限定在 `.dashboard__shortcuts` 容器内**，
 * 否则会撞 Playwright 的 strict 模式。
 *
 * 访问令牌只在内存里，整页刷新会掉登录态，因此全程 SPA 导航（只在登录页用 `page.goto`）。
 */

/** 「我的待办」接口：点「全部待办」会真的请求它，不替身的话 401 会触发全局登出 */
const TODOS = /\/api\/v1\/my-todos(\?|$)/

/**
 * 通知接口：工作台「我的消息」卡片进页面就会请求最新 3 条。
 * 正则与 `notifications.spec.ts` 的 LIST 同口径，能匹配 `?page=1&size=3` 也匹配无查询串。
 */
const NOTIFICATIONS = /\/api\/v1\/notifications(\?|$)/
/** 顶栏铃铛的未读总数由布局层请求；这里一并替身，避免同源请求漏到真实后端 */
const NOTIFICATION_UNREAD = /\/api\/v1\/notifications\/unread-count$/

function ok(data: unknown) {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }),
  }
}

function fail(status: number, code: string, message: string) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data: null }) }
}

const pageResult = (records: unknown[] = [], total = records.length) => ({ page: 1, size: 20, total, records })

/** 通知列表响应：卡片按 `page: 1, size: 3` 请求，所以这里回 3 条的契约形状 */
const notificationPage = (records: unknown[]) => ({ page: 1, size: 3, total: records.length, records })

/**
 * 通知替身数据。正文刻意与标题不重叠（标题里出现过的词不在正文重复），
 * 否则 `getByText(标题)` 会同时命中标题与正文，撞 strict 模式。
 * 时间用「刚刚」档：格式化成相对时间后卡片上能看到可断言的时间文案。
 */
const notification = (id: string, title: string, body: string, read: boolean) => ({
  id,
  title,
  body,
  createdAt: new Date().toISOString(),
  readAt: read ? '2026-11-20T10:00:00+08:00' : null,
})

const NOTIFICATION_ROWS = [
  notification('31', '陈明给你指派了任务', '任务已指派给你，请及时处理。', false),
  notification('30', '林工完成了你指派的任务', '对方已在协作任务里提交了结果。', false),
  notification('29', '月度考勤汇总已生成', '可在考勤模块查看明细。', true),
]

/** 登录：认证后端由 `support/auth.ts` 在网络层扮演（前端已无运行时 Mock 模式） */
async function login(page: Page) {
  await loginAs(page, 'E003')
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  // 「我的消息」卡片一进工作台就请求通知列表，顶栏铃铛会请求未读数：
  // 两者都必须在每个用例前替身，否则请求打到真实后端返回 401 → 全局登出，
  // 会连带弄坏本文件里所有其它用例（顺序上先注册未读数这条更精确的 route）。
  await page.route(NOTIFICATION_UNREAD, (r) => r.fulfill(ok({ unreadCount: 2 })))
  await page.route(NOTIFICATIONS, (r) =>
    r.fulfill(ok(notificationPage(NOTIFICATION_ROWS))),
  )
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

/** 「我的消息」卡片：按标题过滤卡片，行 / 圆点 / 时间都限定在卡内，避免撞到其它区块 */
function messagesCard(page: Page) {
  return page.locator('.ant-card.dash-block').filter({ hasText: '我的消息' }).first()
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

/** 待办卡的真实数据来源：一条请假待办（字段按 `/api/v1/approval-tasks` 契约） */
function leaveTodoRow() {
  return {
    applicationId: '9001',
    businessType: 'leave',
    leaveType: 'ANNUAL',
    applicantId: '3',
    applicantName: '技术部员工',
    departmentName: '技术部',
    startTime: '2026-12-01T09:00:00+08:00',
    endTime: '2026-12-01T18:00:00+08:00',
    durationHours: 9,
    reason: '接口返回的真实事由',
    status: 'PENDING',
    submittedAt: '2026-11-24T09:00:00+08:00',
    currentNode: { nodeKey: 'firstApproval', nodeName: '一级审批', assigneeName: '技术部负责人' },
    allowedActions: ['APPROVE', 'REJECT'],
    taskId: 'TASK-9001',
    taskCreatedAt: '2026-11-24T09:00:00+08:00',
  }
}

test('工作台：待办事项来自真实接口（不是写死的演示数据）', async ({ page }) => {
  /*
   * 待办 = 七个来源「待我审批」归并后的前 5 条。这里只让**请假**来源返回一条真数据，
   * 其余来源走 beforeEach 兜底的空响应：卡片必须渲染这条请假（证明数据来自接口，
   * 而不是页面里写死的文案），「共 N 项待处理」等于接口返回的 total。
   */
  await page.route(/\/api\/v1\/approval-tasks(\?|$)/, (r) =>
    r.fulfill(ok({ page: 1, size: 20, total: 1, records: [leaveTodoRow()] })))

  await login(page)
  await expect(page.getByText('接口返回的真实事由')).toBeVisible()
  await expect(blockTitle(page, '待办事项')).toContainText('共 1 项待处理')
  // 四个快捷入口**不做角标提示**（用户要求），即使有待办也不出现红点
  await expect(shortcuts(page).locator('.ant-badge')).toHaveCount(0)
  await expect(shortcuts(page).locator('.oa-shortcut__badge')).toHaveCount(0)
})

test('工作台：待办为空时显示空态，且快捷入口不渲染角标', async ({ page }) => {
  await login(page)
  await page.waitForTimeout(600)

  // 七个来源都由 beforeEach 兜底为空 → 空态 + 无角标（0 不渲染）
  await expect(page.getByText('暂无待办事项')).toBeVisible()
  await expect(blockTitle(page, '待办事项')).toContainText('共 0 项待处理')
  await expect(shortcuts(page).locator('.ant-badge')).toHaveCount(0)
  await expect(shortcuts(page).locator('.oa-shortcut__badge')).toHaveCount(0)
})

test('工作台：「全部待办 →」进任务协同的「我的待办」，行内「去审批」仍进审批中心', async ({ page }) => {
  await page.route(TODOS, (r) => r.fulfill(ok(pageResult())))
  // 待办卡是真实数据：给一个来源一条待办，行内「去审批」才会出现
  await page.route(/\/api\/v1\/approval-tasks(\?|$)/, (r) =>
    r.fulfill(ok({ page: 1, size: 20, total: 1, records: [leaveTodoRow()] })))

  await login(page)
  await expect(page.getByRole('button', { name: /去审批/ }).first()).toBeVisible()

  // 「全部待办」是跨来源的完整列表 → 任务协同的「我的待办」（审批只是其中一个来源）
  await page.getByRole('button', { name: /全部待办/ }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/collab/todos')

  // 行内「去审批」的语义是办理这一条审批任务 → 仍进审批中心
  await goBySidebar(page, '工作台')
  await expect(page.getByRole('button', { name: /去审批/ }).first()).toBeVisible()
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

test('工作台：「我的消息」卡片按接口渲染真实通知（标题 / 未读标记 / 相对时间）', async ({ page }) => {
  const queries: string[] = []
  await page.route(NOTIFICATIONS, (r) => {
    queries.push(new URL(r.request().url()).search)
    return r.fulfill(ok(notificationPage(NOTIFICATION_ROWS)))
  })

  await login(page)
  await expect(messagesCard(page).getByText('陈明给你指派了任务')).toBeVisible()

  // 契约分页参数：卡片只要最新 3 条
  expect(queries).toHaveLength(1)
  expect(queries[0]).toContain('page=1')
  expect(queries[0]).toContain('size=3')

  // 三条通知都在卡内；正文来自接口而不是演示文案
  const rows = messagesCard(page).locator('.dash-msg__row')
  await expect(rows).toHaveCount(3)
  await expect(messagesCard(page).getByText('任务已指派给你，请及时处理。')).toBeVisible()

  // readAt === null 即未读：只有第 3 条是已读（灰点）
  await expect(messagesCard(page).locator('.dash-msg__dot--read')).toHaveCount(1)

  // 相对时间由 formatNotificationTime 渲染（刚刚创建 → 刚刚）
  await expect(rows.first().locator('.dash-msg__time')).toHaveText('刚刚')

  // 契约本批不做业务详情跳转：通知行不可跳转，也不该有可点的行内按钮
  await expect(messagesCard(page).getByRole('button')).toHaveCount(1) // 只剩右上角「全部消息 →」
  await expect(rows.first()).not.toHaveAttribute('href', /.+/)
})

test('工作台：「全部消息 →」跳通知中心（卡片里没有第二个入口）', async ({ page }) => {
  await login(page)
  await expect(messagesCard(page).getByText('陈明给你指派了任务')).toBeVisible()

  await expect(page).toHaveURL((url) => url.pathname === '/dashboard')
  await messagesCard(page).getByRole('button', { name: /全部消息/ }).click()

  await expect(page).toHaveURL((url) => url.pathname === '/notifications')
  await expect(blockTitle(page, '我的消息')).toHaveCount(0)
})

test('工作台：「我的消息」加载失败给卡内提示与重试，重试成功后显示内容', async ({ page }) => {
  let attempt = 0
  await page.route(NOTIFICATIONS, (r) => {
    attempt += 1
    if (attempt === 1) return r.fulfill(fail(500, 'INTERNAL_ERROR', '服务暂时不可用'))
    return r.fulfill(ok(notificationPage(NOTIFICATION_ROWS)))
  })

  await login(page)

  // 失败不吞错：卡片内给出原因 + 重试入口，且不渲染「暂无消息」冒充空数据
  await expect(messagesCard(page).getByText('消息加载失败：服务暂时不可用。请检查网络后点击「重试」。')).toBeVisible()
  await expect(messagesCard(page).getByText('暂无消息')).toHaveCount(0)

  await messagesCard(page).getByRole('button', { name: /重\s*试/ }).click()

  await expect(messagesCard(page).getByText('陈明给你指派了任务')).toBeVisible()
  await expect(messagesCard(page).getByText(/消息加载失败/)).toHaveCount(0)
  expect(attempt).toBeGreaterThanOrEqual(2)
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
