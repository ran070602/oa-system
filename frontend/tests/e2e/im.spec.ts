import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 即时通讯（`/im`）浏览器测试。
 *
 * 契约：`docs/api/im-v1.md`。接口层没有 mock 分支，替身只存在于本文件。
 * WebSocket 用 Playwright 的 `page.routeWebSocket` 接住：这样 READY / CHANGED
 * 两种帧都是确定性事件，能真正测「收到提示后回服务端同步」这条链路。
 *
 * 覆盖的契约要点：id / 序号是十进制字符串、`CHANGED` 只是提示、发送幂等键
 * `clientMessageId`、已读只前进且只在消息实际展示时上报、404 表示无权或不存在。
 */

const CONVERSATIONS = /\/api\/v1\/im\/conversations(\?|$)/
const UNREAD = /\/api\/v1\/im\/unread$/
const MESSAGES = /\/api\/v1\/im\/conversations\/(\d+)\/messages/
const READ = /\/api\/v1\/im\/conversations\/(\d+)\/read$/
const DIRECT = /\/api\/v1\/im\/conversations\/direct$/
const RECALL = /\/api\/v1\/im\/messages\/(\d+)\/recall$/

function ok(data: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }) }
}
function fail(status: number, code: string, message: string) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data: null }) }
}
const pageResult = (records: unknown[], total = records.length) => ({ page: 1, size: 30, total, records })

const PEER_ID = '2'
const CONVERSATION_ID = '7'

/** 会话：未读 2，最后一条是对方发来的文字 */
const conversation = {
  id: CONVERSATION_ID,
  peerId: PEER_ID,
  peerName: '技术部负责人',
  lastSequence: '3',
  readSequence: '1',
  unread: 2,
  lastContent: '出差申请已经批了',
  lastRecalled: false,
  updatedAt: new Date().toISOString(),
}

const now = new Date().toISOString()
const messagesFixture = [
  { id: '11', sequence: '1', senderId: PEER_ID, clientMessageId: 'c1', content: '出差申请已经批了', sentAt: now, recalledAt: null, readByPeer: false },
  { id: '12', sequence: '2', senderId: '3', clientMessageId: 'c2', content: '明天上午提报销单', sentAt: now, recalledAt: null, readByPeer: true },
  { id: '13', sequence: '3', senderId: PEER_ID, clientMessageId: 'c3', content: '好，记得带行程单', sentAt: now, recalledAt: null, readByPeer: false },
]

/** 把 IM 的 HTTP 端点全部替身掉；`overrides` 可覆盖单个端点 */
async function stubIm(page: Page, overrides: { conversations?: unknown[]; total?: number } = {}) {
  await page.route(UNREAD, (r) => r.fulfill(ok(0)))
  await page.route(CONVERSATIONS, (r) =>
    r.fulfill(ok(pageResult(overrides.conversations ?? [conversation], overrides.total ?? 1))),
  )
  await page.route(MESSAGES, (r) => r.fulfill(ok(messagesFixture)))
  await page.route(READ, (r) => r.fulfill(ok(null)))
}

async function login(page: Page) {
  await stubAuthBackend(page)
  await loginAs(page, 'E003')
  await page.waitForURL((url) => url.pathname === '/dashboard')
}

/** 侧栏「即时通讯」现在是可点入口（不再是「待开放」），这里也从侧栏进入，顺带验证导航改动 */
async function openImBySidebar(page: Page) {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("即时通讯")').first().click()
  await page.waitForURL((url) => url.pathname === '/im')
}

test('即时通讯：从侧栏进入，会话列表与未读角标都来自接口', async ({ page }) => {
  await page.route(UNREAD, (r) => r.fulfill(ok(2)))
  await page.route(CONVERSATIONS, (r) => r.fulfill(ok(pageResult([conversation], 1))))
  await page.route(MESSAGES, (r) => r.fulfill(ok(messagesFixture)))
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  await login(page)

  // 未读指示器只放侧栏（顶栏铃铛留给通知中心），且是**纯小圆点**：不带数字
  const dot = page.locator('.oa-sider__item-dot').first()
  await expect(dot).toBeVisible()
  await expect(dot).toHaveText('')

  /*
   * 圆点样式回归（用户要求「纯小圆点、不带数字、位置靠右」）：
   * - 背景是主题里的柔和红（`--oa-semantic-error` = #c8443c），不是 antd 默认的亮红 #ff4d4f；
   * - 必须贴在条目**右端**（距条目右边界的距离远小于距文字的距离）；
   * - 条数不丢：挂在 title / aria-label 上（悬停可见、读屏可读）。
   */
  const dotInfo = await dot.evaluate((el) => {
    const item = el.closest('.ant-menu-item') as HTMLElement
    const label = item?.querySelector('.oa-sider__item-label') as HTMLElement | null
    const box = el.getBoundingClientRect()
    const itemBox = item.getBoundingClientRect()
    return {
      background: getComputedStyle(el).backgroundColor,
      width: Math.round(box.width),
      height: Math.round(box.height),
      title: el.getAttribute('title') ?? '',
      ariaLabel: el.getAttribute('aria-label') ?? '',
      gapAfterLabel: label ? Math.round(box.left - label.getBoundingClientRect().right) : -1,
      gapToItemRight: Math.round(itemBox.right - box.right),
    }
  })
  expect(dotInfo.background).toBe('rgb(200, 68, 60)')
  expect(dotInfo.width).toBe(8)
  expect(dotInfo.height).toBe(8)
  // 靠右：到条目右端的距离明显小于到文字的距离
  expect(dotInfo.gapToItemRight).toBeLessThan(dotInfo.gapAfterLabel)
  expect(dotInfo.title).toContain('2')
  expect(dotInfo.ariaLabel).toContain('2')

  await openImBySidebar(page)
  await expect(page.getByText('技术部负责人').first()).toBeVisible()
  await expect(page.getByText('出差申请已经批了').first()).toBeVisible()
  await expect(page.getByText('共 1 个')).toBeVisible()
})

test('即时通讯：没有会话时给出空态与去通讯录的入口', async ({ page }) => {
  await stubIm(page, { conversations: [], total: 0 })
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  await login(page)
  await openImBySidebar(page)

  await expect(page.getByText('还没有会话')).toBeVisible()
  // 列表与右侧空态都有「去通讯录」入口，这里只看左栏那一个
  await expect(
    page.getByRole('region', { name: '会话列表' }).getByRole('button', { name: '去组织通讯录找同事' }),
  ).toBeVisible()
  await expect(page.getByText('选择左侧的一个会话开始聊天')).toBeVisible()
})

test('即时通讯：深链打开会话，消息按序号渲染，已读上报最大可见序号', async ({ page }) => {
  await stubIm(page)
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  await login(page)

  const readRequest = page.waitForRequest((request) => request.url().endsWith(`/im/conversations/${CONVERSATION_ID}/read`))
  await page.goto(`/im/${CONVERSATION_ID}`)
  await page.waitForURL((url) => url.pathname === `/im/${CONVERSATION_ID}`)

  // 三条消息都在可视区内 → 气泡与已读/未读标记按契约字段渲染
  await expect(page.getByText('出差申请已经批了').first()).toBeVisible()
  await expect(page.getByText('明天上午提报销单').first()).toBeVisible()
  await expect(page.getByText('已读').first()).toBeVisible()

  // 只上报「已实际展示」的最大序号（3），不是会话里的更大序号
  const request = await readRequest
  expect(request.postDataJSON()).toEqual({ sequence: '3' })
})

test('即时通讯：发送失败保留内容与原 clientMessageId，重试复用同一个 id', async ({ page }) => {
  await stubIm(page)
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  const sentIds: string[] = []
  let attempt = 0
  await page.route(MESSAGES, async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill(ok(messagesFixture))
    const body = route.request().postDataJSON() as { clientMessageId: string; content: string }
    sentIds.push(body.clientMessageId)
    attempt += 1
    if (attempt === 1) return route.fulfill(fail(500, 'INTERNAL_ERROR', '服务暂时不可用'))
    return route.fulfill(
      ok({
        id: '21',
        sequence: '4',
        senderId: '3',
        clientMessageId: body.clientMessageId,
        content: body.content,
        sentAt: new Date().toISOString(),
        recalledAt: null,
        readByPeer: false,
      }),
    )
  })

  await login(page)
  await page.goto(`/im/${CONVERSATION_ID}`)
  await page.getByPlaceholder('输入消息').fill('行程单我放共享盘了')
  // antd 会在两个汉字的按钮文案里插一个空格，所以按正则匹配（与既有 spec 同一写法）
  await page.getByRole('button', { name: /发\s*送/ }).click()

  // 失败：内容留在流里，提示只有「发送失败」四个字
  await expect(page.getByRole('button', { name: '发送失败' })).toBeVisible()

  await page.getByRole('button', { name: '发送失败' }).click()
  await expect(page.getByText('行程单我放共享盘了')).toBeVisible()
  await expect(page.getByRole('button', { name: '发送失败' })).toHaveCount(0)

  // 幂等键：两次请求必须是同一个 clientMessageId（小写 UUID v4）
  expect(sentIds).toHaveLength(2)
  expect(sentIds[0]).toBe(sentIds[1])
  expect(sentIds[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('即时通讯：能撤回自己的消息，撤回后显示撤回提示', async ({ page }) => {
  const mine = messagesFixture[1]!
  await page.route(UNREAD, (r) => r.fulfill(ok(0)))
  await page.route(CONVERSATIONS, (r) => r.fulfill(ok(pageResult([conversation], 1))))
  let recalled = false
  const recalledFixture = [
    messagesFixture[0]!,
    { ...mine, content: null, recalledAt: new Date().toISOString() },
    messagesFixture[2]!,
  ]
  await page.route(MESSAGES, (r) => r.fulfill(ok(recalled ? recalledFixture : messagesFixture)))
  await page.route(RECALL, (r) => {
    recalled = true
    return r.fulfill(ok(null))
  })
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  await login(page)
  await page.goto(`/im/${CONVERSATION_ID}`)

  // 撤回入口只在自己的、且还在 2 分钟窗口内的消息上出现
  const recallRequest = page.waitForRequest((request) => request.url().endsWith('/im/messages/12/recall'))
  // 先点消息下方那个「撤回」（自定义 button，文案无空格），再点确认气泡里的「撤 回」（antd 会插空格）
  await page.getByRole('button', { name: '撤回' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: /撤\s*回/ }).click()
  await recallRequest

  await expect(page.getByText('你撤回了一条消息')).toBeVisible()
})

test('即时通讯：收到 CHANGED 提示后重新拉取未读数', async ({ page }) => {
  let unread = 0
  await page.route(UNREAD, (r) => r.fulfill(ok(unread)))
  await page.route(CONVERSATIONS, (r) => r.fulfill(ok(pageResult([conversation], 1))))
  await page.route(MESSAGES, (r) => r.fulfill(ok(messagesFixture)))

  let socket: { send: (data: string) => void } | null = null
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    socket = { send: (data: string) => ws.send(data) }
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  await login(page)
  await expect(page.locator('.oa-sider__item-dot')).toHaveCount(0)

  // 服务端只推「有事发生」，客户端必须回服务端同步（这里未读数变成 5）
  unread = 5
  await expect
    .poll(() => {
      socket?.send(JSON.stringify({ type: 'CHANGED' }))
      // 圆点不带数字：条数看 title / aria-label
      return page.locator('.oa-sider__item-dot').first().getAttribute('title').catch(() => null)
    }, { timeout: 10_000 })
    .toContain('5')
})

test('即时通讯：无权或已不存在的会话返回 404 时如实提示并可返回列表', async ({ page }) => {
  await page.route(UNREAD, (r) => r.fulfill(ok(0)))
  await page.route(CONVERSATIONS, (r) => r.fulfill(ok(pageResult([conversation], 1))))
  await page.route(MESSAGES, (r) => r.fulfill(fail(404, 'NOT_FOUND', '会话不存在')))
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  await login(page)
  await page.goto(`/im/${CONVERSATION_ID}`)

  await expect(page.getByText('会话不存在或你无权访问')).toBeVisible()
  await page.getByRole('button', { name: '返回会话列表' }).click()
  await page.waitForURL((url) => url.pathname === '/im')
  await expect(page.getByText('选择左侧的一个会话开始聊天')).toBeVisible()
})
