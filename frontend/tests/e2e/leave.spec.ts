import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'
import { stubStaffApplicationsEmpty } from './support/staff-applications'
import { stubExpenseApplicationsEmpty } from './support/expense-applications'

/**
 * 请假审批 V1 前端交互测试。
 *
 * **测试替身说明**：后端目前还没有实现请假接口，这里用 Playwright 的 `page.route()`
 * 在网络层做替身 —— 替身只存在于本测试文件，产品代码里**没有任何 mock 分支**。
 * 这样既能验证前端逻辑，又不会让演示数据有机会伪装成真实业务结果。
 *
 * 登录同样由替身扮演（`support/auth.ts`）：前端已删除运行时 Mock 模式，
 * 浏览器用例必须在网络层回答 `/api/v1/auth/*`。
 */

// 用正则而不是 glob：`**/...applications?*` 里的 `?` 在 glob 中表示「任意单字符」，
// 会把 `/leave-applications/preview` 一起匹配进来，导致预览拿到列表载荷。
const SUBMIT_URL = /\/api\/v1\/leave-applications$/
const PREVIEW_URL = /\/api\/v1\/leave-applications\/preview$/
const MINE_URL = /\/api\/v1\/leave-applications\?/
// 审批中心右栏的详情接口。负向断言 preview：`/leave-applications/preview` 是表单预览，不是详情。
// 同理尾部的 `[^/?]+$` 让 `/leave-applications/{id}/withdraw` 之类子路径不会被误拦。
const DETAIL_URL = /\/api\/v1\/leave-applications\/(?!preview$)[^/?]+$/
const TASKS_URL = /\/api\/v1\/approval-tasks/

const EMPTY_PAGE = { page: 1, size: 10, total: 0, records: [] }

function fulfilled(data: unknown) {
  return JSON.stringify({ code: 'OK', message: '成功', data, traceId: 'test-trace' })
}

function failed(status: number, code: string, message: string) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data: null }) }
}

/** 取 N 天后的日期字符串（避免测试依赖固定日期，跨天运行也不会变成"补提过去"） */
function futureDate(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

async function fillPicker(page: Page, placeholder: string, value: string) {
  const input = page.getByPlaceholder(placeholder)
  await input.click()
  await input.fill(value)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
}

/** 填一份合法表单 */
async function fillValidForm(page: Page) {
  await page.getByText('事假', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${futureDate(3)} 09:00`)
  await fillPicker(page, '选择结束时间（整点）', `${futureDate(3)} 12:00`)
  await page.getByPlaceholder('请说明请假原因').fill('家里有事')
}

/** 默认让预览返回一条预计节点，避免每个用例都被未接通状态干扰 */
async function stubPreview(page: Page) {
  await page.route(PREVIEW_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ durationHours: 3, estimatedNodes: [{ nodeName: '部门负责人审批', assigneeName: null }] }),
    }),
  )
}

/**
 * 登录后统一用页面内（SPA）导航，不用 `page.goto()`：
 * 整页刷新会重建侧栏与页面状态，断言时机不稳定。
 */
async function openSidebar(page: Page, label: string) {
  await page.locator(`.oa-sider__menu li.ant-menu-item:has-text("${label}")`).first().click()
}

async function goApplyLeave(page: Page) {
  await openSidebar(page, '发起申请')
  await expect(page).toHaveURL((url) => url.pathname === '/apply')
  await page.getByText('请假', { exact: true }).first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/apply/leave')
}

async function openApprovalTab(page: Page, tab: '待我审批' | '我的申请' | '我已审批') {
  await openSidebar(page, '审批中心')
  await expect(page).toHaveURL((url) => url.pathname.startsWith('/approvals/'))
  if (tab !== '待我审批') {
    await page.getByRole('tab', { name: tab }).click()
  }
}

/**
 * 默认替身：把所有请假 / 待办接口都拦住。
 *
 * 不拦的话，这些请求会被 Vite 代理打到**真实后端**：未实现的路径返回 401，
 * 前端会进入认证恢复流程，被测页面根本不会停留在预期状态。
 * 用例内后注册的路由优先级更高，可以覆盖这里的默认值。
 */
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
  await page.route(TASKS_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(EMPTY_PAGE) }),
  )
  await page.route(MINE_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(EMPTY_PAGE) }),
  )
  // 审批中心改版后（左卡片列表 + 右详情面板）：列表只要非空就会**自动选中第一行**并请求详情，
  // 所以详情也必须默认拦住 —— 否则同样会被代理打到真实后端 → 401 → 登出。
  await page.route(DETAIL_URL, (route) => route.fulfill(failed(404, 'NOT_FOUND', '接口不存在')))
      // 三类业务合并后，每个页签都会同时请求三个来源
      const emptyTrip = { status: 200, contentType: 'application/json', body: fulfilled(EMPTY_PAGE) }
      await page.route(TRIP_TODO_URL, (route) => route.fulfill(emptyTrip))
      await page.route(TRIP_MINE_URL, (route) => route.fulfill(emptyTrip))
      await page.route(TRIP_DONE_URL, (route) => route.fulfill(emptyTrip))
      await page.route(TRIP_DETAIL_URL, (route) => route.fulfill(failed(404, 'NOT_FOUND', '接口不存在')))
      await page.route(EXPENSE_TODO_URL, (route) => route.fulfill(emptyTrip))
      await page.route(EXPENSE_MINE_URL, (route) => route.fulfill(emptyTrip))
      await page.route(EXPENSE_DONE_URL, (route) => route.fulfill(emptyTrip))
      await page.route(EXPENSE_DETAIL_URL, (route) => route.fulfill(failed(404, 'NOT_FOUND', '接口不存在')))
      // 人事三类（加班/转正/离职）同样要兜住：中心的六个来源现在是同时请求的
      await stubStaffApplicationsEmpty(page)
  await stubExpenseApplicationsEmpty(page)
})

test('表单校验：空表单提交被拦下，且不发任何请求', async ({ page }) => {
  let submitCalls = 0
  await page.route(SUBMIT_URL, (route) => {
    submitCalls += 1
    return route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled({}) })
  })
  await stubPreview(page)
  await loginAs(page, 'E003')
  await goApplyLeave(page)

  await page.getByRole('button', { name: '提交申请' }).click()

  await expect(page.getByText('请选择请假类型')).toBeVisible()
  await expect(page.getByText('请选择开始时间')).toBeVisible()
  await expect(page.getByText('请选择结束时间')).toBeVisible()
  await expect(page.getByText('请填写请假事由')).toBeVisible()
  expect(submitCalls).toBe(0)
})

test('表单校验：结束时间不晚于开始时间时报错', async ({ page }) => {
  await stubPreview(page)
  await loginAs(page, 'E003')
  await goApplyLeave(page)

  await page.getByText('事假', { exact: true }).click()
  await fillPicker(page, '选择开始时间（整点）', `${futureDate(3)} 12:00`)
  await fillPicker(page, '选择结束时间（整点）', `${futureDate(3)} 09:00`)
  await page.getByPlaceholder('请说明请假原因').fill('家里有事')
  await page.getByRole('button', { name: '提交申请' }).click()

  await expect(page.getByText('结束时间必须晚于开始时间')).toBeVisible()
})

test('事由按 Unicode 码点计数：超过 500 字时给出提示', async ({ page }) => {
  await stubPreview(page)
  await loginAs(page, 'E003')
  await goApplyLeave(page)

  const textarea = page.getByPlaceholder('请说明请假原因')
  await textarea.fill('👍'.repeat(501))

  await expect(page.getByText('501 / 500')).toBeVisible()
  await page.getByRole('button', { name: '提交申请' }).click()
  await expect(page.getByText(/最多 500 字，当前 501 字/)).toBeVisible()
})

test('提交成功：显示服务端返回的申请编号', async ({ page }) => {
  await stubPreview(page)
  await page.route(SUBMIT_URL, (route) => {
    const body = route.request().postDataJSON() as { requestId?: string }
    // 幂等键必须是前端生成的 UUID
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/)
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ applicationId: 'APP-2026-0001', submittedAt: '2026-11-06T10:00:00+08:00' }),
    })
  })
  await loginAs(page, 'E003')
  await goApplyLeave(page)
  await fillValidForm(page)

  await page.getByRole('button', { name: '提交申请' }).click()

  await expect(page.getByText('请假申请已提交')).toBeVisible()
  await expect(page.getByText('申请编号：APP-2026-0001')).toBeVisible()
})

test('提交遇到时段重叠（409）：表单级提示且已填内容保留', async ({ page }) => {
  await stubPreview(page)
  await page.route(SUBMIT_URL, (route) =>
    route.fulfill(failed(409, 'LEAVE_TIME_OVERLAP', '与已有申请重叠')),
  )
  await loginAs(page, 'E003')
  await goApplyLeave(page)
  await fillValidForm(page)

  await page.getByRole('button', { name: '提交申请' }).click()

  await expect(page.getByText('该时段无法提交')).toBeVisible()
  // 实现文档：该错误码同时覆盖「历史记录无法确认」的情形
  await expect(page.getByText(/历史记录冲突/)).toBeVisible()
  await expect(page.getByText('请假申请已提交')).toHaveCount(0)
  // 内容保留，用户可以直接改时间重试
  await expect(page.getByPlaceholder('请说明请假原因')).toHaveValue('家里有事')
})

test('提交遇到网络中断：提示结果未知，绝不显示提交成功', async ({ page }) => {
  await stubPreview(page)
  await page.route(SUBMIT_URL, (route) => route.abort('failed'))
  await loginAs(page, 'E003')
  await goApplyLeave(page)
  await fillValidForm(page)

  await page.getByRole('button', { name: '提交申请' }).click()

  await expect(page.getByText('提交结果未知')).toBeVisible()
  await expect(page.getByText(/无法确认是否已提交成功/)).toBeVisible()
  await expect(page.getByText('请假申请已提交')).toHaveCount(0)
})

test('提交遇到 403：显示无权限提示', async ({ page }) => {
  await stubPreview(page)
  await page.route(SUBMIT_URL, (route) => route.fulfill(failed(403, 'FORBIDDEN', '无权操作')))
  await loginAs(page, 'E003')
  await goApplyLeave(page)
  await fillValidForm(page)

  await page.getByRole('button', { name: '提交申请' }).click()

  await expect(page.getByText('没有权限执行该操作')).toBeVisible()
})

test('防重复提交：提交进行中按钮禁用，只发出一次请求', async ({ page }) => {
  await stubPreview(page)
  let submitCalls = 0
  await page.route(SUBMIT_URL, async (route) => {
    submitCalls += 1
    await new Promise((resolve) => setTimeout(resolve, 700))
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ applicationId: 'APP-1', submittedAt: '2026-11-06T10:00:00+08:00' }),
    })
  })
  await loginAs(page, 'E003')
  await goApplyLeave(page)
  await fillValidForm(page)

  const submitButton = page.getByRole('button', { name: /提交中…|提交申请/ })
  await submitButton.click()

  // 提交进行中：按钮进入 loading 且被禁用
  await expect(page.getByRole('button', { name: '提交中…' })).toBeDisabled()
  await expect(page.getByText('请假申请已提交')).toBeVisible()
  expect(submitCalls).toBe(1)
})

test('预计审批路径：标注「预计」并说明不等于提交结果', async ({ page }) => {
  await stubPreview(page)
  await loginAs(page, 'E003')
  await goApplyLeave(page)
  await fillValidForm(page)

  await expect(page.getByText('预计', { exact: true })).toBeVisible()
  await expect(page.getByText(/不是提交结果/)).toBeVisible()
  await expect(page.getByText('部门负责人审批')).toBeVisible()
})

test('预计路径接口未接通（404）：如实说明而不是编造节点', async ({ page }) => {
  await page.route(PREVIEW_URL, (route) => route.fulfill(failed(404, 'NOT_FOUND', '接口不存在')))
  await loginAs(page, 'E003')
  await goApplyLeave(page)
  await fillValidForm(page)

    // 顶部提示条也含这句文案，收窄到预览错误区（既存的定位歧义）
    await expect(page.locator('.oa-leave__preview-error')).toContainText('接口尚未接通')
  await expect(page.getByText('部门负责人审批')).toHaveCount(0)
})

test('我的申请：渲染服务端返回的真实行，状态文案取自契约口径', async ({ page }) => {
  await page.route(MINE_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({
        page: 1,
        size: 10,
        total: 1,
        records: [
          // 形状照抄实现文档 leave-v1-implementation.md 第 38 行的真实报文
          {
            applicationId: '15',
            businessType: 'leave',
            leaveType: 'PERSONAL',
            applicantId: '3',
            applicantName: '技术部员工',
            departmentName: '技术部',
            startTime: '2048-10-22T16:00+08:00',
            endTime: '2048-10-25T16:00+08:00',
            durationHours: 72,
            reason: 'integration fixture',
            status: 'PENDING',
            submittedAt: '2026-11-06T16:47:49.702+08:00',
            currentNode: { nodeKey: 'firstApproval', nodeName: '一级审批', assigneeName: '技术部负责人' },
            allowedActions: [],
            taskId: null,
            taskCreatedAt: null,
          },
        ],
      }),
    }),
  )
  await loginAs(page, 'E003')
  await openApprovalTab(page, '我的申请')

  // 改版后左栏是卡片、右栏同时展示同一行详情，两边会出现同名文本（「事假」「72 小时」「一级审批」…），
  // 直接 page.getByText 会命中多个元素触发 strict 模式 —— 一律按 testid 收窄。
  const card = page.getByTestId('approval-card')
  await expect(card).toHaveCount(1)
    // 卡片标题只写申请级别的业务名；子类型与时长在右栏详情
    await expect(card.getByText('请假', { exact: true })).toBeVisible()
    const detailFields = page.getByTestId('approval-detail').locator('.ant-descriptions-item-content')
    await expect(detailFields.getByText('事假', { exact: true })).toBeVisible()
    await expect(detailFields.getByText('72 小时')).toBeVisible()
  // 契约口径：PENDING → 审批中
  await expect(card.getByText('审批中', { exact: true })).toBeVisible()
  await expect(card.getByText('一级审批')).toBeVisible()
  // 真实报文里的 startTime 是分钟精度
  await expect(card.getByText('2048-10-22 16:00')).toBeVisible()
  // submittedAt 带毫秒，展示按前 16 位截断
  await expect(card.getByText('2026-11-06 16:47')).toBeVisible()
  // 卡片现在能显示事由（真实报文含 reason）
  await expect(card.getByText('integration fixture')).toBeVisible()

  // 右栏（列表加载后自动选中第一行）：申请编号、当前节点、状态同样取自这一行
  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByText(/申请编号\s*15/)).toBeVisible()
  await expect(detail.getByText('一级审批')).toBeVisible()
  await expect(detail.getByText('申请状态')).toBeVisible()
  // 字段值收窄到 descriptions 的取值区，避免和右栏头部的状态标签重名
  await expect(detail.locator('.ant-descriptions-item-content').getByText('审批中', { exact: true })).toBeVisible()
})

test('我的申请：空数据展示明确空态', async ({ page }) => {
  await page.route(MINE_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ page: 1, size: 10, total: 0, records: [] }),
    }),
  )
  await loginAs(page, 'E003')
  await openApprovalTab(page, '我的申请')

  await expect(page.getByText('还没有发起过申请')).toBeVisible()
})

test('我的申请：接口未接通（404）时如实标识，不显示演示数据', async ({ page }) => {
  await page.route(MINE_URL, (route) => route.fulfill(failed(404, 'NOT_FOUND', '接口不存在')))
  // 三类业务都未接通时才整页替换；只有一类未接通时是列表内提示
  await page.route(TRIP_MINE_URL, (route) => route.fulfill(failed(404, 'NOT_FOUND', '接口不存在')))
  await page.route(EXPENSE_MINE_URL, (route) => route.fulfill(failed(404, 'NOT_FOUND', '接口不存在')))
  await loginAs(page, 'E003')
  await openApprovalTab(page, '我的申请')

  await expect(page.getByText('接口尚未接通')).toBeVisible()
})

test('我的申请：403 显示无权限', async ({ page }) => {
  await page.route(MINE_URL, (route) => route.fulfill(failed(403, 'FORBIDDEN', '无权操作')))
  // 合并七类来源后：**全部**无权限才整页 403；只有部分无权限时是列表内提示。
  // 这里必须把出差、差旅报销、人事三类、费用报销也设成 403，测的才是「整页无权限」。
  await page.route(TRIP_MINE_URL, (route) => route.fulfill(failed(403, 'FORBIDDEN', '无权操作')))
  await page.route(EXPENSE_MINE_URL, (route) => route.fulfill(failed(403, 'FORBIDDEN', '无权操作')))
  await page.route(/\/api\/v1\/staff-applications\/[^/]+\?/, (route) => route.fulfill(failed(403, 'FORBIDDEN', '无权操作')))
  await page.route(/\/api\/v1\/expense-applications\?/, (route) => route.fulfill(failed(403, 'FORBIDDEN', '无权操作')))
  await loginAs(page, 'E003')
  await openApprovalTab(page, '我的申请')

  await expect(page.getByText('没有权限查看')).toBeVisible()
})

test('待我处理：渲染真实任务，applicationId 与 taskId 同时保留', async ({ page }) => {
  await page.route(TASKS_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({
        page: 1,
        size: 10,
        total: 1,
        records: [
          {
            applicationId: 'APP-1001',
            taskId: 'TASK-77',
            businessType: 'leave',
            leaveType: 'SICK',
            applicantId: '5',
            applicantName: '行政专员',
            departmentName: '总部',
            startTime: '2026-11-11T09:00:00+08:00',
            endTime: '2026-11-11T18:00:00+08:00',
            durationHours: 9,
            status: 'PENDING',
            submittedAt: '2026-11-10T09:30:00+08:00',
            currentNode: { nodeKey: 'dept', nodeName: '部门负责人审批', assigneeName: '总部负责人' },
            allowedActions: ['APPROVE', 'REJECT'],
            taskCreatedAt: '2026-11-10T09:30:00+08:00',
          },
        ],
      }),
    }),
  )
  await loginAs(page, 'E003')
  await openApprovalTab(page, '待我审批')

  // 左栏卡片（不再有「查看」按钮）
  const card = page.getByTestId('approval-card')
  await expect(card).toHaveCount(1)
  await expect(card.getByText('行政专员')).toBeVisible()
    // 卡片标题只写业务名；子类型与时长在右栏详情
    await expect(card.getByText('请假', { exact: true })).toBeVisible()
    const detailFields = page.getByTestId('approval-detail').locator('.ant-descriptions-item-content')
    await expect(detailFields.getByText('病假', { exact: true })).toBeVisible()
    await expect(detailFields.getByText('9 小时')).toBeVisible()

  // 右栏（列表加载后自动选中第一行）里两个标识都要在：
  // 办理用 taskId、查详情用 applicationId，不能互相替代
  const detail = page.getByTestId('approval-detail')
  await expect(detail.getByText(/申请编号\s*APP-1001/)).toBeVisible()
  await expect(detail.getByText('任务编号')).toBeVisible()
  await expect(detail.getByText('TASK-77')).toBeVisible()
})

test('待我处理：空数据展示明确空态', async ({ page }) => {
  await page.route(TASKS_URL, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: fulfilled({ page: 1, size: 10, total: 0, records: [] }),
    }),
  )
  await loginAs(page, 'E003')
  await openApprovalTab(page, '待我审批')

  await expect(page.getByText('当前没有待处理的申请')).toBeVisible()
})

test('我已审批：已接入真实接口（第二批），空数据展示明确空态', async ({ page }) => {
  // 第二批把「我已审批」从占位改成真实页签：走 scope=done，默认替身返回空页。
  // 原来这里断言「我已审批：本批未接入」不出现 —— 占位页已删除，该断言恒真、不再有信息量，
  // 换成两条可验证的事实：页签确实调用真实接口 scope=done，且统计与返回的 total 一致。
  const taskUrls: string[] = []
  await page.route(TASKS_URL, (route) => {
    taskUrls.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'application/json', body: fulfilled(EMPTY_PAGE) })
  })
  await loginAs(page, 'E003')
  await openApprovalTab(page, '我已审批')

  await expect(page.getByText('还没有处理过审批')).toBeVisible()
  await expect.poll(() => taskUrls.some((url) => url.includes('scope=done'))).toBe(true)
  await expect(page.getByText('共 0 条')).toBeVisible()
})

/*
 * 与出差页同一套口径：请假也不允许"补提过去"，
 * 过去的时间在**面板里**就不可选（日期与今天已过去的整点都禁用），而不是等到提交才被拦。
 */
test('请假页：过去的时间在面板里就不可选（与出差口径一致）', async ({ page }) => {
  await loginAs(page, 'E003')
  await goApplyLeave(page)

  const pad = (n: number) => String(n).padStart(2, '0')
  const bjNow = new Date(Date.now() + 8 * 3600_000)
  const today = `${bjNow.getUTCFullYear()}-${pad(bjNow.getUTCMonth() + 1)}-${pad(bjNow.getUTCDate())}`
  const nowHour = bjNow.getUTCHours()

  for (const placeholder of ['选择开始时间（整点）', '选择结束时间（整点）']) {
    await page.getByPlaceholder(placeholder).click()
    await page.waitForTimeout(400)

    // ① 面板刚打开、还没选过日期（vc-picker 会传 null）：今天已过去的整点也必须禁用，
    //    否则第一次打开面板时仍能点中并确定一个过去的时间。
    const hourColumn = page.locator('.ant-picker-dropdown:visible .ant-picker-time-panel-column').first()
    const initialDisabledHours = await hourColumn.locator('li.ant-picker-time-panel-cell-disabled').count()
    expect(initialDisabledHours, `${placeholder} 刚打开面板时今天已过去的整点应当被禁用（当前 ${nowHour} 点）`).toBe(nowHour)
    // 反向断言：可选整点数必须是 24 - 当前小时 —— 这样在 00:xx（禁用 0 个）时断言一样有牙齿
    expect(
      await hourColumn.locator('li:not(.ant-picker-time-panel-cell-disabled)').count(),
      `${placeholder} 可选的整点数必须正好是今天还没到的钟点`,
    ).toBe(24 - nowHour)

    const pastCells = await page
      .locator('.ant-picker-dropdown:visible .ant-picker-cell[title]')
      .evaluateAll(
        (cells, todayStr) =>
          cells
            .filter((cell) => (cell.getAttribute('title') ?? '') < todayStr)
            .map((cell) => ({ date: cell.getAttribute('title'), disabled: cell.className.includes('ant-picker-cell-disabled') })),
        today,
      )
    expect(pastCells.length, `${placeholder} 的面板里应当有过去的日期`).toBeGreaterThan(0)
    expect(pastCells.filter((cell) => !cell.disabled), `${placeholder} 仍可选过去的日期：${JSON.stringify(pastCells)}`).toEqual([])

    // ② 选「今天」后：今天已过去的整点依然全部禁用（与出差页共用同一套 disabledTime 规则）
    await page.locator(`.ant-picker-dropdown:visible .ant-picker-cell[title="${today}"]`).click()
    await page.waitForTimeout(400)
    const disabledHours = await hourColumn.locator('li.ant-picker-time-panel-cell-disabled').count()
    expect(disabledHours, `${placeholder} 的今天已过去整点应当被禁用（当前 ${nowHour} 点）`).toBe(nowHour)

    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }
})
