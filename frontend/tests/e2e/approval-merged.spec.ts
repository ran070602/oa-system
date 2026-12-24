import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'
import { stubStaffApplicationsEmpty } from './support/staff-applications'
import { stubExpenseApplicationsEmpty } from './support/expense-applications'

/**
 * 审批中心「三业务合并单列表」浏览器测试。
 *
 * 覆盖：
 * 1. 三个页签都把请假 / 出差 / 差旅报销合并成**一个按时间倒序的列表**；
 * 2. 跨来源时间相同时按**业务声明顺序**（请假 → 出差 → 差旅报销）稳定排列；
 * 3. 某一类业务接口未接通时，其余两类照常展示，并**如实标注**不可用；
 * 4. 详情按业务分派到各自的详情接口；
 * 5. 办理 / 撤回按业务分派到各自的端点。
 *
 * 替身只存在于本文件；产品代码没有任何 mock 分支。
 */

const LEAVE_TASKS = /\/api\/v1\/approval-tasks/
const LEAVE_MINE = /\/api\/v1\/leave-applications\?/
const LEAVE_DETAIL = /\/api\/v1\/leave-applications\/\d+$/
const LEAVE_COMPLETE = /\/api\/v1\/approval-tasks\/[^/]+\/complete$/
const LEAVE_WITHDRAW = /\/api\/v1\/leave-applications\/\d+\/withdraw$/

const TRIP_TODO = /\/api\/v1\/business-trips\/todo/
const TRIP_DONE = /\/api\/v1\/business-trips\/done/
const TRIP_MINE = /\/api\/v1\/business-trips\?/
const TRIP_DETAIL = /\/api\/v1\/business-trips\/\d+$/
const TRIP_COMPLETE = /\/api\/v1\/business-trips\/tasks\/[^/]+\/complete$/
const TRIP_WITHDRAW = /\/api\/v1\/business-trips\/\d+\/withdraw$/

const EXPENSE_TODO = /\/api\/v1\/travel-expenses\/todo/
const EXPENSE_DONE = /\/api\/v1\/travel-expenses\/done/
const EXPENSE_MINE = /\/api\/v1\/travel-expenses\?/
const EXPENSE_DETAIL = /\/api\/v1\/travel-expenses\/\d+$/
const EXPENSE_COMPLETE = /\/api\/v1\/travel-expenses\/tasks\/[^/]+\/complete$/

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
const emptyPage = { page: 1, size: 10, total: 0, records: [] }

/* --------------------------------- 造数据 --------------------------------- */

const leaveRow = (submittedAt: string) => ({
  applicationId: '101',
  businessType: 'leave',
  leaveType: 'PERSONAL',
  applicantId: '3',
  applicantName: '张三',
  departmentName: '技术部',
  startTime: '2026-11-18T09:00+08:00',
  endTime: '2026-11-19T18:00+08:00',
  durationHours: 8,
  reason: '家中有事',
  status: 'PENDING',
  submittedAt,
  currentNode: { nodeKey: 'first', nodeName: '一级审批', assigneeName: '技术部负责人' },
  allowedActions: ['APPROVE', 'REJECT'],
  taskId: 'T-LEAVE',
  taskCreatedAt: submittedAt,
})

const tripRow = (submittedAt: string) => ({
  applicationId: '202',
  businessType: 'business-trip',
  tripType: 'CUSTOMER_VISIT',
  applicantId: '3',
  applicantName: '张三',
  departmentName: '技术部',
  departureCity: '上海',
  destinationCity: '杭州',
  startTime: '2026-11-20T09:00+08:00',
  endTime: '2026-11-22T18:00+08:00',
  durationHours: 81,
  purpose: '客户现场评审',
  status: 'PENDING',
  submittedAt,
  currentNode: { nodeKey: 'first', nodeName: '一级审批', assigneeName: '技术部负责人' },
  taskId: 'T-TRIP',
})

const expenseRow = (submittedAt: string) => ({
  applicationId: '303',
  businessType: 'travel-expense',
  expenseType: 'PROJECT_IMPLEMENTATION',
  applicantId: '3',
  applicantName: '张三',
  departmentName: '技术部',
  startTime: '2026-11-10T09:00+08:00',
  endTime: '2026-11-12T18:00+08:00',
  durationHours: 57,
  purpose: '上海行程交通住宿',
  status: 'PENDING',
  submittedAt,
  currentNode: { nodeKey: 'first', nodeName: '一级审批', assigneeName: '技术部负责人' },
  taskId: 'T-EXPENSE',
})

/**
 * 默认替身：三个业务都返回空页，避免未被拦截的请求打到真实后端而触发认证恢复。
 * 具体用例再用 `page.route` 覆盖自己关心的那一条（后注册的优先）。
 */
test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await page.route(LEAVE_TASKS, (r) => r.fulfill(ok(emptyPage)))
  await page.route(LEAVE_MINE, (r) => r.fulfill(ok(emptyPage)))
  await page.route(LEAVE_DETAIL, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(TRIP_TODO, (r) => r.fulfill(ok(emptyPage)))
  await page.route(TRIP_DONE, (r) => r.fulfill(ok(emptyPage)))
  await page.route(TRIP_MINE, (r) => r.fulfill(ok(emptyPage)))
  await page.route(TRIP_DETAIL, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(EXPENSE_TODO, (r) => r.fulfill(ok(emptyPage)))
  await page.route(EXPENSE_DONE, (r) => r.fulfill(ok(emptyPage)))
  await page.route(EXPENSE_MINE, (r) => r.fulfill(ok(emptyPage)))
  await page.route(EXPENSE_DETAIL, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  // 人事三类（加班/转正/离职）也要兜住：中心的六个来源里少一个替身就会打出真实后端
  await stubStaffApplicationsEmpty(page)
  await stubExpenseApplicationsEmpty(page)
})

/** 登录：认证后端由 `support/auth.ts` 在网络层扮演（前端已无运行时 Mock 模式） */
async function login(page: Page) {
  await loginAs(page, 'E003')
}

/** 切换到某个工作台。**必须走 SPA 导航**：访问令牌只在内存里，整页刷新会掉登录态 */
async function openApprovalTab(page: Page, tab: '待我审批' | '我的申请' | '我已审批') {
  await openApprovalCenter(page)
  if (tab !== '待我审批') {
    await page.getByRole('tab', { name: tab }).click()
    await page.waitForTimeout(400)
  }
}

async function openApprovalCenter(page: Page) {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("审批中心")').first().click()
  await expect(page).toHaveURL((url) => url.pathname.startsWith('/approvals/'))
  await page.waitForTimeout(300)
}

/** 左栏卡片的标题序列（顺序即列表顺序） */
async function cardTitles(page: Page): Promise<string[]> {
  return page.locator('.oa-task-card__title').allTextContents().then((list) => list.map((t) => t.trim()))
}

/** 待我审批：三类各一条，时间可控 */
async function stubTodoSources(page: Page, submitted: { leave: string; trip: string; expense: string }) {
  await page.route(LEAVE_TASKS, (r) =>
    r.fulfill(ok({ ...emptyPage, total: 1, records: [leaveRow(submitted.leave)] })),
  )
  await page.route(TRIP_TODO, (r) => r.fulfill(ok({ ...emptyPage, total: 1, records: [tripRow(submitted.trip)] })))
  await page.route(EXPENSE_TODO, (r) =>
    r.fulfill(ok({ ...emptyPage, total: 1, records: [expenseRow(submitted.expense)] })),
  )
}

/* ================================ 合并与排序 ================================ */

test('待我审批：三类业务合并在一个列表，按时间倒序', async ({ page }) => {
  await stubTodoSources(page, {
    leave: '2026-11-17T10:41:00+08:00',
    trip: '2026-11-17T11:02:00+08:00',
    expense: '2026-11-17T09:15:00+08:00',
  })
  await login(page)
  await openApprovalCenter(page)

  // 卡片标题只写申请级别的业务名
  await expect.poll(() => cardTitles(page)).toEqual(['出差', '请假', '差旅报销'])
  // 共 N 条 = 三个来源之和
  await expect(page.getByText('共 3 条')).toBeVisible()
})

test('待我审批：跨来源时间相同时按 请假 → 出差 → 差旅报销 稳定排列', async ({ page }) => {
  const same = '2026-11-17T10:00:00+08:00'
  await stubTodoSources(page, { leave: same, trip: same, expense: same })
  await login(page)
  await openApprovalCenter(page)

  await expect.poll(() => cardTitles(page)).toEqual(['请假', '出差', '差旅报销'])
})

test('我的申请：三类业务同样合并且倒序', async ({ page }) => {
  await page.route(LEAVE_MINE, (r) => r.fulfill(ok({ ...emptyPage, total: 1, records: [leaveRow('2026-11-17T08:00:00+08:00')] })))
  await page.route(TRIP_MINE, (r) => r.fulfill(ok({ ...emptyPage, total: 1, records: [tripRow('2026-11-17T12:00:00+08:00')] })))
  await page.route(EXPENSE_MINE, (r) =>
    r.fulfill(ok({ ...emptyPage, total: 1, records: [expenseRow('2026-11-17T09:00:00+08:00')] })),
  )
  await login(page)
  await openApprovalTab(page, '我的申请')

  await expect.poll(() => cardTitles(page)).toEqual(['出差', '差旅报销', '请假'])
})

test('我已审批：三类业务的已办合并，并按办理时间倒序', async ({ page }) => {
  await page.route(LEAVE_TASKS, (r) =>
    r.fulfill(
      ok({
        ...emptyPage,
        total: 1,
        records: [{ ...leaveRow('2026-11-16T09:00:00+08:00'), action: 'APPROVE', handledAt: '2026-11-17T09:00:00+08:00' }],
      }),
    ),
  )
  await page.route(TRIP_DONE, (r) =>
    r.fulfill(
      ok({
        ...emptyPage,
        total: 1,
        records: [{ application: tripRow('2026-11-16T09:00:00+08:00'), taskId: 'T-TRIP', action: 'APPROVE', handledAt: '2026-11-17T11:00:00+08:00', comment: '同意' }],
      }),
    ),
  )
  await page.route(EXPENSE_DONE, (r) =>
    r.fulfill(
      ok({
        ...emptyPage,
        total: 1,
        records: [{ application: expenseRow('2026-11-16T09:00:00+08:00'), taskId: 'T-EXPENSE', action: 'REJECT', handledAt: '2026-11-17T10:00:00+08:00', comment: '材料不齐' }],
      }),
    ),
  )
  await login(page)
  await openApprovalTab(page, '我已审批')

  await expect.poll(() => cardTitles(page)).toEqual(['出差', '差旅报销', '请假'])
})

/* ================================ 部分未接通 ================================ */

test('差旅报销未接通：其余两类照常展示，并如实标注不可用', async ({ page }) => {
  await stubTodoSources(page, {
    leave: '2026-11-17T10:41:00+08:00',
    trip: '2026-11-17T11:02:00+08:00',
    expense: '2026-11-17T09:15:00+08:00',
  })
  // 报销的审批端点尚未部署
  await page.route(EXPENSE_TODO, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))

  await login(page)
  await openApprovalCenter(page)

  // 能拿到真实数据的两类照常显示
  await expect.poll(() => cardTitles(page)).toEqual(['出差', '请假'])
  // 失败的那类如实标注，不假装有数据
  await expect(page.getByText('部分业务的内容不可用')).toBeVisible()
  await expect(page.getByText(/差旅报销：/)).toBeVisible()
})

test('三类全部未接通：整页显示未接通，不显示空列表', async ({ page }) => {
  await page.route(LEAVE_TASKS, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(TRIP_TODO, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(EXPENSE_TODO, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))

  await login(page)
  await openApprovalCenter(page)

  await expect(page.getByText('接口尚未接通')).toBeVisible()
  await expect(page.locator('.oa-task-card')).toHaveCount(0)
})

/* ================================= 详情分派 ================================= */

test('点出差卡片：详情请求打到出差详情接口，字段按出差渲染', async ({ page }) => {
  const detailHits: string[] = []
  await stubTodoSources(page, {
    leave: '2026-11-17T10:41:00+08:00',
    trip: '2026-11-17T11:02:00+08:00',
    expense: '2026-11-17T09:15:00+08:00',
  })
  await page.route(TRIP_DETAIL, (r) => {
    detailHits.push(new URL(r.request().url()).pathname)
    return r.fulfill(
      ok({
        application: tripRow('2026-11-17T11:02:00+08:00'),
        estimatedAmount: 1666.5,
        remark: '随行 2 人',
        history: [
          { action: 'SUBMIT', actorName: '张三', nodeName: null, occurredAt: '2026-11-17T11:02:00+08:00', comment: null },
        ],
        currentTaskId: 'T-TRIP',
        allowedActions: ['APPROVE', 'REJECT'],
      }),
    )
  })

  await login(page)
  await openApprovalCenter(page)

  // 第一张卡片就是最新的出差
  const card = page.locator('[data-testid="approval-card"]').first()
  await card.click()
  await expect(card).toContainText('客户现场评审')
  // 业务特有字段在**卡片与右栏都要有**（卡片约定「只压缩密度，不减信息」）
  await expect(card).toContainText('出发城市')
  await expect(card).toContainText('上海')
  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByText('出差类型')).toBeVisible()
  await expect(detail.getByText('客户拜访')).toBeVisible()
  await expect(detail.getByText('出发城市')).toBeVisible()
  await expect(page.locator('.oa-detail').getByText('上海', { exact: true })).toBeVisible()
  // 列表首次选中与手动点击各会取一次详情；关键是**只打出差端点**，没有误打请假/报销
  expect(detailHits.length).toBeGreaterThan(0)
  expect(detailHits.every((hit) => hit === '/api/v1/business-trips/202')).toBe(true)
})

test('点差旅报销卡片：详情请求打到报销详情接口', async ({ page }) => {
  const detailHits: string[] = []
  await stubTodoSources(page, {
    leave: '2026-11-17T10:41:00+08:00',
    trip: '2026-11-17T11:02:00+08:00',
    expense: '2026-11-17T11:30:00+08:00',
  })
  await page.route(EXPENSE_DETAIL, (r) => {
    detailHits.push(new URL(r.request().url()).pathname)
    return r.fulfill(
      ok({
        application: expenseRow('2026-11-17T11:30:00+08:00'),
        requestedAmount: 1666.5,
        history: [],
        currentTaskId: 'T-EXPENSE',
        allowedActions: ['APPROVE'],
      }),
    )
  })

  await login(page)
  await openApprovalCenter(page)

  // 报销时间最新，排在第一张
  await expect.poll(() => cardTitles(page)).toEqual(['差旅报销', '出差', '请假'])
  await page.locator('[data-testid="approval-card"]').first().click()
  await expect(page.getByText('报销类型')).toBeVisible()
  await expect(page.getByText('报销说明')).toBeVisible()
  await expect.poll(() => detailHits.length).toBeGreaterThan(0)
  expect(detailHits.every((hit) => hit === '/api/v1/travel-expenses/303')).toBe(true)
})

/* ================================= 动作分派 ================================= */

test('出差待办点同意：办理请求打到出差端点，请求体为 APPROVE', async ({ page }) => {
  let completeBody: unknown = null
  let completePath = ''
  await stubTodoSources(page, {
    leave: '2026-11-17T10:41:00+08:00',
    trip: '2026-11-17T11:02:00+08:00',
    expense: '2026-11-17T09:15:00+08:00',
  })
  await page.route(TRIP_DETAIL, (r) =>
    r.fulfill(
      ok({
        application: tripRow('2026-11-17T11:02:00+08:00'),
        estimatedAmount: null,
        remark: null,
        history: [],
        currentTaskId: 'T-TRIP',
        allowedActions: ['APPROVE', 'REJECT'],
      }),
    ),
  )
  await page.route(TRIP_COMPLETE, (r) => {
    completePath = new URL(r.request().url()).pathname
    completeBody = r.request().postDataJSON()
    return r.fulfill(ok(null))
  })

  await login(page)
  await openApprovalCenter(page)
  await page.locator('[data-testid="approval-card"]').first().click()
  await expect(page.getByRole('button', { name: /同\s*意/ })).toBeVisible()

  await page.getByRole('button', { name: /同\s*意/ }).click()
  // 弹窗里的确认按钮
  await page.locator('.ant-modal').getByRole('button', { name: /同\s*意/ }).click()

  await expect(page.getByText(/同意已提交/)).toBeVisible()
  expect(completePath).toBe('/api/v1/business-trips/tasks/T-TRIP/complete')
  expect(completeBody).toEqual({ action: 'APPROVE' })
})

test('我的申请里撤回出差：撤回请求打到出差端点', async ({ page }) => {
  let withdrawPath = ''
  await page.route(TRIP_MINE, (r) =>
    r.fulfill(ok({ ...emptyPage, total: 1, records: [tripRow('2026-11-17T11:02:00+08:00')] })),
  )
  await page.route(TRIP_DETAIL, (r) =>
    r.fulfill(
      ok({
        application: tripRow('2026-11-17T11:02:00+08:00'),
        estimatedAmount: null,
        remark: null,
        history: [],
        currentTaskId: null,
        allowedActions: ['WITHDRAW'],
      }),
    ),
  )
  await page.route(TRIP_WITHDRAW, (r) => {
    withdrawPath = new URL(r.request().url()).pathname
    return r.fulfill(ok(null))
  })

  await login(page)
  await openApprovalTab(page, '我的申请')
  await expect.poll(() => cardTitles(page)).toEqual(['出差'])

  await page.getByRole('button', { name: /撤回申请/ }).click()
  await page.locator('.ant-modal-confirm-btns').getByRole('button', { name: /确认撤回/ }).click()

  await expect(page.getByText('申请已撤回')).toBeVisible()
  expect(withdrawPath).toBe('/api/v1/business-trips/202/withdraw')
})
