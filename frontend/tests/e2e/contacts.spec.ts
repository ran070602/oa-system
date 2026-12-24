import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 组织通讯录（`/contacts`）浏览器测试。
 *
 * 契约：`docs/api/organization-contacts-v1.md`。
 * 员工列表与详情只走真实接口（`api/organization.ts` 里没有 mock 分支），
 * 所以本文件的替身只存在于测试里，断言的是页面在真实契约响应下的行为。
 *
 * 部门树同样由本文件替身提供（前端已无运行时 Mock 模式）。它的形状照抄后端
 * `OrganizationController.Department`：部门编码字段是 `deptCode`（不是 `code`），
 * 并且**没有 `employeeCount`** —— 页面必须能在拿不到人数时正常显示。
 */

const TREE_URL = /\/api\/v1\/departments\/tree$/
const CONTACT_LIST = /\/api\/v1\/contacts\?/
const CONTACT_DETAIL = /\/api\/v1\/contacts\/\d+$/

/** 真实部门树的形状（含 children 为空数组的叶子部门，与真实响应一致） */
const TREE = [
  {
    id: 1,
    deptCode: 'HQ',
    name: '演示公司',
    parentId: null,
    managerEmployeeNo: 'E001',
    managerName: '总部负责人',
    children: [
      { id: 2, deptCode: 'TECH', name: '技术部', parentId: 1, managerEmployeeNo: 'E002', managerName: '技术部负责人', children: [] },
      { id: 5, deptCode: 'NEW', name: '筹备部', parentId: 1, managerEmployeeNo: null, managerName: null, children: [] },
    ],
  },
]

function ok(data: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }) }
}
function fail(status: number, code: string, message: string) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data: null }) }
}

const page1 = (records: unknown[], total = records.length) => ({ page: 1, size: 20, total, records })

/** 契约字段：id / employeeNo / name / departmentCode / departmentName / positionName / phone / email */
const fullContact = {
  id: 3,
  employeeNo: 'E003',
  name: '技术部员工',
  departmentCode: 'TECH',
  departmentName: '技术部',
  positionName: '工程师',
  phone: '13800000000',
  email: 'e003@example.com',
}

const emptyContact = {
  id: 4,
  employeeNo: 'E004',
  name: '筹备部员工',
  departmentCode: 'NEW',
  departmentName: '筹备部',
  positionName: null,
  phone: null,
  email: null,
}

/** 登录：认证后端由 `support/auth.ts` 在网络层扮演（前端已无运行时 Mock 模式） */
async function login(page: Page) {
  await loginAs(page, 'E003')
}

async function openContacts(page: Page) {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("组织通讯录")').first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/contacts')
}

/** 右栏某个字段的取值（按 a-descriptions 的标签定位） */
function fieldValue(page: Page, label: string) {
  return page
    .locator('.ant-descriptions-item')
    .filter({ has: page.locator('.ant-descriptions-item-label', { hasText: label }) })
    .locator('.ant-descriptions-item-content')
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await page.route(TREE_URL, (r) => r.fulfill(ok(TREE)))
  await page.route(CONTACT_LIST, (r) => r.fulfill(ok(page1([]))))
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
})

/* ================================ 列表与详情 ================================ */

test('通讯录：列表取真实接口，选中后详情接口返回的电话与邮箱原样展示', async ({ page }) => {
  const hits: string[] = []
  await page.route(CONTACT_LIST, (r) => {
    hits.push(new URL(r.request().url()).pathname)
    return r.fulfill(ok(page1([fullContact])))
  })
  await page.route(CONTACT_DETAIL, (r) => {
    hits.push(new URL(r.request().url()).pathname)
    return r.fulfill(ok(fullContact))
  })

  await login(page)
  await openContacts(page)

  await expect(page.locator('.employee-item')).toHaveCount(1)
  await expect(page.locator('.employee-item__name')).toHaveText('技术部员工')

  // 右栏：真实联系方式
  await expect(fieldValue(page, '电话')).toHaveText('13800000000')
  await expect(fieldValue(page, '邮箱')).toHaveText('e003@example.com')
  await expect(fieldValue(page, '岗位')).toHaveText('工程师')
  // 有值时不出现「未填写」
  await expect(page.getByText('未填写', { exact: true })).toHaveCount(0)

  expect(hits).toContain('/api/v1/contacts')
  expect(hits).toContain('/api/v1/contacts/3')
})

test('通讯录：电话 / 邮箱 / 岗位为 null 时显示「未填写」，不编造也不留空', async ({ page }) => {
  await page.route(CONTACT_LIST, (r) => r.fulfill(ok(page1([emptyContact]))))
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(ok(emptyContact)))

  await login(page)
  await openContacts(page)

  await expect(fieldValue(page, '电话')).toHaveText('未填写')
  await expect(fieldValue(page, '邮箱')).toHaveText('未填写')
  await expect(fieldValue(page, '岗位')).toHaveText('未填写')
  await expect(page.locator('.employee-item__position')).toHaveText('未填写')
})

test('通讯录：详情 404（离职 / 不存在）只给说明，不展示可能过期的资料', async ({ page }) => {
  await page.route(CONTACT_LIST, (r) => r.fulfill(ok(page1([fullContact]))))
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(fail(404, 'NOT_FOUND', '不存在')))

  await login(page)
  await openContacts(page)

  await expect(page.getByText('无法显示该同事的通讯录信息')).toBeVisible()
  await expect(page.getByText('该员工已离职或不存在，无法查看通讯录信息。')).toBeVisible()
  // 列表行仍在（它来自列表接口），但右栏不再展示资料
  await expect(page.locator('.employee-item')).toHaveCount(1)
  await expect(page.locator('.profile__name')).toHaveCount(0)
  await expect(fieldValue(page, '电话')).toHaveCount(0)
})

/* ============================== 搜索与部门过滤 ============================== */

test('通讯录：搜索用 search 参数（匹配姓名或工号），不带员工管理接口的 name', async ({ page }) => {
  const queries: URLSearchParams[] = []
  await page.route(CONTACT_LIST, (r) => {
    queries.push(new URL(r.request().url()).searchParams)
    return r.fulfill(ok(page1([fullContact])))
  })
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(ok(fullContact)))

  await login(page)
  await openContacts(page)
  await expect(page.locator('.employee-item')).toHaveCount(1)

  const search = page.getByPlaceholder('输入姓名或工号搜索')
  await search.fill('E003')
  await search.press('Enter')

  await expect.poll(() => queries.some((q) => q.get('search') === 'E003')).toBe(true)
  const withSearch = queries.find((q) => q.get('search') === 'E003')
  expect(withSearch?.get('name')).toBeNull()
  // 首页加载不带 search
  expect(queries[0].get('search')).toBeNull()
})

test('通讯录：点部门只按该部门编码查询（契约：仅含直属员工）', async ({ page }) => {
  const queries: URLSearchParams[] = []
  await page.route(CONTACT_LIST, (r) => {
    queries.push(new URL(r.request().url()).searchParams)
    return r.fulfill(ok(page1([fullContact])))
  })
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(ok(fullContact)))

  await login(page)
  await openContacts(page)

  // 本文件替身提供的部门树里的「技术部」→ 契约中的 departmentCode=TECH
  await page.locator('.ant-tree').getByText(/技术部/).first().click()

  await expect.poll(() => queries.some((q) => q.get('departmentCode') === 'TECH')).toBe(true)
  await expect(page.getByText(/技术部 · 共 1 人/)).toBeVisible()
})

/* ================================ 四态与边界 ================================ */

test('通讯录：列表为空显示明确空态', async ({ page }) => {
  await page.route(CONTACT_LIST, (r) => r.fulfill(ok(page1([]))))

  await login(page)
  await openContacts(page)

  await expect(page.getByText('没有找到匹配的员工')).toBeVisible()
})

test('通讯录：列表 403 显示无权限，且不渲染员工数据', async ({ page }) => {
  await page.route(CONTACT_LIST, (r) => r.fulfill(fail(403, 'FORBIDDEN', '无权查看')))
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(fail(403, 'FORBIDDEN', '无权查看')))

  await login(page)
  await openContacts(page)

  // 列表 403 属于「列表加载失败」，页面给出可重试的错误态（整页 403 留给部门树 403）
  await expect(page.getByText('员工列表加载失败')).toBeVisible()
  await expect(page.locator('.employee-item')).toHaveCount(0)
})

test('通讯录：列表接口失败给出可读错误与重试入口', async ({ page }) => {
  let calls = 0
  await page.route(CONTACT_LIST, (r) => {
    calls += 1
    return calls === 1 ? r.fulfill(fail(500, 'INTERNAL_ERROR', '服务暂时不可用')) : r.fulfill(ok(page1([fullContact])))
  })
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(ok(fullContact)))

  await login(page)
  await openContacts(page)

  await expect(page.getByText('员工列表加载失败')).toBeVisible()
  await page.getByRole('button', { name: /重\s*试/ }).click()
  await expect(page.locator('.employee-item')).toHaveCount(1)
})

test('通讯录：发消息创建单聊并跳到即时通讯的该会话', async ({ page }) => {
  await page.route(CONTACT_LIST, (r) => r.fulfill(ok(page1([fullContact]))))
  await page.route(CONTACT_DETAIL, (r) => r.fulfill(ok(fullContact)))

  let directPayload: unknown = null
  await page.route(/\/api\/v1\/im\/conversations\/direct$/, async (route) => {
    directPayload = route.request().postDataJSON()
    return route.fulfill(ok('42'))
  })
  // 跳转后的 /im 页面要能打开：未读、会话列表、消息都给出替身
  await page.route(/\/api\/v1\/im\/unread$/, (r) => r.fulfill(ok(0)))
  await page.route(/\/api\/v1\/im\/conversations\?/, (r) => r.fulfill(ok(page1([], 0))))
  await page.route(/\/api\/v1\/im\/conversations\/42\/messages/, (r) => r.fulfill(ok([])))
  await page.routeWebSocket(/\/api\/v1\/im\/ws$/, (ws) => {
    ws.onMessage(() => ws.send(JSON.stringify({ type: 'READY' })))
  })

  await login(page)
  await openContacts(page)

  await page.getByRole('button', { name: '发消息' }).click()

  await expect(page).toHaveURL(/\/im\/42$/)
  // 契约：POST /conversations/direct 的入参是员工 ID
  expect(directPayload).toEqual({ employeeId: fullContact.id })
})
