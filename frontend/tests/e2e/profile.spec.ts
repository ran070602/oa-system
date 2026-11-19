import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 个人中心（`/profile`）浏览器测试。
 *
 * 契约：`docs/api/personal-center-v1.md`。
 * - `GET  /api/v1/auth/profile`  本人资料（联系方式 / 直属负责人 / 入职日期都可为 null）
 * - `POST /api/v1/auth/password` 修改本人密码（三项必填；成功后撤销全部会话）
 *
 * 前端没有运行时 Mock 模式，所以替身只存在于本文件，断言的是页面在真实契约响应下的行为。
 */

const PROFILE_URL = /\/api\/v1\/auth\/profile$/
const PASSWORD_URL = /\/api\/v1\/auth\/password$/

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

/** 形状照抄 `EmployeeDirectory.Profile` */
const FULL_PROFILE = {
  employeeNo: 'E003',
  name: '技术部员工',
  phone: '13800000000',
  email: 'engineer@example.com',
  departmentCode: 'TECH',
  departmentName: '技术部',
  positionName: '工程师',
  directManagerEmployeeNo: 'E001',
  directManagerName: '总部负责人',
  hireDate: '2025-01-02',
}

/** 契约允许的空资料：联系方式、直属负责人、入职日期都未维护 */
const EMPTY_PROFILE = {
  ...FULL_PROFILE,
  phone: null,
  email: null,
  directManagerEmployeeNo: null,
  directManagerName: null,
  hireDate: null,
}

async function login(page: Page) {
  await loginAs(page, 'E003')
}

async function openProfile(page: Page) {
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("个人中心")').first().click()
  await expect(page).toHaveURL((url) => url.pathname === '/profile')
}

/** 按标签取某个字段的取值区（页面用 label/value 两段式布局） */
function field(page: Page, label: string) {
  return page
    .locator('.oa-profile__field')
    .filter({ has: page.locator('.oa-profile__label', { hasText: label }) })
    .locator('.oa-profile__value')
}

/**
 * 弹窗里的第 n 个密码框。
 * antd 的 label `for` 指不到输入框（表单项没设 `name`），所以按模板顺序定位：
 * 0 = 当前密码，1 = 新密码，2 = 确认新密码。
 */
function passwordInput(page: Page, index: number) {
  return page.locator('.ant-modal input[type="password"]').nth(index)
}

async function openPasswordModal(page: Page) {
  await page.getByRole('tab', { name: '账号与安全' }).click()
  await page.getByRole('button', { name: '修改密码' }).click()
  await expect(page.locator('.ant-modal')).toBeVisible()
}

async function submitModal(page: Page) {
  await page.locator('.ant-modal').getByRole('button', { name: '确认修改' }).click()
}

test.beforeEach(async ({ page }) => {
  await stubAuthBackend(page)
  await page.route(PROFILE_URL, (r) => r.fulfill(ok(FULL_PROFILE)))
  await page.route(PASSWORD_URL, (r) => r.fulfill(ok(null)))
})

/* ------------------------------- 资料展示 ------------------------------- */

test('资料按契约渲染：组织信息、直属负责人带工号、入职时间与联系方式', async ({ page }) => {
  await login(page)
  await openProfile(page)

  // 身份卡
  await expect(page.locator('.oa-profile__name')).toHaveText('技术部员工')
  await expect(page.locator('.oa-profile__idno')).toContainText('E003')

  // 组织信息
  await expect(field(page, '部门')).toContainText('技术部')
  await expect(field(page, '部门')).toContainText('TECH')
  await expect(field(page, '岗位')).toHaveText('工程师')
  await expect(field(page, '直属负责人')).toContainText('总部负责人')
  await expect(field(page, '直属负责人')).toContainText('E001')
  await expect(field(page, '入职时间')).toHaveText('2025-01-02')

  // 联系方式
  await expect(field(page, '手机号')).toHaveText('13800000000')
  await expect(field(page, '邮箱')).toHaveText('engineer@example.com')
})

test('契约里为空的字段显示「未维护」，且不拿部门负责人顶替直属负责人', async ({ page }) => {
  await page.route(PROFILE_URL, (r) => r.fulfill(ok(EMPTY_PROFILE)))
  await login(page)
  await openProfile(page)

  await expect(field(page, '直属负责人')).toHaveText('未维护')
  await expect(field(page, '入职时间')).toHaveText('未维护')
  await expect(field(page, '手机号')).toHaveText('未维护')
  await expect(field(page, '邮箱')).toHaveText('未维护')

  // 部门仍然有值 —— 说明是「按字段」如实显示，不是整块降级成空
  await expect(field(page, '部门')).toContainText('技术部')

  // 契约禁止代填：负责人缺失时不得把部门负责人/审批人写上去
  const card = page.locator('.oa-profile__card')
  await expect(card.getByText('总部负责人')).toHaveCount(0)
  await expect(card.getByText('技术部负责人')).toHaveCount(0)
})

test('标签就在内容卡内：默认基本信息，切到账号与安全显示安全项', async ({ page }) => {
  await login(page)
  await openProfile(page)

  const basicTab = page.getByRole('tab', { name: '基本信息' })
  const securityTab = page.getByRole('tab', { name: '账号与安全' })
  await expect(basicTab).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('组织信息')).toBeVisible()

  // 标签与内容在同一张卡里
  await expect(page.locator('.oa-profile__card').getByRole('tab', { name: '账号与安全' })).toBeVisible()

  await securityTab.click()
  await expect(securityTab).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('登录密码')).toBeVisible()
  await expect(page.getByText('绑定手机')).toBeVisible()
  await expect(page.getByText('绑定邮箱')).toBeVisible()
  // 未激活的面板仍留在 DOM 里（对「页内查找」友好），所以断言「不可见」而不是「不存在」
  await expect(page.getByText('组织信息')).toBeHidden()
})

test('联系方式本批只读：安全卡里只有「修改密码」一个操作入口', async ({ page }) => {
  await login(page)
  await openProfile(page)
  await page.getByRole('tab', { name: '账号与安全' }).click()

  await expect(page.getByRole('button', { name: '修改密码' })).toBeVisible()
  // 不提供任何「绑定 / 修改手机 / 修改邮箱」入口 —— 后端本批只提供读取
  await expect(page.locator('.oa-profile__card').getByRole('button')).toHaveCount(1)
  // 值仍然如实展示
  await expect(page.locator('.oa-profile__row-state').first()).toHaveText('13800000000')
})

test('资料接口未接通（404）：如实说明，不显示成一份空资料', async ({ page }) => {
  await page.route(PROFILE_URL, (r) => r.fulfill(fail(404, 'NOT_FOUND', '接口不存在')))
  await login(page)
  await openProfile(page)

  await expect(page.getByText('接口尚未接通')).toBeVisible()
  await expect(page.getByText('组织信息')).toHaveCount(0)
  // 关键：没取到资料 ≠ 员工没维护。绝不能借「未维护」把加载失败说成数据缺失
  await expect(page.getByText('未维护')).toHaveCount(0)
  // 身份卡仍用会话里的真实部门/岗位，不是空白
  await expect(page.locator('.oa-profile__meta')).toHaveText('技术部 · 工程师')

  // 切到账号与安全：联系方式必须说「资料未加载」，仍然不能说「未维护」
  await page.getByRole('tab', { name: '账号与安全' }).click()
  await expect(page.locator('.oa-profile__row-state').first()).toHaveText('资料未加载')
  await expect(page.getByText('未维护')).toHaveCount(0)
})

test('资料接口无权限（403）：显示无权限并附服务端原话', async ({ page }) => {
  await page.route(PROFILE_URL, (r) => r.fulfill(fail(403, 'FORBIDDEN', '无权查看该员工资料')))
  await login(page)
  await openProfile(page)

  await expect(page.getByText('没有权限查看')).toBeVisible()
  await expect(page.getByText('无权查看该员工资料')).toBeVisible()
})

/* ------------------------------- 修改密码 ------------------------------- */

test('改密：空表单提交被本地拦下，逐字段提示且不发请求', async ({ page }) => {
  let calls = 0
  await page.route(PASSWORD_URL, (r) => {
    calls += 1
    return r.fulfill(ok(null))
  })
  await login(page)
  await openProfile(page)
  await openPasswordModal(page)
  await submitModal(page)

  await expect(page.getByText('请输入当前密码')).toBeVisible()
  await expect(page.getByText('请输入新密码')).toBeVisible()
  await expect(page.getByText('请再次输入新密码')).toBeVisible()
  expect(calls).toBe(0)
})

test('改密：新密码不足 15 个字符被拦下，且不发请求', async ({ page }) => {
  let calls = 0
  await page.route(PASSWORD_URL, (r) => {
    calls += 1
    return r.fulfill(ok(null))
  })
  await login(page)
  await openProfile(page)
  await openPasswordModal(page)

  await passwordInput(page, 0).fill('old-password-123456')
  await passwordInput(page, 1).fill('short-password')
  await passwordInput(page, 2).fill('short-password')
  await submitModal(page)

  await expect(page.getByText('新密码至少需要 15 个字符')).toBeVisible()
  expect(calls).toBe(0)
})

test('改密：两次输入不一致被拦下', async ({ page }) => {
  let calls = 0
  await page.route(PASSWORD_URL, (r) => {
    calls += 1
    return r.fulfill(ok(null))
  })
  await login(page)
  await openProfile(page)
  await openPasswordModal(page)

  await passwordInput(page, 0).fill('old-password-123456')
  await passwordInput(page, 1).fill('brand-new-password-1')
  await passwordInput(page, 2).fill('brand-new-password-2')
  await submitModal(page)

  await expect(page.getByText('两次输入的新密码不一致')).toBeVisible()
  expect(calls).toBe(0)
})

test('改密：当前密码错误（403）→ 提示落在「当前密码」字段上，弹窗不关闭', async ({ page }) => {
  await page.route(PASSWORD_URL, (r) => r.fulfill(fail(403, 'FORBIDDEN', '请求失败（403）')))
  await login(page)
  await openProfile(page)
  await openPasswordModal(page)

  await passwordInput(page, 0).fill('wrong-password-123456')
  await passwordInput(page, 1).fill('brand-new-password-1')
  await passwordInput(page, 2).fill('brand-new-password-1')
  await submitModal(page)

  await expect(page.getByText('当前密码不正确')).toBeVisible()
  await expect(page.locator('.ant-modal')).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === '/profile')
})

test('改密：服务端 400 → 表单级提示，并复述契约要求', async ({ page }) => {
  await page.route(PASSWORD_URL, (r) => r.fulfill(fail(400, 'INVALID_ARGUMENT', '请求参数无效')))
  await login(page)
  await openProfile(page)
  await openPasswordModal(page)

  await passwordInput(page, 0).fill('old-password-123456')
  await passwordInput(page, 1).fill('brand-new-password-1')
  await passwordInput(page, 2).fill('brand-new-password-1')
  await submitModal(page)

  // 断言落在弹窗内的**错误**提示条上：弹窗里还有一条「改后需重新登录」的警示条，
  // 规则清单里也写着「15 个字符」，不按类型收窄会撞 strict 模式
  await expect(page.locator('.ant-modal .ant-alert-error')).toContainText('15 个字符')
  await expect(page.locator('.ant-modal')).toBeVisible()
  // 改密的后果必须在弹窗里可见（遮罩挡住了安全卡的行内说明）
  await expect(page.locator('.ant-modal .ant-alert-warning')).toContainText('本机与其他设备的登录状态都会失效')
})

test('改密成功：请求体只有三个字段，随后提示重新登录并回到登录页', async ({ page }) => {
  let body: unknown = null
  let revoked = false
  // 契约：改密成功后服务端撤销该账号的**全部**会话。替身必须照做，
  // 否则「回到登录页后刷新又能进去」——那不是前端没清登录态，而是替身没说真话。
  await page.route('**/api/v1/auth/refresh', (r) =>
    revoked
      ? r.fulfill(fail(401, 'UNAUTHENTICATED', '需要登录'))
      : r.fulfill(ok({ accessToken: 'test-token-E003', tokenType: 'Bearer', expiresIn: 900 })),
  )
  await page.route(PASSWORD_URL, (r) => {
    body = r.request().postDataJSON()
    revoked = true
    return r.fulfill(ok(null))
  })
  await login(page)
  await openProfile(page)
  await openPasswordModal(page)

  await passwordInput(page, 0).fill('old-password-123456')
  await passwordInput(page, 1).fill('brand-new-password-1')
  await passwordInput(page, 2).fill('brand-new-password-1')
  await submitModal(page)

  await expect(page).toHaveURL((url) => url.pathname === '/login')
  expect(body).toEqual({
    currentPassword: 'old-password-123456',
    newPassword: 'brand-new-password-1',
    confirmPassword: 'brand-new-password-1',
  })
  // 登录态已丢弃：重新回到受保护页面会被守卫拦回登录页
  await page.goto('/profile')
  await expect(page).toHaveURL((url) => url.pathname === '/login')
})
