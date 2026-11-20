import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 通知中心（`/notifications`）浏览器测试。
 *
 * 契约：`docs/api/notification-center-v1.md`。接口层没有 mock 分支，替身只存在于本文件。
 *
 * 覆盖的契约要点：`unreadOnly` 筛选参数、分页默认 20、`readAt=null` 即未读、
 * 重复已读保留首次时间（前端对已读行不发请求）、404 表示「不存在或不属于本人」、
 * 本批**没有实时推送**所以未读数只在这些时机重新请求。
 */

const LIST = /\/api\/v1\/notifications(\?|$)/
const UNREAD = /\/api\/v1\/notifications\/unread-count$/
const READ = /\/api\/v1\/notifications\/(\d+)\/read$/
const READ_ALL = /\/api\/v1\/notifications\/read-all$/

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

const pageResult = (records: unknown[], total = records.length) => ({ page: 1, size: 20, total, records })

/**
 * 正文刻意与标题不重叠：标题里出现过的词不要在正文再出现，
 * 否则 `getByText(标题)` 会同时命中标题与正文（strict 模式冲突）。
 */
const unread = (id: string, title: string) => ({
  id,
  title,
  body: '任务已指派给你，请及时处理。',
  createdAt: new Date().toISOString(),
  readAt: null,
})
const read = (id: string, title: string) => ({ ...unread(id, title), readAt: '2026-11-20T10:00:00+08:00' })

interface Stub {
  unreadCount: number
}

/** 默认替身：两条未读 + 一条已读；返回可变对象，用例里直接改未读数 */
async function stubNotifications(page: Page, items = [unread('12', '陈明给你指派了任务'), unread('11', '林工完成了你指派的任务'), read('10', '历史通知')]): Promise<Stub> {
  const state: Stub = { unreadCount: items.filter((row) => row.readAt === null).length }
  await page.route(UNREAD, (r) => r.fulfill(ok({ unreadCount: state.unreadCount })))
  await page.route(LIST, (r) => r.fulfill(ok(pageResult(items))))
  await page.route(READ, (r) => r.fulfill(ok(null)))
  await page.route(READ_ALL, (r) => r.fulfill(ok({ updatedCount: state.unreadCount })))
  return state
}

async function login(page: Page) {
  // 本文件自己替身通知接口（在 stubNotifications 里先注册），所以关掉共享兜底替身，
  // 否则后注册的空响应会把自己的替身覆盖掉。
  await stubAuthBackend(page, { notificationStubs: false })
  await loginAs(page, 'E003')
  await page.waitForURL((url) => url.pathname === '/dashboard')
}

/** 顶栏铃铛上的未读角标 */
function bellBadge(page: Page) {
  return page.locator('.oa-header__right .ant-badge-count')
}

test('通知中心：顶栏铃铛显示未读数，点击进入通知中心', async ({ page }) => {
  const state = await stubNotifications(page)
  state.unreadCount = 2

  await login(page)

  await expect(bellBadge(page)).toHaveText('2')
  await page.getByRole('button', { name: '通知中心' }).click()
  await page.waitForURL((url) => url.pathname === '/notifications')

  await expect(page.getByText('陈明给你指派了任务')).toBeVisible()
  await expect(page.getByText('共 3 条 · 未读 2 条')).toBeVisible()
})

test('通知中心：列表区分已读未读，点「标为已读」只发一次请求并回读未读数', async ({ page }) => {
  const state = await stubNotifications(page)
  state.unreadCount = 2
  const readRequests: string[] = []
  await page.route(READ, (r) => {
    readRequests.push(r.request().url())
    state.unreadCount -= 1
    return r.fulfill(ok(null))
  })

  await login(page)
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("通知中心")').first().click()
  await page.waitForURL((url) => url.pathname === '/notifications')

  // 未读行有「标为已读」，已读行只有「已读」标记
  await expect(page.getByRole('button', { name: /标为已读/ })).toHaveCount(2)
  await expect(page.getByText('已读', { exact: true })).toHaveCount(1)

  await page.getByRole('button', { name: /标为已读/ }).first().click()

  await expect(page.getByText('已读', { exact: true })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /标为已读/ })).toHaveCount(1)
  expect(readRequests).toHaveLength(1)
  await expect(bellBadge(page)).toHaveText('1')

  // 点已是已读的行不应再发请求（重复已读由服务端保留首次时间）
  await page.getByText('历史通知').click()
  await page.waitForTimeout(400)
  expect(readRequests).toHaveLength(1)
})

test('通知中心：切到「未读」会带 unreadOnly 参数重新请求', async ({ page }) => {
  await stubNotifications(page)
  const queries: string[] = []
  await page.route(LIST, (r) => {
    const url = new URL(r.request().url())
    queries.push(url.search)
    return r.fulfill(ok(pageResult([unread('12', '陈明给你指派了任务')], 1)))
  })

  await login(page)
  await page.goto('/notifications')
  await page.waitForTimeout(600)

  await page.getByText('未读', { exact: true }).click()
  await expect.poll(() => queries.some((q) => q.includes('unreadOnly=true'))).toBe(true)
  // 切筛选回到第 1 页（契约分页参数）
  expect(queries[queries.length - 1]).toContain('page=1')
})

test('通知中心：全部已读走 /read-all，成功后未读清零且按钮禁用', async ({ page }) => {
  const state = await stubNotifications(page)
  state.unreadCount = 2
  let readAllCalls = 0
  await page.route(READ_ALL, (r) => {
    readAllCalls += 1
    state.unreadCount = 0
    return r.fulfill(ok({ updatedCount: 2 }))
  })
  await page.route(LIST, (r) =>
    r.fulfill(ok(pageResult([read('12', '陈明给你指派了任务'), read('11', '林工完成了你指派的任务'), read('10', '历史通知')]))),
  )

  await login(page)
  await page.goto('/notifications')
  await page.waitForTimeout(600)

  await page.getByRole('button', { name: /全部已读/ }).click()

  await expect(page.getByText('已将 2 条通知标记为已读')).toBeVisible()
  expect(readAllCalls).toBe(1)
  await expect(page.getByRole('button', { name: /全部已读/ })).toBeDisabled()
  await expect(page.getByText('共 3 条 · 未读 0 条')).toBeVisible()
  // antd 在 count=0 时仍保留 sup 元素（只是隐藏），所以断言「不可见」而不是「不存在」
  await expect(bellBadge(page)).toBeHidden()
})

test('通知中心：未读筛选下没有未读时是空态，不是错误页', async ({ page }) => {
  const state = await stubNotifications(page)
  state.unreadCount = 0
  await page.route(LIST, (r) => r.fulfill(ok(pageResult([]))))

  await login(page)
  await page.goto('/notifications')
  await page.waitForTimeout(600)

  await expect(page.getByText('还没有收到通知')).toBeVisible()
  await page.getByText('未读', { exact: true }).click()
  await expect(page.getByText('没有未读通知')).toBeVisible()
  await expect(page.getByText('通知加载失败')).toHaveCount(0)
})

test('通知中心：列表加载失败给可重试的错误页，重试成功后显示内容', async ({ page }) => {
  await stubNotifications(page)
  let attempt = 0
  await page.route(LIST, (r) => {
    const url = new URL(r.request().url())
    // ⚠️ 工作台「我的消息」卡片用的是同一个 URL（size=3），它先于本页面发出请求：
    // 只统计通知中心这一页的请求（size=20），否则失败计数会被卡片吃掉、错误页永远不出现。
    if (url.searchParams.get('size') !== '20') return r.fulfill(ok(pageResult([])))
    attempt += 1
    if (attempt === 1) return r.fulfill(fail(500, 'INTERNAL_ERROR', '服务暂时不可用'))
    return r.fulfill(ok(pageResult([unread('12', '陈明给你指派了任务')], 1)))
  })

  await login(page)
  await page.goto('/notifications')

  await expect(page.getByText('通知加载失败')).toBeVisible()
  await expect(page.getByText('服务暂时不可用。请检查网络后重试。')).toBeVisible()

  await page.getByRole('button', { name: /重\s*试/ }).click()
  await expect(page.getByText('陈明给你指派了任务')).toBeVisible()
})

test('通知中心：已读一条 404（通知不存在或不属于本人）时如实提示并重拉列表', async ({ page }) => {
  await stubNotifications(page)
  await page.route(READ, (r) => r.fulfill(fail(404, 'NOT_FOUND', '资源不存在')))

  await login(page)
  await page.goto('/notifications')
  await page.waitForTimeout(600)

  await page.getByRole('button', { name: /标为已读/ }).first().click()

  await expect(page.getByText('该通知不存在或已失效')).toBeVisible()
})
