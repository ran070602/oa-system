import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 出差 / 差旅报销 页面测试。
 *
 * **接口以后端 `modules/travel` 实际契约为准**（已读源码核对），本文件只做响应替身：
 * 替身仅存在于测试里，产品代码没有任何 mock 分支。
 *
 * 本批覆盖的四条用户要求：
 * 1. 红字只在「字段被交互过」或「点过提交」之后出现，进页面不飘红（与请假一致）；
 * 2. 审批链由后端按 2026-11 审批路径规则解析（出差：直属负责人 → 总部）；前端不写死层级，只如实描述；
 * 3. 报销页去掉「草稿」概念，凭证附件是**表单里的一个字段**，且「先保存再上传」；
 * 4. 出差城市是国内城市下拉，且允许「其他」手工输入。
 */

const TRIP_SUBMIT_URL = /\/api\/v1\/business-trips$/
const TRIP_TODO_URL = /\/api\/v1\/business-trips\/todo/
const EXPENSE_CREATE_URL = /\/api\/v1\/travel-expense-drafts$/
const EXPENSE_LIST_URL = /\/api\/v1\/travel-expense-drafts$/
const EXPENSE_SUBMIT_URL = /\/api\/v1\/travel-expenses$/

function ok(data: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }) }
}
function fail(status: number, code: string, message: string, data: unknown = null) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data }) }
}

/** 登录：认证后端由 `support/auth.ts` 在网络层扮演（前端已无运行时 Mock 模式） */
async function login(page: Page) {
  await loginAs(page, 'E003')
}

async function openApply(page: Page, name: '出差' | '差旅报销') {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("发起申请")').first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/apply')
  await page.getByText(name, { exact: true }).first().click()
}

const pad = (n: number) => String(n).padStart(2, '0')
const day = (o: number) => {
  const d = new Date(Date.now() + o * 86400000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

async function fillPicker(page: Page, placeholder: string, value: string) {
  const input = page.getByPlaceholder(placeholder)
  await input.click()
  await input.fill(value)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
}

/** 从下拉里选城市（show-search：点开后输入城市名再回车） */
async function pickCity(page: Page, label: '出发城市' | '目的城市', city: string) {
  const item = page.locator('.ant-form-item').filter({ hasText: label }).first()
  await item.locator('.ant-select-selector').click()
  await page.keyboard.type(city)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
}

/** 页面上当前所有字段级错误文案 */
async function fieldErrors(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.ant-form-item-explain-error')].map((e) => (e.textContent ?? '').trim()),
  )
}

test('出差页：只填了一个字段时不飘红，点提交后才提示未填字段', async ({ page }) => {
  await loginAs(page, 'E003')
  await openApply(page, '出差')
  // 只选出差类型（单选按钮，不是下拉）：城市、时间、事由都还空着
  await page.getByText('客户拜访', { exact: true }).click()
  await page.waitForTimeout(900)

  // 字段级红字只应出现在点击「提交申请」之后：提前标红会让人以为表单坏了
  expect(await fieldErrors(page)).toEqual([])

  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  const afterSubmit = await fieldErrors(page)
  expect(afterSubmit.length).toBeGreaterThan(0)
})

test('差旅报销页：只填了一个字段时不飘红，点提交后才提示未填字段', async ({ page }) => {
  await loginAs(page, 'E003')
  await openApply(page, '差旅报销')
  // 只填报销说明（其余必填项：出差类型、起止时间、金额都还空着）
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('客户现场支持')
  await page.waitForTimeout(900)

  expect(await fieldErrors(page)).toEqual([])

  // 这一页的提交按钮文案是「提交审批」（不是「提交申请」）
  await page.getByRole('button', { name: /提交审批|提交中/ }).click()
  const afterSubmit = await fieldErrors(page)
  expect(afterSubmit.length).toBeGreaterThan(0)
})

/** 默认拦掉列表类请求，避免未被拦截的请求打到真实后端触发认证恢复 */
test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await page.route(TRIP_TODO_URL, (r) => r.fulfill(ok({ page: 1, size: 20, total: 0, records: [] })))
  await page.route(EXPENSE_LIST_URL, (r) => r.fulfill(ok([])))
})

/* ============================ 需求 1：红字时机 ============================ */

test('出差页：刚进入页面没有任何红字，点提交后才提示未填字段', async ({ page }) => {
  await login(page)
  await openApply(page, '出差')

  // 首屏必须干净（这是本次修复的回归点：之前一进来就满屏「请选择开始时间」）
  await page.waitForTimeout(600)
  expect(await fieldErrors(page)).toEqual([])

  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await page.waitForTimeout(400)

  const errors = await fieldErrors(page)
  expect(errors.length).toBeGreaterThan(0)
  expect(errors.join(' ')).toMatch(/出差类型|出发城市|开始时间|出差事由/)
})

test('报销页：刚进入页面没有任何红字，且不出现「草稿」概念', async ({ page }) => {
  await login(page)
  await openApply(page, '差旅报销')
  await expect(page).toHaveURL((url) => url.pathname === '/apply/travel-expense')

  await page.waitForTimeout(600)
  expect(await fieldErrors(page)).toEqual([])

  const body = await page.locator('body').innerText()
  // 要求 3：去除「报销草稿」板块
  expect(body).not.toMatch(/我的报销草稿/)
  expect(body).not.toMatch(/报销草稿/)
})

/* ========================= 需求 4：国内城市下拉 ========================= */

test('出差页：出发/目的城市是下拉选择，选项为国内城市', async ({ page }) => {
  await login(page)
  await openApply(page, '出差')

  const departure = page.locator('.ant-form-item').filter({ hasText: '出发城市' }).first()
  await expect(departure.locator('.ant-select')).toHaveCount(1)
  // 不再是自由文本输入
  expect(await departure.locator('input[type="text"]').count()).toBe(0)

  await pickCity(page, '出发城市', '上海')
  await pickCity(page, '目的城市', '杭州')
  await expect(departure.locator('.ant-select-selection-item')).toHaveText('上海')
})

test('出差页：城市选「其他」时允许手工输入城市名', async ({ page }) => {
  let payload: Record<string, unknown> | null = null
  await page.route(TRIP_SUBMIT_URL, async (route) => {
    payload = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill(ok({ applicationId: '78', submittedAt: '2026-11-16T12:00:00+08:00' }))
  })

  await login(page)
  await openApply(page, '出差')
  await page.getByText('客户拜访', { exact: true }).click()

  await pickCity(page, '出发城市', '其他')
  await page.getByPlaceholder('请输入出发城市名称').fill('嘉善')
  await pickCity(page, '目的城市', '其他')
  await page.getByPlaceholder('请输入目的城市名称').fill('海宁')

  await fillPicker(page, '选择开始时间（整点）', `${day(20)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(21)} 18:00`)
  await page.getByPlaceholder('请说明出差目的与安排').fill('其他城市联调')
  await page.waitForTimeout(500)

  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(page.getByText('出差申请已提交', { exact: true })).toBeVisible()

  expect(payload).not.toBeNull()
  expect(payload!.departureCity).toBe('嘉善')
  expect(payload!.destinationCity).toBe('海宁')
})

/* ========================== 需求 2：审批人口径 ========================== */

test('出差页：回执与请假一致，只显示标题与申请编号', async ({ page }) => {
  await page.route(TRIP_SUBMIT_URL, (r) =>
    r.fulfill(ok({ applicationId: '79', submittedAt: '2026-11-16T12:30:00.123+08:00' })))

  await login(page)
  await openApply(page, '出差')
  await page.getByText('客户拜访', { exact: true }).click()
  await pickCity(page, '出发城市', '上海')
  await pickCity(page, '目的城市', '杭州')
  await fillPicker(page, '选择开始时间（整点）', `${day(22)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(23)} 18:00`)
  await page.getByPlaceholder('请说明出差目的与安排').fill('回执口径')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  // 与请假回执同一形态：标题 + 「申请编号：N」
  await expect(page.getByText('出差申请已提交', { exact: true })).toBeVisible()
  await expect(page.getByText('申请编号：79', { exact: true })).toBeVisible()
  // 不再把服务端的原始时间戳（带毫秒与时区偏移）摆给用户，也不再单列「提交时间」一行
  await expect(page.getByText('提交时间')).toHaveCount(0)
  await expect(page.getByText(/2026-11-16T12:30:00/)).toHaveCount(0)
})

/* ========================== 需求 3：出差时间选择 ========================== */

test('出差页：结束时间与开始时间口径一致，过去的日期在面板里不可选', async ({ page }) => {
  await login(page)
  await openApply(page, '出差')

  // 北京时间「今天」，避开本机时区差异
  const bjNow = new Date(Date.now() + 8 * 3600_000)
  const today = `${bjNow.getUTCFullYear()}-${pad(bjNow.getUTCMonth() + 1)}-${pad(bjNow.getUTCDate())}`

  for (const placeholder of ['选择开始时间（整点）', '选择结束时间（整点）']) {
    await page.getByPlaceholder(placeholder).click()
    await page.waitForTimeout(400)

    // ① 面板刚打开、还没选过日期（vc-picker 传 null）时，今天已过去的整点也必须禁用
    const hourColumn = page.locator('.ant-picker-dropdown:visible .ant-picker-time-panel-column').first()
    const initialDisabledHours = await hourColumn.locator('li.ant-picker-time-panel-cell-disabled').count()
    expect(initialDisabledHours, `${placeholder} 刚打开面板时今天已过去的整点应当被禁用（当前 ${bjNow.getUTCHours()} 点）`).toBe(bjNow.getUTCHours())
    // 反向断言：可选整点数必须是 24 - 当前小时 —— 00:xx（禁用 0 个）时断言一样有牙齿
    expect(
      await hourColumn.locator('li:not(.ant-picker-time-panel-cell-disabled)').count(),
      `${placeholder} 可选的整点数必须正好是今天还没到的钟点`,
    ).toBe(24 - bjNow.getUTCHours())

    // 面板里凡是早于今天的日期单元格，都必须带禁用类（结束时间以前漏了 disabled-date）
    const pastCells = await page
      .locator('.ant-picker-dropdown:visible .ant-picker-cell[title]')
      .evaluateAll(
        (cells, todayStr) =>
          cells
            .filter((cell) => (cell.getAttribute('title') ?? '') < todayStr)
            .map((cell) => ({ date: cell.getAttribute('title'), disabled: cell.className.includes('ant-picker-cell-disabled') })),
        today,
      )

    expect(pastCells.length, `${placeholder} 的面板里应当有过去的日期（含相邻月份溢出格）`).toBeGreaterThan(0)
    expect(pastCells.filter((cell) => !cell.disabled), `${placeholder} 仍可选过去的日期：${JSON.stringify(pastCells)}`).toEqual([])

    // ② 选「今天」后：今天已过去的整点也必须禁用
    await page.locator(`.ant-picker-dropdown:visible .ant-picker-cell[title="${today}"]`).click()
    await page.waitForTimeout(400)
    const disabledHours = await hourColumn.locator('li.ant-picker-time-panel-cell-disabled').count()
    expect(disabledHours, `${placeholder} 的今天已过去整点应当被禁用（当前 ${bjNow.getUTCHours()} 点）`).toBe(bjNow.getUTCHours())

    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }
})

/* ============================ 出差：契约与错误 ============================ */

test('出差页：提交时按契约组装请求体（整点 +08:00、requestId 为 UUID）', async ({ page }) => {
  let payload: Record<string, unknown> | null = null
  await page.route(TRIP_SUBMIT_URL, async (route) => {
    payload = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill(ok({ applicationId: '77', submittedAt: '2026-11-16T12:00:00+08:00' }))
  })
  await login(page)
  await openApply(page, '出差')
  await page.getByText('客户拜访', { exact: true }).click()
  await pickCity(page, '出发城市', '上海')
  await pickCity(page, '目的城市', '杭州')
  await page.getByPlaceholder('请说明出差目的与安排').fill('现场需求评审')
  await fillPicker(page, '选择开始时间（整点）', `${day(20)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(22)} 18:00`)
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(page.getByText('出差申请已提交', { exact: true })).toBeVisible()

  expect(payload!.businessType).toBe('CUSTOMER_VISIT')
  expect(payload!.departureCity).toBe('上海')
  expect(payload!.destinationCity).toBe('杭州')
  expect(payload!.purpose).toBe('现场需求评审')
  expect(String(payload!.startTime)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00\+08:00$/)
  expect(String(payload!.endTime)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00\+08:00$/)
  expect(String(payload!.requestId)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('出差页：时段冲突（409）显示类别标题 + 服务端原话', async ({ page }) => {
  await page.route(TRIP_SUBMIT_URL, (r) => r.fulfill(fail(409, 'LEAVE_TIME_OVERLAP', '该时段已有请假或出差申请')))
  await login(page)
  await openApply(page, '出差')
  await page.getByText('客户拜访', { exact: true }).click()
  await pickCity(page, '出发城市', '上海')
  await pickCity(page, '目的城市', '杭州')
  await page.getByPlaceholder('请说明出差目的与安排').fill('冲突测试')
  await fillPicker(page, '选择开始时间（整点）', `${day(20)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(21)} 09:00`)
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  // 标题是类别名，详情里才是服务端原话，避免同一句话显示两遍
  const alert = page.locator('.ant-alert').filter({ hasText: '时段冲突' })
  await expect(alert).toBeVisible()
  await expect(alert.getByText(/该时段已有请假或出差申请/)).toBeVisible()
  await expect(page.getByText('出差申请已提交', { exact: true })).toHaveCount(0)
})

test('出差页：今天内已过去的钟点被本地拦下且不发起请求', async ({ page }) => {
  let called = 0
  await page.route(TRIP_SUBMIT_URL, async (route) => {
    called += 1
    await route.fulfill(ok({}))
  })
  await login(page)
  await openApply(page, '出差')
  await page.getByText('客户拜访', { exact: true }).click()
  await pickCity(page, '出发城市', '上海')
  await pickCity(page, '目的城市', '杭州')
  await page.getByPlaceholder('请说明出差目的与安排').fill('补报测试')

  const bjNow = new Date(Date.now() + 8 * 3600_000)
  const today = `${bjNow.getUTCFullYear()}-${pad(bjNow.getUTCMonth() + 1)}-${pad(bjNow.getUTCDate())}`
  const pastHour = pad(Math.max(0, bjNow.getUTCHours() - 2))
  const futureHour = pad(Math.min(23, bjNow.getUTCHours() + 2))
  await fillPicker(page, '选择开始时间（整点）', `${today} ${pastHour}:00`)
  await fillPicker(page, '选择结束时间（整点）', `${today} ${futureHour}:00`)
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  await expect(page.getByText(/不能早于当前时间/)).toBeVisible()
  expect(called).toBe(0)
})

test('报销页：凭证与表单一起提交，失败保留内容，原样重试复用请求标识', async ({ page }) => {
  let drafts = 0
  const bodies: string[] = []
  await page.route(EXPENSE_CREATE_URL, (route) => {
    drafts++
    return route.fulfill(ok({ id: '41' }))
  })
  await page.route(EXPENSE_SUBMIT_URL, async (route) => {
    expect(route.request().headers()['content-type']).toMatch(/multipart\/form-data;.*boundary=/)
    bodies.push(route.request().postData() ?? '')
    await route.fulfill(bodies.length === 1
      ? fail(503, 'INTERNAL_ERROR', '附件存储未配置')
      : ok({ applicationId: '55', submittedAt: '2026-11-16T12:30:00+08:00' }))
  })
  await login(page)
  await openApply(page, '差旅报销')
  await expect(page.getByRole('button', { name: /^保\s*存$/ })).toHaveCount(0)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test'),
  })
  await expect(page.getByText('receipt.pdf', { exact: true })).toBeVisible()
  expect(bodies).toHaveLength(0)
  await page.getByText('项目实施', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-6)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-4)} 18:00`)
  const purpose = page.getByPlaceholder('请说明本次报销对应的行程与费用构成')
  await purpose.fill('已完成行程')
  await page.getByRole('button', { name: /提交审批/ }).click()
  await expect(page.locator('.ant-alert')).toBeVisible()
  await expect(purpose).toHaveValue('已完成行程')
  await expect(page.getByText('receipt.pdf', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /提交审批/ }).click()
  await expect(page.getByText('差旅报销已提交审批', { exact: true })).toBeVisible()
  expect(drafts).toBe(0)
  expect(bodies).toHaveLength(2)
  for (const body of bodies) {
    expect(body).toContain('name="request"')
    expect(body).toContain('name="files"; filename="receipt.pdf"')
  }
  const key = (body: string) => body.match(/"requestId":"([a-f0-9-]{36})"/)?.[1]
  expect(key(bodies[0]!)).toBeTruthy()
  expect(key(bodies[1]!)).toBe(key(bodies[0]!))
})

test('报销页：没有凭证也可以直接提交', async ({ page }) => {
  await page.route(EXPENSE_SUBMIT_URL, async (route) => {
    const body = route.request().postData() ?? ''
    expect(body).toContain('name="request"')
    expect(body).not.toContain('name="files"')
    await route.fulfill(ok({ applicationId: '56', submittedAt: '2026-11-16T12:30:00+08:00' }))
  })
  await login(page)
  await openApply(page, '差旅报销')
  await page.getByText('项目实施', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-6)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-4)} 18:00`)
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('无凭证报销')
  await page.getByRole('button', { name: /提交审批/ }).click()
  await expect(page.getByText('差旅报销已提交审批', { exact: true })).toBeVisible()
})

/*
 * 2026-11 审批路径规则（`docs/api/approval-routing-rules-2026-11.md`）新增的两个 422：
 * 出差与差旅报销都必须把它们如实地当成「这次提交不被接受」，而不是通用的「查不到审批人」。
 */
test('出差页：总部负责人本人申请（422 APPLICANT_APPROVAL_UNSUPPORTED）显示对应标题与服务端原话', async ({ page }) => {
  await page.route(TRIP_SUBMIT_URL, (r) =>
    r.fulfill(fail(422, 'APPLICANT_APPROVAL_UNSUPPORTED', '总部负责人本人申请暂不支持提交')))

  await login(page)
  await openApply(page, '出差')
  await page.getByText('客户拜访', { exact: true }).click()
  await pickCity(page, '出发城市', '上海')
  await pickCity(page, '目的城市', '杭州')
  await page.getByPlaceholder('请说明出差目的与安排').fill('总部负责人申请测试')
  await fillPicker(page, '选择开始时间（整点）', `${day(20)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(21)} 09:00`)
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  const alert = page.locator('.ant-alert').filter({ hasText: '该情形暂不支持' })
  await expect(alert).toBeVisible()
  await expect(alert.getByText(/总部负责人本人申请暂不支持提交/)).toBeVisible()
  // 不能落到通用的「无法确定审批人」标题上，也不能谎报提交成功
  await expect(page.locator('.ant-alert').filter({ hasText: '无法确定审批人' })).toHaveCount(0)
  await expect(page.getByText('出差申请已提交', { exact: true })).toHaveCount(0)
  // 已填内容保留
  await expect(page.getByPlaceholder('请说明出差目的与安排')).toHaveValue('总部负责人申请测试')
})

test('报销页：缺少可用财务复核人（422 APPROVER_UNAVAILABLE）如实提示，不谎报提交', async ({ page }) => {
  await page.route(EXPENSE_SUBMIT_URL, (r) =>
    r.fulfill(fail(422, 'APPROVER_UNAVAILABLE', '必要审批人缺失或缺少办理权限')))

  await login(page)
  await openApply(page, '差旅报销')
  await page.getByText('项目实施', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-6)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-4)} 18:00`)
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('财务复核人不可用测试')
  await page.getByRole('button', { name: /提交审批/ }).click()

  const alert = page.locator('.ant-alert').filter({ hasText: '无法确定有效审批人' })
  await expect(alert).toBeVisible()
  await expect(alert.getByText(/必要审批人缺失或缺少办理权限/)).toBeVisible()
  await expect(page.getByText('差旅报销已提交审批', { exact: true })).toHaveCount(0)
})
