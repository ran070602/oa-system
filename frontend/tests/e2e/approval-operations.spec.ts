import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'
import { stubStaffApplicationsEmpty } from './support/staff-applications'
import { stubExpenseApplicationsEmpty } from './support/expense-applications'

/**
 * 通用审批扩展动作：转办 / 前加签 / 后加签 / 回退。
 * 契约：`docs/api/approval-operations-implementation.md`（后端 `c663781`）。
 *
 * 四条硬要求（契约与验收清单）：
 * 1. 按钮**只**按服务端 `allowedActions` 出现，不按状态推断；
 * 2. 四个动作走**独立端点**（不得混进各业务的 complete）；
 * 3. 每个操作都会换成新 taskId，成功后必须重新读取列表与详情；
 * 4. 历史里这些动作不能显示成「同意」。
 */

const LEAVE_TASKS = /\/api\/v1\/approval-tasks/
const LEAVE_DETAIL = /\/api\/v1\/leave-applications\/\d+$/
const CANDIDATES = /\/api\/v1\/approval-operations\/leave\/tasks\/TASK-1\/candidates/
const TRANSFER = /\/api\/v1\/approval-operations\/leave\/tasks\/TASK-1\/transfer$/
const ADD_SIGN = /\/api\/v1\/approval-operations\/leave\/tasks\/TASK-1\/add-sign$/
const RETURN_PREVIOUS = /\/api\/v1\/approval-operations\/leave\/tasks\/TASK-1\/return-previous$/
const EXPENSE_TODO = /\/api\/v1\/expense-applications\/todo/
const EXPENSE_DETAIL = /\/api\/v1\/expense-applications\/\d+$/

const EMPTY_PAGE = { page: 1, size: 20, total: 0, records: [] }
const SEARCH_PLACEHOLDER = '输入姓名或工号搜索，再选择一人'

function ok(data: unknown) {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 'test-trace' }),
  }
}

function fail(status: number, code: string, message: string) {
  return {
    status,
    contentType: 'application/json',
    body: JSON.stringify({ code, message, data: null, traceId: 'test-trace' }),
  }
}

/** 待办行（与详情里的 application 同形） */
const todoRow = {
  applicationId: '307',
  businessType: 'leave',
  leaveType: 'ANNUAL',
  applicantId: '3',
  applicantName: '技术部员工',
  departmentName: '技术部',
  startTime: '2026-11-26T09:00:00+08:00',
  endTime: '2026-11-26T18:00:00+08:00',
  durationHours: 9,
  reason: '年假出行',
  status: 'PENDING',
  submittedAt: '2026-11-24T09:00:00+08:00',
  currentNode: { nodeKey: 'firstApproval', nodeName: '一级审批', assigneeName: '技术部负责人' },
  allowedActions: ['APPROVE', 'REJECT'],
  taskId: 'TASK-1',
  taskCreatedAt: '2026-11-24T09:00:00+08:00',
}

/** 其余六个来源一律空，避免打到真实后端；要真数据的用例在自己之后再注册 route 覆盖 */
async function stubOtherSourcesEmpty(page: Page) {
  await page.route(LEAVE_TASKS, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/leave-applications\?/, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/business-trips(\?|\/todo|\/done)/, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/business-trips\/\d+$/, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(/\/api\/v1\/travel-expenses(\?|\/todo|\/done)/, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/travel-expenses\/\d+$/, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await stubStaffApplicationsEmpty(page)
  await stubExpenseApplicationsEmpty(page)
}

/** 详情：默认允许四个扩展动作，便于逐项验证按钮与请求 */
async function stubDetail(page: Page, allowedActions: string[]) {
  await page.route(LEAVE_DETAIL, (r) =>
    r.fulfill(ok({
      application: todoRow,
      currentNode: todoRow.currentNode,
      history: [
        { action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-24T09:00:00+08:00', comment: null },
      ],
      currentTask: { taskId: 'TASK-1', nodeKey: 'firstApproval', nodeName: '一级审批' },
      allowedActions,
    })))
}

async function stubTodoWithOneRow(page: Page, onCall?: () => void) {
  await page.route(LEAVE_TASKS, (r) => {
    onCall?.()
    return r.fulfill(ok({ ...EMPTY_PAGE, total: 1, records: [todoRow] }))
  })
}

async function openApprovalCenterTodo(page: Page) {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("审批中心")').first().click()
  await expect(page).toHaveURL((url) => url.pathname.startsWith('/approvals/'))
  await expect(page.getByTestId('approval-card').first()).toBeVisible()
}

/**
 * 弹窗的确认按钮文案就是动作名（「转办」/「前加签」/「回退」），不是「确定」；
 * 收窄到 footer，避免和标题、菜单项撞名。
 */
function confirmButton(modal: Locator) {
  return modal.locator('.ant-modal-footer').getByRole('button').last()
}

/** 打开「更多操作」并点某个动作，返回弹窗 */
async function startOperation(page: Page, name: '转办' | '前加签' | '后加签' | '回退') {
  const detail = page.getByTestId('approval-detail')
  await detail.getByRole('button', { name: /更多操作/ }).click()
  await page.locator('.ant-dropdown:visible').getByText(name, { exact: true }).click()
  const modal = page.locator('.ant-modal-content')
  await expect(modal).toBeVisible()
  return modal
}

/**
 * 选一个候选人。
 * 两个坑：① 选项列表只在**点开 select 之后**才渲染；② antd 的下拉渲染在弹窗**之外的 portal** 里，
 * 所以必须按 `.ant-select-dropdown:visible` 定位，不能限定在 `.ant-modal-content` 内。
 * 另外 antd 的 placeholder 渲染在独立的 `.ant-select-selection-placeholder` 元素里，
 * 输入框自身的 placeholder 属性是空的 —— 不能用 `getByPlaceholder` 定位这个 select。
 */
async function pickCandidate(page: Page, modal: Locator, label: string, keyword?: string) {
  await modal.locator('.ant-select-selector').click()
  const dropdown = page.locator('.ant-select-dropdown:visible')
  await expect(dropdown).toBeVisible()
  const option = dropdown.locator('.ant-select-item-option', { hasText: label })
  await expect(option.first()).toBeVisible()
  if (keyword) {
    await modal.locator('.ant-select-selection-search-input').fill(keyword)
    await page.waitForTimeout(700)
  }
  await dropdown.locator('.ant-select-item-option', { hasText: label }).first().click()
  await page.waitForTimeout(200)
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await stubOtherSourcesEmpty(page)
})

test('扩展动作按钮只按服务端 allowedActions 出现：允许哪个就只出现哪个', async ({ page }) => {
  await stubTodoWithOneRow(page)
  await stubDetail(page, ['APPROVE', 'TRANSFER'])

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)

  const detail = page.getByTestId('approval-detail')
  await detail.getByRole('button', { name: /更多操作/ }).click()
  const menu = page.locator('.ant-dropdown:visible')
  await expect(menu.getByText('转办', { exact: true })).toBeVisible()
  // 服务端没给的动作一个都不能出现
  await expect(menu.getByText('前加签', { exact: true })).toHaveCount(0)
  await expect(menu.getByText('后加签', { exact: true })).toHaveCount(0)
  await expect(menu.getByText('回退', { exact: true })).toHaveCount(0)
})

test('扩展动作按钮：服务端一个都没给时，不出现「更多操作」入口', async ({ page }) => {
  await stubTodoWithOneRow(page)
  await stubDetail(page, ['APPROVE', 'REJECT'])

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)

  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByRole('button', { name: /同\s*意/ })).toBeVisible()
  await expect(detail.getByRole('button', { name: /更多操作/ })).toHaveCount(0)
})

test('转办：候选人是服务端分页结果，提交后重新读取列表与详情', async ({ page }) => {
  let listCalls = 0
  let detailCalls = 0
  let candidatesUrl = ''
  let transferBody: unknown = null
  let transferUrl = ''
  await stubTodoWithOneRow(page, () => {
    listCalls += 1
  })
  await stubDetail(page, ['APPROVE', 'TRANSFER'])
  await page.route(CANDIDATES, (r) => {
    candidatesUrl = r.request().url()
    return r.fulfill(ok({
      page: 1,
      size: 20,
      total: 1,
      records: [{ employeeId: '9', employeeNo: 'E009', employeeName: '人事部负责人', departmentName: '人事部' }],
    }))
  })
  await page.route(TRANSFER, (r) => {
    transferUrl = r.request().url()
    transferBody = r.request().postDataJSON()
    return r.fulfill(ok(null))
  })
  // 详情接口也要数一次：契约要求成功办理后**列表与详情都要重读**
  await page.route(LEAVE_DETAIL, (r) => {
    detailCalls += 1
    return r.fulfill(ok({
      application: todoRow,
      currentNode: todoRow.currentNode,
      history: [
        { action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-24T09:00:00+08:00', comment: null },
      ],
      currentTask: { taskId: 'TASK-1', nodeKey: 'firstApproval', nodeName: '一级审批' },
      allowedActions: ['APPROVE', 'TRANSFER'],
    }))
  })

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)
  const before = listCalls
  const detailBefore = detailCalls

  const modal = await startOperation(page, '转办')
  await pickCandidate(page, modal, '人事部负责人（E009 · 人事部）', '人事')
  // 候选人查询必须带 action=TRANSFER，并且按关键词重新请求
  expect(candidatesUrl).toContain('action=TRANSFER')
  expect(candidatesUrl).toContain('keyword=')

  await modal.getByPlaceholder(/请填写转办原因/).fill('改由更熟悉该客户的同学处理')
  await confirmButton(modal).click()

  await expect(page.getByText('转办已提交')).toBeVisible()
  expect(transferUrl).toMatch(/\/api\/v1\/approval-operations\/leave\/tasks\/TASK-1\/transfer$/)
  expect(transferBody).toEqual({ targetEmployeeId: '9', comment: '改由更熟悉该客户的同学处理' })
  // 契约：操作会换新 taskId，必须重读列表与详情
  await expect.poll(() => listCalls).toBeGreaterThan(before)
  await expect.poll(() => detailCalls).toBeGreaterThan(detailBefore)
})

test('前加签与后加签：position 分别是 BEFORE / AFTER', async ({ page }) => {
  const bodies: Array<{ url: string; body: unknown }> = []
  await stubTodoWithOneRow(page)
  await stubDetail(page, ['ADD_SIGN_BEFORE', 'ADD_SIGN_AFTER'])
  await page.route(CANDIDATES, (r) =>
    r.fulfill(ok({
      page: 1,
      size: 20,
      total: 1,
      records: [{ employeeId: '4', employeeNo: 'E004', employeeName: '筹备部员工', departmentName: '筹备部' }],
    })))
  await page.route(ADD_SIGN, (r) => {
    bodies.push({ url: r.request().url(), body: r.request().postDataJSON() })
    return r.fulfill(ok(null))
  })

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)

  for (const [name, position] of [['前加签', 'BEFORE'], ['后加签', 'AFTER']] as const) {
    const modal = await startOperation(page, name)
    await pickCandidate(page, modal, '筹备部员工（E004 · 筹备部）')
    await modal.getByPlaceholder(new RegExp(`请填写${name}原因`)).fill(`${name}说明`)
    await confirmButton(modal).click()
    await expect(page.getByText(`${name}已提交`)).toBeVisible()
    await page.waitForTimeout(400)
  }

  expect(bodies).toHaveLength(2)
  expect(bodies[0].url).toMatch(/\/add-sign$/)
  expect(bodies[0].body).toEqual({ targetEmployeeId: '4', position: 'BEFORE', comment: '前加签说明' })
  expect(bodies[1].body).toEqual({ targetEmployeeId: '4', position: 'AFTER', comment: '后加签说明' })
})

test('回退：不需要候选人，意见必填（空白不发起请求）', async ({ page }) => {
  let calls = 0
  let body: unknown = null
  await stubTodoWithOneRow(page)
  await stubDetail(page, ['RETURN_PREVIOUS'])
  await page.route(RETURN_PREVIOUS, (r) => {
    calls += 1
    body = r.request().postDataJSON()
    return r.fulfill(ok(null))
  })

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)

  const modal = await startOperation(page, '回退')
  // 回退没有目标人：不该出现候选人选择（antd 的 select 容器就是 .ant-select-selector）
  await expect(modal.locator('.ant-select-selector')).toHaveCount(0)
  // 说明要如实：退回上一级实际作出同意的人
  await expect(modal.getByText(/实际作出同意/)).toBeVisible()

  await confirmButton(modal).click()
  await page.waitForTimeout(400)
  expect(calls).toBe(0)

  await modal.getByPlaceholder(/请填写回退原因/).fill('金额与发票对不上，请重新核对')
  await confirmButton(modal).click()
  await expect(page.getByText('回退已提交')).toBeVisible()
  expect(calls).toBe(1)
  expect(body).toEqual({ comment: '金额与发票对不上，请重新核对' })
})

test('历史：转办/加签/回退各显示自己的文案与目标人，绝不显示成「同意」', async ({ page }) => {
  await stubTodoWithOneRow(page)
  await page.route(LEAVE_DETAIL, (r) =>
    r.fulfill(ok({
      application: todoRow,
      currentNode: todoRow.currentNode,
      history: [
        { action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-24T09:00:00+08:00', comment: null },
        {
          action: 'TRANSFER',
          actorName: '技术部负责人',
          nodeName: '一级审批',
          occurredAt: '2026-11-24T09:10:00+08:00',
          comment: '改由他人处理',
          targetEmployeeId: '9',
          targetEmployeeName: '人事部负责人',
          taskKind: 'BUSINESS',
        },
        {
          action: 'ADD_SIGN_AFTER',
          actorName: '人事部负责人',
          nodeName: '一级审批',
          occurredAt: '2026-11-24T09:20:00+08:00',
          comment: '安排后加签',
          targetEmployeeId: '4',
          targetEmployeeName: '筹备部员工',
          taskKind: 'BUSINESS',
        },
        {
          action: 'RETURN_PREVIOUS',
          actorName: '财务部负责人',
          nodeName: '二级复核',
          occurredAt: '2026-11-24T09:30:00+08:00',
          comment: '退回重审',
          targetEmployeeId: '9',
          targetEmployeeName: '人事部负责人',
          taskKind: 'BUSINESS',
        },
      ],
      currentTask: { taskId: 'TASK-1', nodeKey: 'firstApproval', nodeName: '一级审批' },
      allowedActions: ['APPROVE'],
    })))

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)

  const steps = page.getByTestId('approval-detail').locator('.oa-process__state')
  await expect(steps.filter({ hasText: '转办' })).toHaveCount(1)
  await expect(steps.filter({ hasText: '后加签' })).toHaveCount(1)
  await expect(steps.filter({ hasText: '回退' })).toHaveCount(1)
  // 这些动作不是审批结论：历史里不能出现「同意」
  await expect(steps.filter({ hasText: '同意' })).toHaveCount(0)
  // 目标人要显示出来，否则看不出任务交给了谁
  await expect(steps.filter({ hasText: '人事部负责人' }).first()).toBeVisible()
})

test('任务已被他人处理（409）：提示后重新读取，不假装成功', async ({ page }) => {
  let listCalls = 0
  await stubTodoWithOneRow(page, () => {
    listCalls += 1
  })
  await stubDetail(page, ['TRANSFER'])
  await page.route(CANDIDATES, (r) =>
    r.fulfill(ok({
      page: 1,
      size: 20,
      total: 1,
      records: [{ employeeId: '9', employeeNo: 'E009', employeeName: '人事部负责人', departmentName: '人事部' }],
    })))
  await page.route(TRANSFER, (r) => r.fulfill(fail(409, 'TASK_ALREADY_PROCESSED', '该任务已处理')))

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)
  const before = listCalls

  const modal = await startOperation(page, '转办')
  await pickCandidate(page, modal, '人事部负责人（E009 · 人事部）')
  await modal.getByPlaceholder(/请填写转办原因/).fill('转给他人')
  await confirmButton(modal).click()

  await expect(page.getByText(/该任务已处理/).first()).toBeVisible()
  await expect(page.getByText('转办已提交')).toHaveCount(0)
  await expect.poll(() => listCalls).toBeGreaterThan(before)
})

test('费用报销作为第七个来源：列表与右栏显示预算部门与金额，且不显示不存在的时段/时长', async ({ page }) => {
  const expenseRow = {
    applicationId: '61',
    businessType: 'expense',
    applicantId: '3',
    applicantName: '技术部员工',
    departmentName: '技术部',
    budgetDepartmentId: '3',
    budgetDepartmentName: '技术部',
    expenseType: '办公用品',
    requestedAmount: '128.50',
    status: 'PENDING',
    submittedAt: '2026-11-24T09:12:00+08:00',
    currentNode: { nodeKey: 'firstApproval', nodeName: '直属负责人审批', assigneeName: '技术部负责人' },
    taskId: 'TASK-61',
  }
  await stubOtherSourcesEmpty(page)
  await stubDetail(page, ['APPROVE', 'REJECT'])
  await page.route(EXPENSE_TODO, (r) => r.fulfill(ok({ ...EMPTY_PAGE, total: 1, records: [expenseRow] })))
  let expenseDetailHits = 0
  await page.route(EXPENSE_DETAIL, (r) => {
    expenseDetailHits += 1
    return r.fulfill(ok({
      application: expenseRow,
      history: [{ action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-24T09:12:00+08:00', comment: null }],
      currentTaskId: 'TASK-61',
      allowedActions: ['APPROVE', 'REJECT'],
    }))
  })

  await loginAs(page, 'E003')
  await openApprovalCenterTodo(page)

  const card = page.getByTestId('approval-card')
  await expect(card.getByText('费用报销', { exact: true })).toBeVisible()

  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByText('费用类型')).toBeVisible()
  await expect(detail.getByText('预算部门')).toBeVisible()
  await expect(detail.getByText('报销金额')).toBeVisible()
  await expect(detail.locator('.ant-descriptions-item-content').filter({ hasText: '128.50' }).first()).toBeVisible()
  // 详情确实是从**费用报销详情接口**取的（列表行归一也能显示这些字段，只断列表会没牙齿）
  await expect.poll(() => expenseDetailHits).toBeGreaterThan(0)
  // 普通费用报销没有时段与时长
  await expect(detail.getByText('开始时间')).toHaveCount(0)
  await expect(detail.getByText('结束时间')).toHaveCount(0)
  await expect(detail.getByText('时长')).toHaveCount(0)
})
