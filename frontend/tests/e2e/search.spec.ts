import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 全局搜索（顶栏输入 + `/search` 结果页）浏览器测试。
 *
 * 契约：`docs/api/global-search-v1.md`。接口层没有 mock 分支，替身只存在于本文件。
 *
 * 覆盖要点：`q` 必填且去首尾空白、`type` 省略即全部、`size` 每页 20（上限 50）、
 * 结果键是 `type + id`、**按类型跳到对应模块**、空结果与失败路径。
 */

const SEARCH = /\/api\/v1\/search(\?|$)/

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

const employeeHit = { type: 'EMPLOYEE', id: '3', title: '技术部员工', subtitle: 'E003 · 技术部' }
const taskHit = { type: 'WORK_TASK', id: '12', title: '检查测试账号权限', subtitle: '进行中' }
const scheduleHit = { type: 'SCHEDULE', id: '31', title: '项目周会', subtitle: '2026-11-20 14:00' }
const notificationHit = { type: 'NOTIFICATION', id: '11', title: '林工完成了你指派的任务', subtitle: null }

/** 记录每次搜索请求的查询串，用于断言契约参数 */
async function stubSearch(page: Page, records: unknown[], total = records.length) {
  const queries: string[] = []
  await page.route(SEARCH, (r) => {
    queries.push(new URL(r.request().url()).search)
    return r.fulfill(ok(pageResult(records, total)))
  })
  return queries
}

async function login(page: Page) {
  await stubAuthBackend(page)
  await loginAs(page, 'E003')
  await page.waitForURL((url) => url.pathname === '/dashboard')
}

/** 顶栏全局搜索框（结果页里的那个输入框 aria-label 是「搜索关键词」，不会撞） */
function searchBox(page: Page) {
  return page.getByLabel('全局搜索')
}

test('全局搜索：顶栏输入即搜，下拉预览展示类型、标题与副标题', async ({ page }) => {
  const queries = await stubSearch(page, [employeeHit, taskHit, scheduleHit, notificationHit])
  await login(page)

  await searchBox(page).fill('联调')
  await expect(page.locator('.oa-search-hit')).toHaveCount(4)
  // 注意：登录账号（E003）的姓名恰好也是「技术部员工」，顶栏用户区也有这段文字，
  // 所以断言一律限定在搜索结果行内，避免 strict 模式冲突。
  await expect(page.locator('.oa-search-hit').filter({ hasText: '技术部员工' })).toBeVisible()
  await expect(page.getByText('E003 · 技术部')).toBeVisible()
  await expect(page.locator('.oa-search-hit__type').first()).toHaveText('员工')
  await expect(page.getByText('查看全部 4 条结果 →')).toBeVisible()

  // 契约参数：q 去首尾空白、page=1、size=8（下拉预览只要前几条）
  await expect.poll(() => queries.length).toBeGreaterThan(0)
  expect(queries[0]).toContain(`q=${encodeURIComponent('联调')}`)
  expect(queries[0]).toContain('page=1')
  expect(queries[0]).toContain('size=8')
})

test('全局搜索：Ctrl+K 聚焦搜索框', async ({ page }) => {
  await stubSearch(page, [employeeHit])
  await login(page)

  await page.keyboard.press('Control+k')
  await expect(searchBox(page)).toBeFocused()
})

/*
 * 注意：本用例会跳到 /contacts 与 /collab/tasks，这两个模块的接口没有替身 ——
 * 各自的 loader 都会 catch 掉 401（不会触发全局登出），所以用例只断言 URL。
 * 若将来这两个页面对失败改为「登出」，这里要补最小替身。
 */
test('全局搜索：点结果按类型跳对应模块（员工带 employee、任务带 task）', async ({ page }) => {
  await stubSearch(page, [employeeHit, taskHit])
  await login(page)

  await searchBox(page).fill('联调')
  await page.locator('.oa-search-hit').filter({ hasText: '技术部员工' }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/contacts' && url.searchParams.get('employee') === '3')

  await page.goBack()
  await page.waitForTimeout(300)
  await searchBox(page).fill('联调')
  await page.locator('.oa-search-hit').filter({ hasText: '检查测试账号权限' }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/collab/tasks' && url.searchParams.get('task') === '12')
})

test('全局搜索：回车进结果页，列表与筛选都来自契约参数', async ({ page }) => {
  const queries = await stubSearch(page, [employeeHit, taskHit, scheduleHit, notificationHit], 4)
  await login(page)

  await searchBox(page).fill('  联调  ')
  await searchBox(page).press('Enter')

  await expect(page).toHaveURL((url) => url.pathname === '/search' && url.searchParams.get('q') === '联调')
  await expect(page.locator('.oa-search-row')).toHaveCount(4)

  // 结果页请求带默认每页 20 条，且 q 已 trim（预览请求是 size=8，要等结果页那次）
  await expect.poll(() => queries.some((query) => query.includes('size=20'))).toBe(true)
  const resultQuery = queries.find((query) => query.includes('size=20'))!
  expect(resultQuery).toContain(`q=${encodeURIComponent('联调')}`)

  // 类型筛选写进 URL，并按 type 参数重查（契约：省略即全部）。
  // 限定在工具栏内点 label 文案：结果行里的类型标签也叫「员工」，且 antd 的 radio input 是隐藏的。
  await page.locator('.oa-search-page__bar').getByText('员工', { exact: true }).click()
  await expect(page).toHaveURL((url) => url.searchParams.get('type') === 'EMPLOYEE')
  await expect.poll(() => queries.some((query) => query.includes('type=EMPLOYEE'))).toBe(true)
})

test('全局搜索：分页在结果页生效，页码写进 URL', async ({ page }) => {
  const queries = await stubSearch(page, [taskHit], 45)
  await login(page)

  await page.goto('/search?q=任务')
  await page.waitForTimeout(600)
  await expect(page.locator('.ant-pagination')).toBeVisible()

  await page.locator('.ant-pagination-item-2').click()
  await expect(page).toHaveURL((url) => url.searchParams.get('page') === '2')
  await expect.poll(() => queries.some((query) => query.includes('page=2'))).toBe(true)
  // 契约上限 50：分页器不能提供 100/页
  await expect(page.locator('.ant-pagination-options')).toHaveCount(0)
})

test('全局搜索：没有结果给空态，并提示可以放宽筛选', async ({ page }) => {
  await stubSearch(page, [])
  await login(page)

  await page.goto('/search?q=不存在的关键词')
  await page.waitForTimeout(600)

  await expect(page.getByText('没有找到与「不存在的关键词」相关的结果')).toBeVisible()
  await expect(page.getByText('换个关键词，或把类型筛选切回「全部」试试。')).toBeVisible()
})

test('全局搜索：未带关键词进结果页只给引导，不发请求', async ({ page }) => {
  const queries = await stubSearch(page, [])
  await login(page)

  await page.goto('/search')
  await page.waitForTimeout(600)

  await expect(page.getByText('在顶栏搜索框输入关键词开始搜索')).toBeVisible()
  expect(queries).toHaveLength(0)
})

test('全局搜索：失败给可重试的错误页，重试成功后显示结果', async ({ page }) => {
  let attempt = 0
  await page.route(SEARCH, (r) => {
    attempt += 1
    if (attempt === 1) return r.fulfill(fail(500, 'INTERNAL_ERROR', '服务暂时不可用'))
    return r.fulfill(ok(pageResult([employeeHit], 1)))
  })
  await login(page)

  await page.goto('/search?q=联调')
  await expect(page.getByText('搜索失败')).toBeVisible()
  await expect(page.getByText('服务暂时不可用。请稍后重试。')).toBeVisible()

  await page.getByRole('button', { name: /重\s*试/ }).click()
  await expect(page.locator('.oa-search-row').filter({ hasText: '技术部员工' })).toBeVisible()
})

/*
 * 契约红线：搜索**不会**标记通知已读（`docs/api/global-search-v1.md` 末段）。
 * 将来若有人给 NOTIFICATION 结果加「顺手标记已读」，这条必须变红。
 */
test('全局搜索：点通知结果只跳通知中心，不发出任何「标记已读」请求', async ({ page }) => {
  await stubSearch(page, [notificationHit])
  const readCalls: string[] = []
  await page.route(/\/api\/v1\/notifications\/\d+\/read$/, (r) => {
    readCalls.push(r.request().url())
    return r.fulfill(ok(null))
  })
  await page.route(/\/api\/v1\/notifications\/read-all$/, (r) => {
    readCalls.push(r.request().url())
    return r.fulfill(ok({ updatedCount: 0 }))
  })

  await login(page)
  await searchBox(page).fill('联调')
  await page.locator('.oa-search-hit').first().click()
  await page.waitForURL((url) => url.pathname === '/notifications', { timeout: 15000 })
  await page.waitForTimeout(800)

  expect(readCalls).toEqual([])
})
