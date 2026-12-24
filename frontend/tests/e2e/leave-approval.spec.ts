import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'
import { stubStaffApplicationsEmpty } from './support/staff-applications'
import { stubExpenseApplicationsEmpty } from './support/expense-applications'

/**
 * 请假审批第二批：详情 / 同意 / 驳回 / 撤回 / 已办 的界面准备测试。
 *
 * **测试替身说明**：第二批接口后端尚未实现。替身只存在于本文件（Playwright `page.route`），
 * 产品代码没有任何 mock 分支；这些调用会拿到 404，页面必须如实显示「接口尚未接通」。
 * 登录同样由替身扮演（`support/auth.ts`）：前端已删除运行时 Mock 模式。
 *
 * **页面形态（已改成「左卡片列表 + 右详情面板」，不再有「查看」按钮与抽屉）**：
 * - 列表加载后**自动选中第一行**并在右栏请求详情，所以右栏内容不需要点击就会出现；
 *   要切到第 N 张卡片用 `page.getByTestId('approval-card').nth(N).click()`。
 * - 右栏断言先收窄到 `page.getByTestId('approval-detail')`；审批流程收窄到
 *   `page.getByTestId('approval-process')`（自绘轨道，**没有** `.ant-timeline` / `.ant-drawer-body`）。
 *   卡片与右栏会出现同名文本（「我的办理」「申请状态」「9 小时」…），不收窄会触发 strict 模式报错。
 *
 * 注意：Ant Design 会给**两个汉字**的按钮自动插入空格，所以按钮的可访问名是「同 意」「驳 回」，
 * 定位按钮时用正则 /同\s*意/，不要用精确字符串。
 */

const TASKS_URL = /\/api\/v1\/approval-tasks/
const COMPLETE_URL = /\/api\/v1\/approval-tasks\/.+\/complete$/
const MINE_URL = /\/api\/v1\/leave-applications\?/
const DETAIL_URL = /\/api\/v1\/leave-applications\/[^/?]+$/
const WITHDRAW_URL = /\/api\/v1\/leave-applications\/.+\/withdraw$/

function fulfilled(data: unknown) {
  return JSON.stringify({ code: 'OK', message: '成功', data, traceId: 'test-trace' })
}
function failed(status: number, code: string, message: string, data: unknown = null) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data }) }
}

const EMPTY_PAGE = { page: 1, size: 10, total: 0, records: [] }

const todoRow = {
  applicationId: '15',
  taskId: 'TASK-9',
  businessType: 'leave',
  leaveType: 'PERSONAL',
  applicantId: '3',
  applicantName: '技术部员工',
  departmentName: '技术部',
  startTime: '2049-05-10T09:00+08:00',
  endTime: '2049-05-13T09:00+08:00',
  durationHours: 72,
  reason: 'integration fixture',
  status: 'PENDING',
  submittedAt: '2026-11-06T16:47:49.702+08:00',
  currentNode: { nodeKey: 'firstApproval', nodeName: '一级审批', assigneeName: '技术部负责人' },
  allowedActions: ['APPROVE', 'REJECT'],
  taskCreatedAt: '2026-11-06T16:47:49.702+08:00',
}

const doneRow = {
  applicationId: '15',
  taskId: 'TASK-OLD',
  businessType: 'leave',
  leaveType: 'ANNUAL',
  applicantId: '5',
  applicantName: '行政专员',
  departmentName: '总部',
  startTime: '2049-06-01T09:00+08:00',
  endTime: '2049-06-01T18:00+08:00',
  durationHours: 9,
  reason: '年假出行',
  status: 'APPROVED',
  submittedAt: '2026-11-05T10:00:00+08:00',
  currentNode: null,
  allowedActions: [],
  action: 'APPROVE',
  handledAt: '2026-11-05T11:20:00+08:00',
  comment: '同意',
}

/** 左栏第二行：申请编号、假别、事由都与 todoRow 不同，用来验证「点卡片换右栏」 */
const secondRow = {
  applicationId: 'APP-2002',
  taskId: 'TASK-12',
  businessType: 'leave',
  leaveType: 'SICK',
  applicantId: '7',
  applicantName: '市场部员工',
  departmentName: '市场部',
  startTime: '2049-07-01T09:00+08:00',
  endTime: '2049-07-01T18:00+08:00',
  durationHours: 9,
  reason: '第二条申请的事由',
  status: 'PENDING',
  submittedAt: '2026-11-06T18:00:00+08:00',
  currentNode: { nodeKey: 'secondApproval', nodeName: '二级审批', assigneeName: '市场部负责人' },
  allowedActions: ['APPROVE', 'REJECT'],
  taskCreatedAt: '2026-11-06T18:00:00+08:00',
}

async function openApprovalTab(page: Page, tab: '待我审批' | '我的申请' | '我已审批') {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("审批中心")').first().click()
  await expect(page).toHaveURL((url) => url.pathname.startsWith('/approvals/'))
  if (tab !== '待我审批') await page.getByRole('tab', { name: tab }).click()
}

/**
 * 打开审批中心的三工作台之一，并等左栏出现卡片（列表已加载、右栏已自动选中第一行）。
 * 后续断言一律用 testid 收窄，不做全页文本匹配。
 */
async function openWithCards(page: Page, tab: '待我审批' | '我的申请' | '我已审批') {
  await openApprovalTab(page, tab)
  await expect(page.getByTestId('approval-card')).toHaveCount(1)
}

/** 弹窗（同意 / 驳回）——作用域收窄，避免和右栏底部的同名操作按钮混淆 */
function actionDialog(page: Page) {
  return page.locator('.ant-modal-content')
}

/** 默认替身：拦掉所有请假/审批接口，避免请求被代理打到真实后端而触发认证恢复 */
// 审批中心已合并三类业务：出差与差旅报销的端点也必须默认拦住，
// 否则请求会被 Vite 代理打到真实后端 → 401 → 登出，整页测试全部连锁失败。
const TRIP_TODO_URL = /\/api\/v1\/business-trips\/todo/
const TRIP_MINE_URL = /\/api\/v1\/business-trips\?/
const TRIP_DONE_URL = /\/api\/v1\/business-trips\/done/
const TRIP_DETAIL_URL = /\/api\/v1\/business-trips\/\d+$/
const EXPENSE_TODO_URL = /\/api\/v1\/travel-expenses\/todo/
const EXPENSE_MINE_URL = /\/api\/v1\/travel-expenses\?/
const EXPENSE_DONE_URL = /\/api\/v1\/travel-expenses\/done/
const EXPENSE_DETAIL_URL = /\/api\/v1\/travel-expenses\/\d+$/
test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await page.route(TASKS_URL, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(EMPTY_PAGE) }))
  await page.route(MINE_URL, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(EMPTY_PAGE) }))
  await page.route(DETAIL_URL, (r) => r.fulfill(failed(404, 'NOT_FOUND', '不存在')))
      // 三类业务合并后，每个页签都会同时请求三个来源
      const emptyTrip = { status: 200, contentType: 'application/json', body: fulfilled(EMPTY_PAGE) }
      await page.route(TRIP_TODO_URL, (r) => r.fulfill(emptyTrip))
      await page.route(TRIP_MINE_URL, (r) => r.fulfill(emptyTrip))
      await page.route(TRIP_DONE_URL, (r) => r.fulfill(emptyTrip))
      await page.route(TRIP_DETAIL_URL, (r) => r.fulfill(failed(404, 'NOT_FOUND', '不存在')))
      await page.route(EXPENSE_TODO_URL, (r) => r.fulfill(emptyTrip))
      await page.route(EXPENSE_MINE_URL, (r) => r.fulfill(emptyTrip))
      await page.route(EXPENSE_DONE_URL, (r) => r.fulfill(emptyTrip))
      await page.route(EXPENSE_DETAIL_URL, (r) => r.fulfill(failed(404, 'NOT_FOUND', '不存在')))
  // 人事三类（加班/转正/离职）也要兜住，否则每个页签都会多出三个失败来源
  await stubStaffApplicationsEmpty(page)
  await stubExpenseApplicationsEmpty(page)
})

test('我已审批：渲染真实已办行，且「我的办理」与「申请状态」分开显示', async ({ page }) => {
  await page.route(TASKS_URL, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [doneRow] }) }),
  )
  await loginAs(page, 'E003')
  await openWithCards(page, '我已审批')

  // 左栏卡片：已办行的假别 + 时长 + 事由
  const card = page.getByTestId('approval-card')
    // 左栏卡片：标题只写业务名（子类型与时长在右栏详情）
    await expect(card.getByText('请假', { exact: true })).toBeVisible()
  await expect(card.getByText('年假出行')).toBeVisible()
  await expect(card.getByText('已通过')).toBeVisible()

  // 右栏（列表加载后自动选中第一行）：两个维度分开显示
  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByText('我的办理')).toBeVisible()
  await expect(detail.getByText('申请状态')).toBeVisible()
  // 字段值收窄到 descriptions 的取值区：卡片/头部也会出现同名文本，不收窄会撞 strict 模式
  const fieldValues = detail.locator('.ant-descriptions-item-content')
  // 右栏「假别」= 真实已办行的假别
  await expect(fieldValues.getByText('年假', { exact: true })).toBeVisible()
    // 时长从卡片移到详情后仍要有（保持原有覆盖）
    await expect(fieldValues.getByText('9 小时')).toBeVisible()
  // 我这次办的结果
  await expect(fieldValues.getByText('同意')).toBeVisible()
  // 申请最终状态（另一个维度）
  await expect(fieldValues.getByText('已通过')).toBeVisible()
  await expect(detail.getByText('2026-11-05 11:20')).toBeVisible()
})

test('我已审批：接口未接通时如实提示，不摆演示数据', async ({ page }) => {
  await page.route(TASKS_URL, (r) => r.fulfill(failed(404, 'NOT_FOUND', '不存在')))
  await loginAs(page, 'E003')
  await openApprovalTab(page, '我已审批')

  await expect(page.getByText('接口尚未接通')).toBeVisible()
  await expect(page.getByText('年假')).toHaveCount(0)
  await expect(page.getByTestId('approval-card')).toHaveCount(0)
})

test('详情接口未接通：右栏如实说明，并明确历史与动作不可用', async ({ page }) => {
  await page.route(TASKS_URL, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [todoRow] }) }),
  )
  await loginAs(page, 'E003')
  // 列表加载后自动选中第一行并请求详情，不需要再点「查看」
  await openWithCards(page, '待我审批')

  const detail = page.getByTestId('approval-detail')
  // 右栏的说明来自该业务的错误分类器（不再硬编码）：404 归为「接口尚未接通」，并回显服务端原因
  await expect(detail.getByText('接口尚未接通：后端还没有提供请假接口（404），本页暂时无法提交或查询。')).toBeVisible()
  await expect(detail.getByText('详情接口尚未接通，暂不展示历史')).toBeVisible()
  // 未接通时不渲染审批流程轨道（不臆造历史）
  await expect(page.getByTestId('approval-process')).toHaveCount(0)
  // 列表自带的可执行动作仍然可用（服务端在列表里已返回）
  await expect(detail.getByRole('button', { name: /驳\s*回/ })).toBeVisible()
})

test('详情接通：渲染审批历史时间线', async ({ page }) => {
  await page.route(TASKS_URL, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [todoRow] }) }),
  )
  await page.route(DETAIL_URL, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({
        application: todoRow,
        currentNode: todoRow.currentNode,
        history: [
          { action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-06T16:47:49.702+08:00', comment: null },
          { action: 'APPROVE', actorName: '技术部负责人', nodeName: '一级审批', occurredAt: '2026-11-06T17:10:00+08:00', comment: '已知悉，请按时返岗' },
        ],
        currentTask: { taskId: 'TASK-9', nodeKey: 'secondApproval', nodeName: '二级审批' },
        allowedActions: ['APPROVE', 'REJECT'],
      }),
    }),
  )
  await loginAs(page, 'E003')
  await openWithCards(page, '待我审批')

  // 流程轨道是自绘的（没有 .ant-timeline），收窄到 testid 后按步骤断言：
  // 「技术部负责人」「一级审批」在流程里会出现两次（已办步骤 + 当前节点），
  // 在轨道整层直接 getByText 会撞 strict 模式。
  const process = page.getByTestId('approval-process')
  await expect(process).toBeVisible()
  const steps = process.locator('li')

  const submitted = steps.nth(0)
  await expect(submitted.getByText('提交申请')).toBeVisible()
  await expect(submitted.getByText('技术部员工')).toBeVisible()

  const approved = steps.nth(1)
  await expect(approved.getByText('技术部负责人')).toBeVisible()
  await expect(approved.getByText('一级审批')).toBeVisible()
  await expect(approved.getByText('同意')).toBeVisible()
  await expect(approved.getByText('已知悉，请按时返岗')).toBeVisible()

  // 当前节点：契约里只有历史 + 当前节点，不臆造未到达的审批人
  await expect(steps.nth(2).getByText('审批中')).toBeVisible()
})

test('我已审批（办结）：结束条是独立 div「流程已结束 · 已通过」，不计入 li 步骤', async ({ page }) => {
  await page.route(TASKS_URL, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [doneRow] }) }),
  )
  await page.route(DETAIL_URL, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({
        application: doneRow,
        // 办结：currentNode 为 null
        currentNode: null,
        history: [
          { action: 'SUBMIT', actorName: '行政专员', nodeName: null, occurredAt: '2026-11-05T10:00:00+08:00', comment: null },
          { action: 'APPROVE', actorName: '总部负责人', nodeName: '部门负责人审批', occurredAt: '2026-11-05T11:20:00+08:00', comment: null },
        ],
        currentTask: null,
        allowedActions: [],
      }),
    }),
  )
  await loginAs(page, 'E003')
  await openWithCards(page, '我已审批')

  const process = page.getByTestId('approval-process')
  await expect(process).toBeVisible()
  // 步骤只来自 history：办结时不再补造「当前节点」，所以 li 数量 = history 长度
  const steps = process.locator('li')
  await expect(steps).toHaveCount(2)
  await expect(steps.nth(0).getByText('提交申请')).toBeVisible()
  await expect(steps.nth(1).getByText('同意')).toBeVisible()

  // 结束条是 <ol> 的兄弟 div，文案「流程已结束 · <最终状态>」
  const endBar = process.locator('.oa-process__end')
  await expect(endBar).toBeVisible()
  await expect(endBar).toHaveText('流程已结束 · 已通过')
  await expect(endBar).toHaveJSProperty('tagName', 'DIV')
  // 它既不是 li、也不在 <ol> 里 —— 这条同时保护上面 steps.nth(i) 的稳定性
  await expect(process.locator('li.oa-process__end')).toHaveCount(0)
  await expect(process.locator('ol .oa-process__end')).toHaveCount(0)
})

test('左栏点第二张卡片：右栏切到该行，并按该行的 applicationId 重新请求详情', async ({ page }) => {
  const detailUrls: string[] = []
  await page.route(TASKS_URL, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ ...EMPTY_PAGE, total: 2, records: [todoRow, secondRow] }),
    }),
  )
  await page.route(DETAIL_URL, (r) => {
    detailUrls.push(r.request().url())
    return r.fulfill(failed(404, 'NOT_FOUND', '不存在'))
  })
  await loginAs(page, 'E003')
  await openApprovalTab(page, '待我审批')

  const cards = page.getByTestId('approval-card')
  await expect(cards).toHaveCount(2)
  const detail = page.getByTestId('approval-detail')

  // 列表加载后自动选中第一行
  await expect(detail.getByText(/申请编号\s*15/)).toBeVisible()
  await expect(detail.getByText('integration fixture')).toBeVisible()
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'true')
  await expect(cards.nth(1)).toHaveAttribute('aria-pressed', 'false')

  // 点第 2 张卡片 → 右栏整块换成第 2 行，第 1 行的内容不再残留
  await cards.nth(1).click()
  await expect(detail.getByText(/申请编号\s*APP-2002/)).toBeVisible()
  await expect(detail.getByText('第二条申请的事由')).toBeVisible()
  await expect(detail.getByText('integration fixture')).toHaveCount(0)
  // 选中态跟着走（左右两栏不能各选各的）
  await expect(cards.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(cards.nth(0)).toHaveAttribute('aria-pressed', 'false')
  // 右栏必须按被点卡片自己的 applicationId 重新请求详情，不能沿用上一行的详情
  await expect.poll(() => detailUrls.some((url) => url.endsWith('/leave-applications/APP-2002'))).toBe(true)
})

test('分页回退：末页变空但 total > 0 时自动回退到有数据的页并重载', async ({ page }) => {
  // 共 11 条、每页 10 条 → 第 2 页只有 1 条；刷新后第 2 页的最后一条已被办掉（该页空、total 变 10）
  //
  // ⚠️ 替身必须**按 page/size 真实切片**：审批中心合并三类业务后，取第 N 页需要向每个来源
  // 请求「前 N*size 条」（一次请求 size=need），不再逐页翻。若替身固定在 page=1 只回 1 条，
  // 与它自己声称的 total 自相矛盾，测的就不是真实行为了。
  let shrunk = false
  const allRows = Array.from({ length: 11 }, (_, i) => ({
    ...todoRow,
    applicationId: `APP-20${String(i + 1).padStart(2, '0')}`,
    taskId: `TASK-${i + 1}`,
  }))
  const requestedSearches: string[] = []
  await page.route(TASKS_URL, (r) => {
    const url = new URL(r.request().url())
    const current = Number(url.searchParams.get('page') ?? '1')
    const size = Number(url.searchParams.get('size') ?? '10')
    requestedSearches.push(url.search)
    const source = shrunk ? allRows.slice(0, 10) : allRows
    const start = (current - 1) * size
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({
        page: current,
        size,
        total: source.length,
        records: source.slice(start, start + size),
      }),
    })
  })
  await loginAs(page, 'E003')
  await openApprovalTab(page, '待我审批')

  const cards = page.getByTestId('approval-card')
  const detail = page.getByTestId('approval-detail')
  // 第 1 页 = 全局前 10 条
  await expect(cards).toHaveCount(10)
  await expect(detail.getByText(/申请编号\s*APP-2001/)).toBeVisible()
  await expect(page.getByText('共 11 条')).toBeVisible()

  // 翻到第 2 页（这一页只有第 11 条）
  await page.locator('.ant-pagination-item-2').click()
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2')
  await expect(cards).toHaveCount(1)
  await expect(detail.getByText(/申请编号\s*APP-2011/)).toBeVisible()

  // 第 2 页的最后一条被办掉：这一页返回空，但 total 仍 > 0
  shrunk = true
  await page.getByRole('button', { name: '刷新列表与详情' }).click()

  // 不能停在「空列表 + total > 0」的矛盾状态：自动回退到第 1 页并重新加载
  await expect(cards).toHaveCount(10)
  await expect(detail.getByText(/申请编号\s*APP-2001/)).toBeVisible()
  await expect(page.getByText('当前没有待处理的申请')).toHaveCount(0)
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('1')
  await expect(page.getByText('共 10 条')).toBeVisible()
  // 回退后确实按第 1 页重新拉取过（不是只改了分页组件的高亮）
  await expect.poll(() => requestedSearches[requestedSearches.length - 1]?.includes('page=1') ?? false).toBe(true)
})

test('同意：意见选填，留空也能提交，且成功后重新读取列表', async ({ page }) => {
  let listCalls = 0
  let completeBody: unknown = null
  let completeUrl = ''
  await page.route(TASKS_URL, (r) => {
    listCalls += 1
    return r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [todoRow] }) })
  })
  await page.route(COMPLETE_URL, (r) => {
    completeUrl = r.request().url()
    completeBody = r.request().postDataJSON()
    return r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(null) })
  })
  await loginAs(page, 'E003')
  await openWithCards(page, '待我审批')
  const before = listCalls
  await page.getByTestId('approval-detail').getByRole('button', { name: /同\s*意/ }).click()

  await actionDialog(page).getByRole('button', { name: /同\s*意/ }).click() // 弹窗确认
  await expect(page.getByText('同意已提交')).toBeVisible()
  // 办理用的是待办行真实的 taskId（TASK-9），不能拿 applicationId（15）顶上
  expect(completeUrl).toMatch(/\/api\/v1\/approval-tasks\/TASK-9\/complete$/)
  // 意见选填：留空时不应带 comment 字段
  expect(completeBody).toEqual({ action: 'APPROVE' })
  // toast 先出现、重新读取随后才发起，即时断言会偶发失败 —— 用可重试的 poll
  await expect.poll(() => listCalls).toBeGreaterThan(before)
})

test('驳回：意见必填，空白被拦下且不发起请求', async ({ page }) => {
  let completeCalls = 0
  await page.route(TASKS_URL, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [todoRow] }) }),
  )
  await page.route(COMPLETE_URL, (r) => {
    completeCalls += 1
    return r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(null) })
  })
  await loginAs(page, 'E003')
  await openWithCards(page, '待我审批')
  await page.getByTestId('approval-detail').getByRole('button', { name: /驳\s*回/ }).click()

  const dialog = actionDialog(page)
  await expect(dialog.getByText('驳回意见（必填）')).toBeVisible()
  // 只输空格也算空白
  await dialog.getByRole('textbox').fill('   ')
  await dialog.getByRole('button', { name: /驳\s*回/ }).click()
  await expect(dialog.getByText('驳回时必须填写审批意见')).toBeVisible()
  expect(completeCalls).toBe(0)
  // 弹窗没有关闭
  await expect(dialog).toBeVisible()
})

test('驳回：填写意见后提交，请求体带 comment', async ({ page }) => {
  let completeBody: unknown = null
  await page.route(TASKS_URL, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [todoRow] }) }),
  )
  await page.route(COMPLETE_URL, (r) => {
    completeBody = r.request().postDataJSON()
    return r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(null) })
  })
  await loginAs(page, 'E003')
  await openWithCards(page, '待我审批')
  await page.getByTestId('approval-detail').getByRole('button', { name: /驳\s*回/ }).click()

  const dialog = actionDialog(page)
  await dialog.getByRole('textbox').fill('材料不齐，请补充')
  await dialog.getByRole('button', { name: /驳\s*回/ }).click()

  await expect(page.getByText('驳回已提交')).toBeVisible()
  expect(completeBody).toEqual({ action: 'REJECT', comment: '材料不齐，请补充' })
})

test('办理接口未接通：如实提示，不谎报操作成功', async ({ page }) => {
  await page.route(TASKS_URL, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [todoRow] }) }),
  )
  await page.route(COMPLETE_URL, (r) => r.fulfill(failed(404, 'NOT_FOUND', '不存在')))
  await loginAs(page, 'E003')
  await openWithCards(page, '待我审批')
  await page.getByTestId('approval-detail').getByRole('button', { name: /同\s*意/ }).click()
  await actionDialog(page).getByRole('button', { name: /同\s*意/ }).click()

  await expect(page.getByText('审批接口尚未接通，本次操作未提交')).toBeVisible()
  await expect(page.getByText('同意已提交')).toHaveCount(0)
})

test('状态竞争（409）：提示并刷新，不自行推断最终状态', async ({ page }) => {
  let listCalls = 0
  await page.route(TASKS_URL, (r) => {
    listCalls += 1
    return r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [todoRow] }) })
  })
  await page.route(COMPLETE_URL, (r) => r.fulfill(failed(409, 'TASK_ALREADY_PROCESSED', '任务已被处理')))
  await loginAs(page, 'E003')
  await openWithCards(page, '待我审批')
  const before = listCalls
  await page.getByTestId('approval-detail').getByRole('button', { name: /同\s*意/ }).click()
  await actionDialog(page).getByRole('button', { name: /同\s*意/ }).click()

  await expect(page.getByText(/任务状态已变化/)).toBeVisible()
  // 同样先弹提示再重读，用可重试的 poll（首轮侥幸通过，竞态与另两处同类）
  await expect.poll(() => listCalls).toBeGreaterThan(before)
})

test('撤回：二次确认后提交，成功后列表与右栏一起刷新', async ({ page }) => {
  let withdrawCalls = 0
  let listCalls = 0
  let detailCalls = 0
  /** 撤回成功后服务端状态变化：单据变「已撤回」，不再返回任何可执行动作 */
  let withdrawn = false
  await page.route(MINE_URL, (r) => {
    listCalls += 1
    const row = withdrawn
      ? { ...todoRow, taskId: null, taskCreatedAt: null, status: 'WITHDRAWN', currentNode: null, allowedActions: [] }
      : { ...todoRow, taskId: null, taskCreatedAt: null, allowedActions: ['WITHDRAW'] }
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [row] }),
    })
  })
  await page.route(DETAIL_URL, (r) => {
    detailCalls += 1
    return r.fulfill(failed(404, 'NOT_FOUND', '不存在'))
  })
  await page.route(WITHDRAW_URL, (r) => {
    withdrawCalls += 1
    withdrawn = true
    return r.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(null) })
  })
  await loginAs(page, 'E003')
  await openWithCards(page, '我的申请')
  // 自动选中第一行时已经请求过一次详情
  await expect.poll(() => detailCalls).toBeGreaterThan(0)
  const listBefore = listCalls
  const detailBefore = detailCalls
  const detail = page.getByTestId('approval-detail')
  await detail.getByRole('button', { name: '撤回申请' }).click()

  await expect(page.getByText('确认撤回这笔申请？')).toBeVisible()
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: '确认撤回' }).click()

  await expect(page.getByText('申请已撤回')).toBeVisible()
  expect(withdrawCalls).toBe(1)
  // toast 先出现、重新读取随后才发起，即时断言会偶发失败 —— 用可重试的 poll
  await expect.poll(() => listCalls).toBeGreaterThan(listBefore)
  // 详情也要重读：右栏的流程节点与 allowedActions 在撤回后都已过期
  await expect.poll(() => detailCalls).toBeGreaterThan(detailBefore)
  // 右栏同步到撤回后的状态：状态「已撤回」、当前节点「流程已结束」、不再提供撤回按钮
  const fieldValues = detail.locator('.ant-descriptions-item-content')
  await expect(fieldValues.getByText('已撤回')).toBeVisible()
  await expect(detail.getByText('流程已结束')).toBeVisible()
  await expect(detail.getByRole('button', { name: '撤回申请' })).toHaveCount(0)
})

test('撤回接口未接通：如实提示，不谎报撤回成功', async ({ page }) => {
  await page.route(MINE_URL, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({
        ...EMPTY_PAGE,
        total: 1,
        records: [{ ...todoRow, taskId: null, taskCreatedAt: null, allowedActions: ['WITHDRAW'] }],
      }),
    }),
  )
  await page.route(WITHDRAW_URL, (r) => r.fulfill(failed(404, 'NOT_FOUND', '不存在')))
  await loginAs(page, 'E003')
  await openWithCards(page, '我的申请')
  await page.getByTestId('approval-detail').getByRole('button', { name: '撤回申请' }).click()
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: '确认撤回' }).click()

  await expect(page.getByText('撤回接口尚未接通，本次操作未提交')).toBeVisible()
  await expect(page.getByText('申请已撤回')).toHaveCount(0)
})

test('无 allowedActions 时不渲染任何操作按钮', async ({ page }) => {
  await page.route(MINE_URL, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ ...EMPTY_PAGE, total: 1, records: [{ ...todoRow, taskId: null, taskCreatedAt: null, allowedActions: [] }] }),
    }),
  )
  await loginAs(page, 'E003')
  await openWithCards(page, '我的申请')

  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByText(/当前没有可执行的操作/)).toBeVisible()
  await expect(detail.getByRole('button', { name: '撤回申请' })).toHaveCount(0)
  await expect(detail.getByRole('button', { name: /同\s*意/ })).toHaveCount(0)
  await expect(detail.getByRole('button', { name: /驳\s*回/ })).toHaveCount(0)
})
