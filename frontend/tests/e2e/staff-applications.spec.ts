import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'
import { stubStaffApplicationsEmpty } from './support/staff-applications'
import { stubExpenseApplicationsEmpty } from './support/expense-applications'

/**
 * 加班 / 转正 / 离职：申请页与审批中心接入。
 * 契约：`docs/api/staff-applications-v1.md`（后端 `ff95bd8`）。
 */

const OVERTIME_PREVIEW = /\/api\/v1\/staff-applications\/overtime\/preview$/
const OVERTIME_SUBMIT = /\/api\/v1\/staff-applications\/overtime$/
const OVERTIME_TODO = /\/api\/v1\/staff-applications\/overtime\/todo/
const OVERTIME_DETAIL = /\/api\/v1\/staff-applications\/overtime\/\d+$/
const OVERTIME_COMPLETE = /\/api\/v1\/staff-applications\/overtime\/tasks\/[^/]+\/complete$/
const OVERTIME_WITHDRAW = /\/api\/v1\/staff-applications\/overtime\/\d+\/withdraw$/
const REGULARIZATION_PREVIEW = /\/api\/v1\/staff-applications\/regularization\/preview$/
const REGULARIZATION_SUBMIT = /\/api\/v1\/staff-applications\/regularization$/
const REGULARIZATION_DETAIL = /\/api\/v1\/staff-applications\/regularization\/\d+$/
// 离职页也要拦：否则「不再请求预览接口」这条断言对离职是假通过（请求会打到真实网络，计数仍为 0）
const RESIGNATION_PREVIEW = /\/api\/v1\/staff-applications\/resignation\/preview$/
const RESIGNATION_SUBMIT = /\/api\/v1\/staff-applications\/resignation$/

const EMPTY_PAGE = { page: 1, size: 20, total: 0, records: [] }

function ok(data: unknown) {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 'test-trace' }),
  }
}

function fail(status: number, code: string, message: string, data: unknown = null) {
  return {
    status,
    contentType: 'application/json',
    body: JSON.stringify({ code, message, data, traceId: 'test-trace' }),
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 北京时间 N 天后的日期（跨天运行也不会变成补提过去） */
function day(offset: number): string {
  const d = new Date(Date.now() + 8 * 3600_000)
  d.setUTCDate(d.getUTCDate() + offset)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

async function fillPicker(page: Page, placeholder: string, value: string) {
  const input = page.getByPlaceholder(placeholder)
  await input.click()
  await page.waitForTimeout(150)
  await input.fill(value)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
}

async function openApply(page: Page, name: '加班' | '转正' | '离职') {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("发起申请")').first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/apply')
  await page.getByText(name, { exact: true }).first().click()
}

/** 三条旧业务来源的空替身：审批中心现在同时请求六个来源 */
async function stubLegacySourcesEmpty(page: Page) {
  await page.route(/\/api\/v1\/approval-tasks/, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/leave-applications\?/, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/leave-applications\/\d+$/, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(/\/api\/v1\/business-trips(\?|\/todo|\/done)/, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/business-trips\/\d+$/, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(/\/api\/v1\/travel-expenses(\?|\/todo|\/done)/, (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(/\/api\/v1\/travel-expenses\/\d+$/, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
}

/** 一条加班待办（服务端形状，字段名照契约） */
const overtimeTodoRow = {
  applicationId: '41',
  businessType: 'overtime',
  applicantId: '3',
  applicantName: '技术部员工',
  departmentName: '技术部',
  overtimeType: 'WORKDAY',
  startTime: '2026-11-26T18:00:00+08:00',
  endTime: '2026-11-26T21:00:00+08:00',
  durationHours: 3,
  effectiveDate: null,
  reason: '版本发布保障',
  status: 'PENDING',
  submittedAt: '2026-11-23T09:30:00+08:00',
  currentNode: { nodeKey: 'first', nodeName: '一级审批', assigneeName: '技术部负责人' },
  taskId: 'TASK-41',
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await stubStaffApplicationsEmpty(page)
  await stubExpenseApplicationsEmpty(page)
})

test('加班页：过去的时间在面板里就不可选（与请假/出差同一套口径）', async ({ page }) => {
  await loginAs(page, 'E003')
  await openApply(page, '加班')

  const bjNow = new Date(Date.now() + 8 * 3600_000)
  const today = `${bjNow.getUTCFullYear()}-${pad(bjNow.getUTCMonth() + 1)}-${pad(bjNow.getUTCDate())}`
  const nowHour = bjNow.getUTCHours()

  for (const placeholder of ['选择开始时间（整点）', '选择结束时间（整点）']) {
    await page.getByPlaceholder(placeholder).click()
    await page.waitForTimeout(400)

    // ① 面板刚打开、还没选日期（vc-picker 传 null）时，今天已过去的整点就要禁用
    const hourColumn = page.locator('.ant-picker-dropdown:visible .ant-picker-time-panel-column').first()
    expect(
      await hourColumn.locator('li.ant-picker-time-panel-cell-disabled').count(),
      `${placeholder} 刚打开面板时今天已过去的整点应当被禁用（当前 ${nowHour} 点）`,
    ).toBe(nowHour)
    // 反向断言：可选整点数必须是 24 - 当前小时 —— 00:xx（禁用 0 个）时断言一样有牙齿
    expect(
      await hourColumn.locator('li:not(.ant-picker-time-panel-cell-disabled)').count(),
      `${placeholder} 可选的整点数必须正好是今天还没到的钟点`,
    ).toBe(24 - nowHour)

    // ② 早于今天的日期单元格全部禁用
    const pastCells = await page
      .locator('.ant-picker-dropdown:visible .ant-picker-cell[title]')
      .evaluateAll(
        (cells, todayStr) =>
          cells
            .filter((cell) => (cell.getAttribute('title') ?? '') < todayStr)
            .map((cell) => ({ date: cell.getAttribute('title'), disabled: cell.className.includes('ant-picker-cell-disabled') })),
        today,
      )
    expect(pastCells.length).toBeGreaterThan(0)
    expect(pastCells.filter((cell) => !cell.disabled), `${placeholder} 仍可选过去的日期`).toEqual([])

    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }
})

test('加班页：空表单提交被拦下，且不发任何请求', async ({ page }) => {
  let submitted = 0
  await page.route(OVERTIME_SUBMIT, (r) => {
    submitted += 1
    return r.fulfill(ok({ applicationId: '1', submittedAt: '2026-11-23T10:00:00+08:00' }))
  })
  await loginAs(page, 'E003')
  await openApply(page, '加班')

  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await page.waitForTimeout(400)

  const errors = await page.locator('.ant-form-item-explain-error').allTextContents()
  expect(errors.join(' ')).toContain('加班类型')
  expect(errors.join(' ')).toContain('加班事由')
  expect(submitted).toBe(0)
})

test('加班 / 转正 / 离职：已去掉「预计审批路径」板块，也不再请求预览接口', async ({ page }) => {
  let previewCalls = 0
  for (const url of [OVERTIME_PREVIEW, REGULARIZATION_PREVIEW, RESIGNATION_PREVIEW]) {
    await page.route(url, (r) => {
      previewCalls += 1
      return r.fulfill(ok({ durationHours: 3, estimatedNodes: [] }))
    })
  }

  // 登录一次即可：三个申请页之间用侧栏在 SPA 内切换
  await loginAs(page, 'E003')
  for (const name of ['加班', '转正', '离职'] as const) {
    await openApply(page, name)
    await page.waitForTimeout(500)
    await expect(page.getByText('预计审批路径')).toHaveCount(0)
    await expect(page.getByText('预计', { exact: true })).toHaveCount(0)
  }
  expect(previewCalls).toBe(0)
})

test('加班 / 转正 / 离职：只填了部分字段时不飘红，点提交后才提示未填字段', async ({ page }) => {
  await loginAs(page, 'E003')
  const red = () => page.locator('.ant-form-item-explain-error')

  // 加班：只选类型，起止时间与原因还空着
  await openApply(page, '加班')
  await page.getByText('工作日', { exact: true }).click()
  await page.waitForTimeout(800)
  await expect(red()).toHaveCount(0)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(red().first()).toBeVisible()

  // 转正：只选期望转正日期，小结还空着
  await openApply(page, '转正')
  await fillPicker(page, '选择期望转正日期', day(10))
  await page.waitForTimeout(800)
  await expect(red()).toHaveCount(0)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(red().first()).toBeVisible()

  // 离职：只选期望离职日期，原因与交接还空着
  await openApply(page, '离职')
  await fillPicker(page, '选择期望离职日期', day(12))
  await page.waitForTimeout(800)
  await expect(red()).toHaveCount(0)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(red().first()).toBeVisible()
})

test('加班页：提交成功显示申请编号，请求体按契约组装', async ({ page }) => {
  let body: Record<string, unknown> | null = null
  await page.route(OVERTIME_SUBMIT, async (r) => {
    body = r.request().postDataJSON() as Record<string, unknown>
    return r.fulfill(ok({ applicationId: '45', submittedAt: '2026-11-23T13:52:15.203+08:00' }))
  })

  await loginAs(page, 'E003')
  await openApply(page, '加班')
  await page.getByText('休息日', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(4)} 18:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(4)} 21:00`)
  await page.getByPlaceholder('请说明加班原因与工作内容').fill('  版本发布保障  ')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  // 回执与请假同形：标题 + 申请编号
  await expect(page.getByText('加班申请已提交', { exact: true })).toBeVisible()
  await expect(page.getByText('申请编号：45', { exact: true })).toBeVisible()
  await expect(page.getByText('提交时间')).toHaveCount(0)

  expect(body).not.toBeNull()
  expect(body!.overtimeType).toBe('REST_DAY')
  expect(body!.startTime).toBe(`${day(4)}T18:00:00+08:00`)
  expect(body!.endTime).toBe(`${day(4)}T21:00:00+08:00`)
  // 事由去首尾空白后提交
  expect(body!.reason).toBe('版本发布保障')
  expect(String(body!.requestId)).toMatch(/^[0-9a-f-]{36}$/)
  // 不适用的字段不能带进来（契约第 20 行）
  expect('effectiveDate' in body!).toBe(false)
  expect('handoverPlan' in body!).toBe(false)
})

test('加班页：开始时间已过去（400 START_TIME_IN_PAST）就地提示，不谎报成功', async ({ page }) => {
  await page.route(OVERTIME_SUBMIT, (r) =>
    r.fulfill(fail(400, 'START_TIME_IN_PAST', '加班开始时间不能早于当前时间')))

  await loginAs(page, 'E003')
  await openApply(page, '加班')
  await page.getByText('工作日', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(3)} 18:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(3)} 21:00`)
  await page.getByPlaceholder('请说明加班原因与工作内容').fill('补提测试')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  await expect(page.getByText(/不能早于当前时间/).first()).toBeVisible()
  await expect(page.getByText('加班申请已提交')).toHaveCount(0)
})

test('加班页：时段重叠（409）给出表单级提示并保留已填内容', async ({ page }) => {
  await page.route(OVERTIME_SUBMIT, (r) =>
    r.fulfill(fail(409, 'OVERTIME_TIME_OVERLAP', '该时段已有加班申请')))

  await loginAs(page, 'E003')
  await openApply(page, '加班')
  await page.getByText('工作日', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(5)} 18:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(5)} 21:00`)
  await page.getByPlaceholder('请说明加班原因与工作内容').fill('重叠测试')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  const alert = page.locator('.ant-alert').filter({ hasText: '该时段已被占用' })
  await expect(alert).toBeVisible()
  await expect(alert.getByText(/该时段已有加班申请/)).toBeVisible()
  // 已填内容保留，不谎报成功
  await expect(page.getByPlaceholder('请说明加班原因与工作内容')).toHaveValue('重叠测试')
  await expect(page.getByText('加班申请已提交')).toHaveCount(0)
})

test('加班页：结果未知（网络中断）绝不显示成功，重试沿用同一请求标识', async ({ page }) => {
  const requestIds: string[] = []
  let first = true
  await page.route(OVERTIME_SUBMIT, async (r) => {
    requestIds.push((r.request().postDataJSON() as { requestId: string }).requestId)
    if (first) {
      first = false
      return r.abort('connectionfailed')
    }
    return r.fulfill(ok({ applicationId: '46', submittedAt: '2026-11-23T14:00:00+08:00' }))
  })

  await loginAs(page, 'E003')
  await openApply(page, '加班')
  await page.getByText('工作日', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(6)} 18:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(6)} 21:00`)
  await page.getByPlaceholder('请说明加班原因与工作内容').fill('网络中断测试')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  await expect(page.getByText('无法连接服务器').first()).toBeVisible()
  await expect(page.getByText('加班申请已提交')).toHaveCount(0)

  // 结果未知必须保留幂等键：重试要用同一笔，不能变成第二笔新申请
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(page.getByText('加班申请已提交', { exact: true })).toBeVisible()
  expect(requestIds).toHaveLength(2)
  expect(requestIds[1]).toBe(requestIds[0])
})

test('转正页：提交成功，请求体只带生效日期与工作小结', async ({ page }) => {
  let body: Record<string, unknown> | null = null
  await page.route(REGULARIZATION_SUBMIT, (r) => {
    body = r.request().postDataJSON() as Record<string, unknown>
    return r.fulfill(ok({ applicationId: '77', submittedAt: '2026-11-23T15:00:00+08:00' }))
  })

  await loginAs(page, 'E003')
  await openApply(page, '转正')
  await fillPicker(page, '选择期望转正日期', day(10))
  await page.getByPlaceholder('请填写试用期的工作成果与自我评价').fill('试用期完成 A 与 B')
  await page.waitForTimeout(1400)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  await expect(page.getByText('转正申请已提交', { exact: true })).toBeVisible()
  await expect(page.getByText('申请编号：77', { exact: true })).toBeVisible()
  expect(body).not.toBeNull()
  expect(body).toEqual({
    effectiveDate: day(10),
    workSummary: '试用期完成 A 与 B',
    requestId: expect.any(String),
  })
})

test('离职页：交接说明选填（空白时省略该字段），同类申请已存在如实提示', async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = []
  let rejectNext = false
  await page.route(RESIGNATION_SUBMIT, (r) => {
    bodies.push(r.request().postDataJSON() as Record<string, unknown>)
    if (rejectNext) return r.fulfill(fail(409, 'STAFF_APPLICATION_EXISTS', '已有审批中的离职申请'))
    return r.fulfill(ok({ applicationId: '88', submittedAt: '2026-11-23T16:00:00+08:00' }))
  })

  await loginAs(page, 'E003')
  await openApply(page, '离职')
  await fillPicker(page, '选择期望离职日期', day(12))
  await page.getByPlaceholder('请说明离职原因').fill('个人原因')
  // 交接说明留空
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  await expect(page.getByText('离职申请已提交', { exact: true })).toBeVisible()
  expect(bodies[0]).toEqual({
    effectiveDate: day(12),
    reason: '个人原因',
    requestId: expect.any(String),
  })
  expect('handoverPlan' in bodies[0]).toBe(false)

  // 再提一笔：服务端返回「同类申请已存在」，页面如实提示而不是假装成功
  rejectNext = true
  await page.getByRole('button', { name: /再填一笔/ }).click()
  await fillPicker(page, '选择期望离职日期', day(13))
  await page.getByPlaceholder('请说明离职原因').fill('个人原因（第二笔）')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  const alert = page.locator('.ant-alert').filter({ hasText: '已有同类申请' })
  await expect(alert).toBeVisible()
  await expect(alert.getByText(/已有审批中的离职申请/)).toBeVisible()
})

test('审批中心：人事待办可办理，同意走 /staff-applications/{type}/tasks/{taskId}/complete', async ({ page }) => {
  let completeUrl = ''
  let completeBody: unknown = null
  await stubLegacySourcesEmpty(page)
  await page.route(OVERTIME_TODO, (r) => r.fulfill(ok({ ...EMPTY_PAGE, total: 1, records: [overtimeTodoRow] })))
  await page.route(OVERTIME_DETAIL, (r) =>
    r.fulfill(ok({
      application: overtimeTodoRow,
      workSummary: null,
      handoverPlan: null,
      history: [{ action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-23T09:30:00+08:00', comment: null }],
      currentTaskId: 'TASK-41',
      allowedActions: ['APPROVE', 'REJECT'],
    })))
  await page.route(OVERTIME_COMPLETE, (r) => {
    completeUrl = r.request().url()
    completeBody = r.request().postDataJSON()
    return r.fulfill(ok(null))
  })

  await loginAs(page, 'E003')
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("审批中心")').first().click()
  await expect(page).toHaveURL((url) => url.pathname.startsWith('/approvals/'))

  // 左栏卡片：业务名取服务端字段
  const card = page.getByTestId('approval-card')
  await expect(card.getByText('加班', { exact: true })).toBeVisible()

  // 右栏：字段来自服务端（加班类型 / 时长 / 当前节点）
  // 「一级审批」在字段区、流程时间线、进度摘要里都会出现，按既有做法收窄到 descriptions 的取值区
  const detail = page.getByTestId('approval-detail')
  const fieldValues = detail.locator('.ant-descriptions-item-content')
  await expect(detail.getByText('加班类型')).toBeVisible()
  await expect(fieldValues.filter({ hasText: '工作日' }).first()).toBeVisible()
  await expect(fieldValues.filter({ hasText: '一级审批' }).first()).toBeVisible()

  await detail.getByRole('button', { name: /同\s*意/ }).click()
  const dialog = page.locator('.ant-modal-content')
  await dialog.getByRole('button', { name: /同\s*意/ }).click()

  await expect(page.getByText('同意已提交')).toBeVisible()
  expect(completeUrl).toMatch(/\/api\/v1\/staff-applications\/overtime\/tasks\/TASK-41\/complete$/)
  // 意见选填：留空时不带 comment
  expect(completeBody).toEqual({ action: 'APPROVE' })
})

test('审批中心：转正详情展示工作小结，且不显示时段与时长这些不适用的字段', async ({ page }) => {
  const regularizationSummary = {
    ...overtimeTodoRow,
    applicationId: '52',
    businessType: 'regularization',
    overtimeType: null,
    startTime: null,
    endTime: null,
    durationHours: null,
    effectiveDate: '2026-12-01',
    reason: null,
    taskId: 'TASK-52',
  }
  await stubLegacySourcesEmpty(page)
  await page.route(/\/api\/v1\/staff-applications\/regularization\/todo/, (r) =>
    r.fulfill(ok({ ...EMPTY_PAGE, total: 1, records: [regularizationSummary] })))
  await page.route(REGULARIZATION_DETAIL, (r) =>
    r.fulfill(ok({
      application: regularizationSummary,
      workSummary: '试用期完成 A 与 B，达到转正要求',
      handoverPlan: null,
      history: [{ action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-23T09:30:00+08:00', comment: null }],
      currentTaskId: 'TASK-52',
      allowedActions: ['APPROVE', 'REJECT'],
    })))

  await loginAs(page, 'E003')
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("审批中心")').first().click()

  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByText('生效日期')).toBeVisible()
  await expect(detail.getByText('2026-12-01').first()).toBeVisible()
  // 工作小结只在详情里有：等详情到达后成段展示
  await expect(detail.getByText('试用期工作小结')).toBeVisible()
  await expect(detail.getByText('试用期完成 A 与 B，达到转正要求')).toBeVisible()
  // 转正没有时段与时长，右栏不能出现这些不存在的字段
  await expect(detail.getByText('开始时间')).toHaveCount(0)
  await expect(detail.getByText('结束时间')).toHaveCount(0)
  await expect(detail.getByText('时长')).toHaveCount(0)
  // 事由为空时整段不渲染：不能再显示「未填写」占位
  await expect(detail.getByText('未填写')).toHaveCount(0)
})

test('审批中心：人事申请可撤回，走 /staff-applications/{type}/{id}/withdraw', async ({ page }) => {
  let withdrawUrl = ''
  await stubLegacySourcesEmpty(page)
  await page.route(OVERTIME_TODO, (r) => r.fulfill(ok(EMPTY_PAGE)))
  // 「我的申请」页签：本人申请列表
  await page.route(/\/api\/v1\/staff-applications\/overtime\?/, (r) =>
    r.fulfill(ok({ ...EMPTY_PAGE, total: 1, records: [{ ...overtimeTodoRow, taskId: null }] })))
  await page.route(OVERTIME_DETAIL, (r) =>
    r.fulfill(ok({
      application: { ...overtimeTodoRow, taskId: null },
      workSummary: null,
      handoverPlan: null,
      history: [{ action: 'SUBMIT', actorName: '技术部员工', nodeName: null, occurredAt: '2026-11-23T09:30:00+08:00', comment: null }],
      currentTaskId: null,
      allowedActions: ['WITHDRAW'],
    })))
  await page.route(OVERTIME_WITHDRAW, (r) => {
    withdrawUrl = r.request().url()
    return r.fulfill(ok(null))
  })

  await loginAs(page, 'E003')
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("审批中心")').first().click()
  await page.getByRole('tab', { name: '我的申请' }).click()

  const detail = page.getByTestId('approval-detail')
  await detail.getByRole('button', { name: /撤回申请/ }).click()
  await page.locator('.ant-modal-confirm').getByRole('button', { name: /确认撤回/ }).click()

  await expect(page.getByText('申请已撤回')).toBeVisible()
  expect(withdrawUrl).toMatch(/\/api\/v1\/staff-applications\/overtime\/41\/withdraw$/)
})
