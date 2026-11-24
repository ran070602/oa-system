import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 费用报销申请页（`/expense-applications`）。
 * 契约：`docs/api/approval-operations-implementation.md` 的「## 费用报销」（后端 `c663781`）。
 *
 * 与差旅报销是**两套端点与数据表**：本文件只覆盖普通费用报销。
 */

const DEPARTMENTS_URL = /\/api\/v1\/departments\/tree/
const PREVIEW_URL = /\/api\/v1\/expense-applications\/preview$/
const SUBMIT_URL = /\/api\/v1\/expense-applications$/

const DEPARTMENT_TREE = [
  {
    id: 1,
    code: 'HQ',
    name: '总部',
    parentId: null,
    managerName: '总部负责人',
    employeeCount: 2,
    children: [
      { id: 3, code: 'TECH', name: '技术部', parentId: 1, parentName: '总部', managerName: '技术部负责人', employeeCount: 2 },
      { id: 12, code: 'FIN', name: '财务部', parentId: 1, parentName: '总部', managerName: '财务部负责人', employeeCount: 2 },
    ],
  },
]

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

/** 默认：部门树可加载（页面已不再有「预计审批路径」板块，预览接口不再被调用） */
async function stubBasics(page: Page) {
  await page.route(DEPARTMENTS_URL, (r) => r.fulfill(ok(DEPARTMENT_TREE)))
}

async function openExpenseApply(page: Page) {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("发起申请")').first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/apply')
  await page.getByText('费用报销', { exact: true }).first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/apply/expense')
}

async function pickDepartment(page: Page, name: string) {
  const item = page.locator('.ant-form-item').filter({ hasText: '预算部门' }).first()
  await item.locator('.ant-select-selector').click()
  await page.waitForTimeout(300)
  await page.locator('.ant-select-dropdown:visible').getByText(name, { exact: true }).first().click()
  await page.waitForTimeout(200)
}

async function fillValidForm(page: Page, amount = '128.5') {
  await pickDepartment(page, '技术部')
  await page.getByPlaceholder('请输入报销金额').fill(amount)
  await page.getByPlaceholder('例如：办公用品、差旅杂费、业务招待').fill('办公用品')
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await stubBasics(page)
})

test('费用报销页：空表单提交被拦下，且不发任何请求', async ({ page }) => {
  let submitted = 0
  await page.route(SUBMIT_URL, (r) => {
    submitted += 1
    return r.fulfill(ok({ applicationId: '1', submittedAt: '2026-11-24T10:00:00+08:00' }))
  })

  await loginAs(page, 'E003')
  await openExpenseApply(page)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await page.waitForTimeout(400)

  const errors = await page.locator('.ant-form-item-explain-error').allTextContents()
  expect(errors.join(' ')).toContain('预算部门')
  expect(errors.join(' ')).toContain('费用类型')
  expect(submitted).toBe(0)
})

test('费用报销页：只填了一个字段时不飘红，点提交后才提示未填字段', async ({ page }) => {
  await loginAs(page, 'E003')
  await openExpenseApply(page)
  // 只填预算部门：金额与费用类型还空着
  await pickDepartment(page, '技术部')
  await page.waitForTimeout(800)

  // 字段级红字只应出现在点击「提交申请」之后 —— 提前标红会让人以为表单坏了
  await expect(page.locator('.ant-form-item-explain-error')).toHaveCount(0)

  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  const errors = page.locator('.ant-form-item-explain-error')
  await expect(errors.first()).toBeVisible()
  const text = (await errors.allTextContents()).join(' ')
  expect(text).toContain('金额')
  expect(text).toContain('费用类型')
})

test('费用报销页：已去掉「预计审批路径」板块，提交回执与其它申请同形', async ({ page }) => {
  let body: Record<string, unknown> | null = null
  let previewCalls = 0
  await page.route(PREVIEW_URL, (r) => {
    previewCalls += 1
    return r.fulfill(ok({ estimatedNodes: [] }))
  })
  await page.route(SUBMIT_URL, (r) => {
    body = r.request().postDataJSON() as Record<string, unknown>
    return r.fulfill(ok({ applicationId: '91', submittedAt: '2026-11-24T10:20:00+08:00' }))
  })

  await loginAs(page, 'E003')
  await openExpenseApply(page)
  await fillValidForm(page, '128.50')
  await page.waitForTimeout(1200)

  // 板块已下线：页面不再出现「预计审批路径」，也不再请求预览接口
  await expect(page.getByText('预计审批路径')).toHaveCount(0)
  await expect(page.getByText('预计', { exact: true })).toHaveCount(0)
  expect(previewCalls).toBe(0)

  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(page.getByText('费用报销申请已提交', { exact: true })).toBeVisible()
  await expect(page.getByText('申请编号：91', { exact: true })).toBeVisible()
  // 与其它申请一致：只显示标题 + 申请编号，不摆原始时间戳
  await expect(page.getByText('提交时间')).toHaveCount(0)

  expect(body).not.toBeNull()
  expect(body!.budgetDepartmentId).toBe(3)
  /*
   * 契约：金额以十进制字符串提交，避免大金额精度丢失。
   * 这里断言**类型是 string**（若实现转成 number，`typeof` 立刻失败）；
   * 值断言用 '128.5'：`a-input-number` 会把用户输入的 `128.50` 规范化掉末尾的 0，
   * 数值与精度都不变，只是尾零没了 —— 不要为此写死 '128.50'。
   * 超大金额（16 位整数 + 两位小数）的精度由 `tests/expense.spec.ts` 的单测把守。
   */
  expect(typeof body!.requestedAmount).toBe('string')
  expect(body!.requestedAmount).toBe('128.5')
  expect(body!.expenseType).toBe('办公用品')
  expect(String(body!.requestId)).toMatch(/^[0-9a-f-]{36}$/)
})

test('费用报销页：审批人不可用（422）如实提示服务端原话，不谎报成功', async ({ page }) => {
  await page.route(SUBMIT_URL, (r) =>
    r.fulfill(fail(422, 'APPROVER_UNAVAILABLE', '缺少可用的财务复核人')))

  await loginAs(page, 'E003')
  await openExpenseApply(page)
  await fillValidForm(page)
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  const alert = page.locator('.ant-alert').filter({ hasText: '无法确定有效审批人' })
  await expect(alert).toBeVisible()
  await expect(alert.getByText(/缺少可用的财务复核人/)).toBeVisible()
  await expect(page.getByText('费用报销申请已提交')).toHaveCount(0)
})

test('费用报销页：网络中断属结果未知，绝不显示成功，重试沿用同一请求标识', async ({ page }) => {
  const requestIds: string[] = []
  let first = true
  await page.route(SUBMIT_URL, (r) => {
    requestIds.push((r.request().postDataJSON() as { requestId: string }).requestId)
    if (first) {
      first = false
      return r.abort('connectionfailed')
    }
    return r.fulfill(ok({ applicationId: '92', submittedAt: '2026-11-24T10:30:00+08:00' }))
  })

  await loginAs(page, 'E003')
  await openExpenseApply(page)
  await fillValidForm(page)
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /提交申请|提交中/ }).click()

  await expect(page.getByText('无法连接服务器').first()).toBeVisible()
  await expect(page.getByText('费用报销申请已提交')).toHaveCount(0)

  await page.getByRole('button', { name: /提交申请|提交中/ }).click()
  await expect(page.getByText('费用报销申请已提交', { exact: true })).toBeVisible()
  expect(requestIds).toHaveLength(2)
  expect(requestIds[1]).toBe(requestIds[0])
})

test('费用报销页：部门树加载失败时如实提示并可重试，重试成功后失败提示必须消失', async ({ page }) => {
  let attempts = 0
  await page.route(DEPARTMENTS_URL, (r) => {
    attempts += 1
    if (attempts === 1) return r.fulfill(fail(500, 'INTERNAL_ERROR', '服务暂时不可用'))
    return r.fulfill(ok(DEPARTMENT_TREE))
  })

  await loginAs(page, 'E003')
  await openExpenseApply(page)
  await page.waitForTimeout(600)

  // 失败态必须有具体说明（不只是「预算部门」这个标签本身）与可点的重试入口
  await expect(page.getByText(/预算部门加载失败/)).toBeVisible()
  // antd 会在两个中文字的按钮名里插空格（「重 试」），所以用正则匹配
  const retry = page.getByRole('button', { name: /重\s*试/ })
  await expect(retry).toBeVisible()
  await retry.click()
  await expect.poll(() => attempts).toBeGreaterThan(1)

  // 重试成功后：失败提示与「无权限」横幅都必须消失，提交按钮恢复可用
  await expect(page.getByText(/预算部门加载失败/)).toHaveCount(0)
  await expect(page.getByText('没有权限查看')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /提交申请|提交中/ })).toBeEnabled()
})
