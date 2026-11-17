import { expect, test, type Page } from '@playwright/test'

/**
 * 出差 / 差旅报销 页面测试。
 *
 * **接口以后端 `modules/travel` 实际契约为准**（已读源码核对），本文件只做响应替身：
 * 替身仅存在于测试里，产品代码没有任何 mock 分支。
 *
 * 本批覆盖的四条用户要求：
 * 1. 红字只在「字段被交互过」或「点过提交」之后出现，进页面不飘红（与请假一致）；
 * 2. 审批人为部门负责人、规则与请假一致（后端解析，前端只如实描述）；
 * 3. 报销页去掉「草稿」概念，凭证附件是**表单里的一个字段**，且「先保存再上传」；
 * 4. 出差城市是国内城市下拉，且允许「其他」手工输入。
 */

const TRIP_SUBMIT_URL = /\/api\/v1\/business-trips$/
const TRIP_TODO_URL = /\/api\/v1\/business-trips\/todo/
const EXPENSE_CREATE_URL = /\/api\/v1\/travel-expense-drafts$/
const EXPENSE_LIST_URL = /\/api\/v1\/travel-expense-drafts$/
const EXPENSE_SUBMIT_URL = /\/api\/v1\/travel-expenses$/
const ATTACH_LIST_URL = /\/api\/v1\/travel-expense-drafts\/\d+\/attachments$/
const ATTACH_UPLOAD_URL = /\/api\/v1\/travel-expense-drafts\/\d+\/attachments$/

function ok(data: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }) }
}
function fail(status: number, code: string, message: string, data: unknown = null) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data }) }
}

async function login(page: Page) {
  await page.goto('/login')
  await page.getByTestId('demo-E003').click()
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL((url) => url.pathname === '/dashboard')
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

/** 默认拦掉列表类请求，避免 Mock 模式下打到真实后端触发登出 */
test.beforeEach(async ({ page }) => {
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

test('出差页：结果页说明审批人按部门负责人解析（与请假一致）', async ({ page }) => {
  await page.route(TRIP_SUBMIT_URL, (r) => r.fulfill(ok({ applicationId: '79', submittedAt: '2026-11-16T12:00:00+08:00' })))
  await login(page)
  await openApply(page, '出差')
  await page.getByText('客户拜访', { exact: true }).click()
  await pickCity(page, '出发城市', '上海')
  await pickCity(page, '目的城市', '杭州')
  await fillPicker(page, '选择开始时间（整点）', `${day(22)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(23)} 18:00`)
  await page.getByPlaceholder('请说明出差目的与安排').fill('审批人口径')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  await expect(page.getByText('出差申请已提交', { exact: true })).toBeVisible()
  await expect(page.getByText(/审批人按部门负责人解析，与请假一致/)).toBeVisible()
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

/* ====================== 需求 3：报销页结构与先保存 ====================== */

test('报销页：凭证附件是表单字段，保存前锁定、保存后解锁', async ({ page }) => {
  await page.route(EXPENSE_CREATE_URL, async (route) => {
    if (route.request().method() === 'POST') await route.fulfill(ok({ id: '41' }))
    else await route.fulfill(ok([]))
  })
  await page.route(ATTACH_LIST_URL, (r) => r.fulfill(ok([])))

  await login(page)
  await openApply(page, '差旅报销')

  // 附件是表单里的一个 label，不是一个独立卡片
  const attachItem = page.locator('.ant-form-item').filter({ hasText: '凭证附件' }).first()
  await expect(attachItem).toBeVisible()
  await expect(attachItem.getByText(/保存报销单后即可上传凭证/)).toBeVisible()
  await expect(page.getByRole('button', { name: '上传凭证' })).toHaveCount(0)

  // 填表 → 保存
  await page.getByText('项目实施', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-6)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-4)} 18:00`)
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('上海行程交通住宿')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^保\s*存$/ }).click()

  // 保存后：附件字段解锁 + 出现提交审批
  // 注意 antd Upload 会把按钮再包一层 span[role=button]，所以取第一个匹配
  await expect(page.getByRole('button', { name: '上传凭证' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /提交审批/ }).first()).toBeVisible()
  await expect(page.getByText(/报销单号 41 已保存/)).toBeVisible()
})

test('报销页：提交审批走 /v1/travel-expenses，成功后显示申请编号', async ({ page }) => {
  let submitBody: Record<string, unknown> | null = null
  await page.route(EXPENSE_CREATE_URL, async (route) => {
    if (route.request().method() === 'POST') await route.fulfill(ok({ id: '43' }))
    else await route.fulfill(ok([]))
  })
  await page.route(ATTACH_LIST_URL, (r) => r.fulfill(ok([])))
  await page.route(EXPENSE_SUBMIT_URL, async (route) => {
    submitBody = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill(ok({ applicationId: '55', submittedAt: '2026-11-16T12:30:00+08:00' }))
  })

  await login(page)
  await openApply(page, '差旅报销')
  await page.getByText('其他', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-3)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-2)} 18:00`)
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('提交审批联调')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^保\s*存$/ }).click()
  await expect(page.getByText(/报销单号 43 已保存/)).toBeVisible()

  await page.getByRole('button', { name: /提交审批/ }).click()
  await expect(page.getByText('差旅报销已提交审批', { exact: true })).toBeVisible()
  // 报销是**单级审批**（只有部门负责人）：文案不能写成「与请假一致」，请假会按时长追加二级
  await expect(page.getByText(/已进入审批流程（由部门负责人审批）/)).toBeVisible()

  expect(submitBody).not.toBeNull()
  expect(String(submitBody!.draftId)).toBe('43')
  expect(String(submitBody!.requestId)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/)
})

test('报销页：审批端点未接通（404）时如实提示，不谎报已提交', async ({ page }) => {
  await page.route(EXPENSE_CREATE_URL, async (route) => {
    if (route.request().method() === 'POST') await route.fulfill(ok({ id: '44' }))
    else await route.fulfill(ok([]))
  })
  await page.route(ATTACH_LIST_URL, (r) => r.fulfill(ok([])))
  await page.route(EXPENSE_SUBMIT_URL, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))

  await login(page)
  await openApply(page, '差旅报销')
  await page.getByText('其他', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-3)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-2)} 18:00`)
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('未接通测试')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^保\s*存$/ }).click()
  await expect(page.getByText(/报销单号 44 已保存/)).toBeVisible()

  await page.getByRole('button', { name: /提交审批/ }).click()
  await expect(page.getByText('审批接口尚未接通')).toBeVisible()
  await expect(page.getByText('差旅报销已提交审批', { exact: true })).toHaveCount(0)
})

test('报销页：保存报销单允许过去时间（后端 allowPast=true），与出差规则不同', async ({ page }) => {
  let called = 0
  await page.route(EXPENSE_CREATE_URL, async (route) => {
    if (route.request().method() === 'POST') {
      called += 1
      await route.fulfill(ok({ id: '45' }))
    } else await route.fulfill(ok([]))
  })
  await page.route(ATTACH_LIST_URL, (r) => r.fulfill(ok([])))

  await login(page)
  await openApply(page, '差旅报销')
  await page.getByText('项目实施', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-6)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-5)} 18:00`)
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('已完成行程')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^保\s*存$/ }).click()

  expect(called).toBe(1)
  await expect(page.getByText(/不能早于当前时间/)).toHaveCount(0)
})

test('报销页：附件上传走真实端点，失败时如实回显服务端原因', async ({ page }) => {
  await page.route(EXPENSE_CREATE_URL, async (route) => {
    if (route.request().method() === 'POST') await route.fulfill(ok({ id: '46' }))
    else await route.fulfill(ok([]))
  })
  await page.route(ATTACH_LIST_URL, (r) => r.fulfill(ok([])))
  await page.route(ATTACH_UPLOAD_URL, (r) => r.fulfill(fail(503, '', '附件存储未配置')))

  await login(page)
  await openApply(page, '差旅报销')
  await page.getByText('其他', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${day(-2)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${day(-1)} 09:00`)
  await page.getByPlaceholder('请说明本次报销对应的行程与费用构成').fill('附件失败测试')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /^保\s*存$/ }).click()
  await expect(page.getByText(/报销单号 46 已保存/)).toBeVisible()

  await page.locator('input[type="file"]').setInputFiles({
    name: '发票.png',
    mimeType: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  })
  await expect(page.getByText(/附件存储未配置/)).toBeVisible()
})
