import { expect, test, type Page } from '@playwright/test'
import { loginAs, stubAuthBackend } from './support/auth'

/**
 * 任务协同（工作日报 / 协作任务 / 我的待办 / 我的日程）浏览器测试。
 *
 * 契约：`docs/api/work-collaboration-v1.md`。接口层没有 mock 分支，替身只存在于本文件。
 *
 * 重点覆盖容易写错的几处契约：
 * - 保存 / 提交日报、修改 / 取消日程都要带最新 `revision`；
 * - 任务状态流转按「负责人推进、发起人取消」，非法流转是 409；
 * - 待办的列表标识是 `source + taskId`，审批的 `taskId` 不是业务 ID；
 * - 日历对同一个窗口**分别**请求日程与任务截止日。
 */

const REPORTS = /\/api\/v1\/daily-reports(\?|$)/
const REPORT_ITEM = /\/api\/v1\/daily-reports\/(\d+)$/
const REPORT_SUBMIT = /\/api\/v1\/daily-reports\/(\d+)\/submit$/
const TASKS = /\/api\/v1\/work-tasks(\?|$)/
const TASK_ITEM = /\/api\/v1\/work-tasks\/(\d+)$/
const TASK_STATUS = /\/api\/v1\/work-tasks\/(\d+)\/status$/
const ASSIGNEES = /\/api\/v1\/work-tasks\/assignees$/
const TODOS = /\/api\/v1\/my-todos(\?|$)/
const SCHEDULES = /\/api\/v1\/schedules(\?|$)/
const DEADLINES = /\/api\/v1\/schedules\/task-deadlines(\?|$)/
const SCHEDULE_ITEM = /\/api\/v1\/schedules\/(\d+)$/
const SCHEDULE_CANCEL = /\/api\/v1\/schedules\/(\d+)\/cancel$/

function ok(data: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'OK', message: '成功', data, traceId: 't' }) }
}
function fail(status: number, code: string, message: string) {
  return { status, contentType: 'application/json', body: JSON.stringify({ code, message, data: null }) }
}
const pageResult = (records: unknown[], total = records.length) => ({ page: 1, size: 20, total, records })

/** 当前登录人 E003（employeeId = 3，技术部员工） */
const ME = '3'
const MANAGER = '9'

const draftReport = {
  id: '21',
  authorId: ME,
  authorName: '技术部员工',
  reportDate: '2026-11-20',
  completed: '完成接口联调',
  nextPlan: '复查测试用例',
  blockers: null,
  submittedAt: null,
  revision: 2,
}
const submittedReport = {
  ...draftReport,
  id: '20',
  reportDate: '2026-11-19',
  submittedAt: '2026-11-19T18:32:00',
  revision: 5,
}

const openTask = {
  id: '12',
  creatorId: MANAGER,
  assigneeId: ME,
  assigneeName: '技术部员工',
  title: '检查测试账号权限',
  description: '复核部门访问范围',
  dueDate: '2026-11-24',
  status: 'OPEN',
  createdAt: '2026-11-20T10:12:00',
}
const createdByMeTask = { ...openTask, id: '13', creatorId: ME, assigneeId: '4', assigneeName: '筹备部员工' }

const workTodo = {
  source: 'WORK_TASK',
  id: '12',
  taskId: '12',
  title: '检查测试账号权限',
  applicantName: null,
  status: 'IN_PROGRESS',
  dueDate: '2026-11-24',
}
const leaveTodo = {
  source: 'LEAVE',
  id: '88',
  taskId: '1001',
  title: '请假审批',
  applicantName: '陈明',
  status: 'PENDING',
  dueDate: null,
}

async function login(page: Page) {
  await stubAuthBackend(page)
  await loginAs(page, 'E003')
  await page.waitForURL((url) => url.pathname === '/dashboard')
}

/** 读取侧栏里「被选中父级子菜单」标题的计算颜色亮度，用来防「深底深字」回归 */
async function selectedSubmenuBrightness(page: Page): Promise<number> {
  return page.evaluate(() => {
    const content = document.querySelector('.oa-sider__menu .ant-menu-submenu-selected > .ant-menu-submenu-title .ant-menu-title-content')
    if (!content) return -1
    const [r, g, b] = getComputedStyle(content)
      .color.replace(/[^\d,]/g, '')
      .split(',')
      .map((part) => Number(part))
    return (r ?? 0) + (g ?? 0) + (b ?? 0)
  })
}

test('任务协同：侧栏子菜单展开，父级「任务协同」字样在深色侧栏上可见', async ({ page }) => {
  await page.route(REPORTS, (r) => r.fulfill(ok(pageResult([draftReport]))))
  await page.route(REPORT_ITEM, (r) => r.fulfill(ok(draftReport)))

  await login(page)
  await page.goto('/collab/reports')

  // 四个子模块都挂在「任务协同」下
  const submenu = page.locator('.oa-sider__menu .ant-menu-submenu:has-text("任务协同")')
  await expect(submenu).toBeVisible()
  for (const label of ['工作日报', '协作任务', '我的待办', '我的日程']) {
    await expect(submenu.getByText(label)).toBeVisible()
  }

  // 回归：antd 给父级加 -selected 后会套用「白底选中条目」的深色文字，
  // 深色侧栏上会变成深底深字。这里要求它保持浅色（亮度足够高）。
  const brightness = await selectedSubmenuBrightness(page)
  expect(brightness).toBeGreaterThan(400)
})

test('工作日报：打开草稿就地编辑，保存与提交都带最新 revision', async ({ page }) => {
  let savedBody: unknown = null
  let submitBody: unknown = null
  await page.route(REPORTS, (r) => r.fulfill(ok(pageResult([draftReport, submittedReport], 2))))
  await page.route(REPORT_ITEM, async (route) => {
    if (route.request().method() === 'PUT') {
      savedBody = route.request().postDataJSON()
      return route.fulfill(ok({ ...draftReport, revision: 3, completed: '完成接口联调，已补入口' }))
    }
    return route.fulfill(ok(draftReport))
  })
  await page.route(REPORT_SUBMIT, (route) => {
    submitBody = route.request().postDataJSON()
    return route.fulfill(ok({ ...draftReport, revision: 4, submittedAt: '2026-11-20T19:00:00' }))
  })

  await login(page)
  await page.goto('/collab/reports')
  await page.waitForTimeout(600)

  // 默认选中第一条（草稿）→ 可编辑
  const completed = page.getByPlaceholder('写今天完成的事')
  await expect(completed).toBeEnabled()
  await completed.fill('完成接口联调，已补入口')
  await page.getByRole('button', { name: '保存草稿' }).click()
  await expect.poll(() => savedBody).not.toBeNull()
  expect(savedBody).toEqual({ revision: 2, completed: '完成接口联调，已补入口', nextPlan: '复查测试用例', blockers: '' })

  await page.getByRole('button', { name: /提\s*交\s*日\s*报/ }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: /提\s*交/ }).click()
  await expect.poll(() => submitBody).not.toBeNull()
  expect(submitBody).toEqual({ revision: 3 })

  // 提交成功后该条变只读
  await expect(completed).toBeDisabled()
})

test('工作日报：保存时版本过期（409）如实回显服务端原因并重新拉列表', async ({ page }) => {
  let reloads = 0
  await page.route(REPORTS, (r) => {
    reloads += 1
    return r.fulfill(ok(pageResult([draftReport])))
  })
  await page.route(REPORT_ITEM, (r) => r.fulfill(fail(409, 'CONFLICT', '日报已被修改，请刷新后重试')))

  await login(page)
  await page.goto('/collab/reports')
  await page.waitForTimeout(600)

  await page.getByPlaceholder('写今天完成的事').fill('内容改一下')
  await page.getByRole('button', { name: '保存草稿' }).click()

  await expect(page.getByText('日报已被修改，请刷新后重试')).toBeVisible()
  await expect.poll(() => reloads).toBeGreaterThan(1)
})

test('协作任务：负责人可以推进状态，请求体是服务端枚举', async ({ page }) => {
  let statusBody: unknown = null
  await page.route(TASKS, (r) => r.fulfill(ok(pageResult([openTask]))))
  await page.route(TASK_STATUS, async (route) => {
    statusBody = route.request().postDataJSON()
    return route.fulfill(ok({ ...openTask, status: 'IN_PROGRESS' }))
  })

  await login(page)
  await page.goto('/collab/tasks')
  await page.waitForTimeout(600)

  await expect(page.getByRole('button', { name: '开始处理' })).toBeVisible()
  await expect(page.getByRole('button', { name: '标记完成' })).toBeVisible()
  // 我是负责人但不是发起人 → 没有取消入口
  await expect(page.getByRole('button', { name: '取消任务' })).toHaveCount(0)

  await page.getByRole('button', { name: '开始处理' }).click()
  await expect.poll(() => statusBody).toEqual({ status: 'IN_PROGRESS' })
  await expect(page.getByText('进行中').first()).toBeVisible()
})

test('协作任务：发起人只能取消；取消要二次确认', async ({ page }) => {
  let statusBody: unknown = null
  await page.route(TASKS, (r) => r.fulfill(ok(pageResult([createdByMeTask]))))
  await page.route(TASK_STATUS, async (route) => {
    statusBody = route.request().postDataJSON()
    return route.fulfill(ok({ ...createdByMeTask, status: 'CANCELLED' }))
  })

  await login(page)
  await page.goto('/collab/tasks')
  await page.waitForTimeout(600)

  await expect(page.getByRole('button', { name: '取消任务' })).toBeVisible()
  await expect(page.getByRole('button', { name: '开始处理' })).toHaveCount(0)

  await page.getByRole('button', { name: '取消任务' }).click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: /取\s*消\s*任\s*务/ }).click()
  await expect.poll(() => statusBody).toEqual({ status: 'CANCELLED' })
})

test('协作任务：新建任务用居中弹窗，提交体里 assigneeId 是数值', async ({ page }) => {
  let createBody: unknown = null
  await page.route(TASKS, async (route) => {
    if (route.request().method() === 'POST') {
      createBody = route.request().postDataJSON()
      return route.fulfill(ok(openTask))
    }
    return route.fulfill(ok(pageResult([openTask])))
  })
  await page.route(ASSIGNEES, (r) =>
    r.fulfill(ok([
      { id: ME, employeeNo: 'E003', name: '技术部员工', departmentName: '技术部' },
      { id: '4', employeeNo: 'E004', name: '筹备部员工', departmentName: '筹备部' },
    ])),
  )

  await login(page)
  await page.goto('/collab/tasks')
  await page.waitForTimeout(600)

  await page.getByRole('button', { name: '新建任务' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()

  // 弹窗必须是居中的 Modal，而不是右侧抽屉
  await expect(dialog).toHaveClass(/ant-modal/)
  const centered = await dialog.evaluate((node) => {
    const box = node.getBoundingClientRect()
    const offsetLeft = box.left
    const offsetRight = window.innerWidth - box.right
    return Math.abs(offsetLeft - offsetRight)
  })
  expect(centered).toBeLessThan(4)

  // 校验失败不关闭弹窗
  await dialog.getByRole('button', { name: /创\s*建\s*任\s*务/ }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('请填写任务标题')).toBeVisible()

  await dialog.getByPlaceholder('一句话说清要做什么').fill('补协作任务的接口用例')
  await dialog.getByRole('button', { name: /创\s*建\s*任\s*务/ }).click()

  await expect.poll(() => createBody).not.toBeNull()
  expect(createBody).toMatchObject({ assigneeId: 3, title: '补协作任务的接口用例' })
  expect(typeof (createBody as { assigneeId: unknown }).assigneeId).toBe('number')
})

test('我的待办：只读聚合表，「去处理」按来源跳转并带上任务预选', async ({ page }) => {
  await page.route(TODOS, (r) => r.fulfill(ok(pageResult([workTodo, leaveTodo], 2))))
  await page.route(TASK_ITEM, (r) => r.fulfill(ok({ ...openTask, id: '12' })))
  await page.route(TASKS, (r) => r.fulfill(ok(pageResult([openTask]))))

  await login(page)
  await page.goto('/collab/todos')
  await page.waitForTimeout(600)

  // 标题：协作任务用任务标题，审批补上申请人
  await expect(page.getByText('检查测试账号权限')).toBeVisible()
  await expect(page.getByText('陈明 · 请假审批')).toBeVisible()
  await expect(page.getByText('待审批')).toBeVisible()

  // 来源决定跳转目标；审批条目的 taskId 是 Flowable 任务 ID
  await page.getByRole('button', { name: '去处理' }).first().click()
  await page.waitForURL((url) => url.pathname === '/collab/tasks' && url.searchParams.get('task') === '12')

  await page.goto('/collab/todos')
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: '去处理' }).nth(1).click()
  await page.waitForURL((url) => url.pathname === '/approvals/todo' && url.searchParams.get('task') === '1001')
})

test('我的日程：月历按窗口分别请求日程与截止日，并区分两类标记', async ({ page }) => {
  const windows: { from: string; to: string }[] = []
  await page.route(SCHEDULES, (r) => {
    const url = new URL(r.request().url())
    windows.push({ from: url.searchParams.get('from') ?? '', to: url.searchParams.get('to') ?? '' })
    return r.fulfill(ok(pageResult([
      { id: '31', title: '写测试报告', description: '补充用例', startAt: '2026-11-20T14:00:00+08:00', endAt: '2026-11-20T15:00:00+08:00', cancelledAt: null, revision: 0 },
    ])))
  })
  await page.route(DEADLINES, (r) => {
    const url = new URL(r.request().url())
    windows.push({ from: url.searchParams.get('from') ?? '', to: url.searchParams.get('to') ?? '' })
    return r.fulfill(ok(pageResult([
      { taskId: '12', title: '检查测试账号权限', dueDate: '2026-11-24', status: 'IN_PROGRESS' },
    ])))
  })

  await login(page)
  await page.goto('/collab/schedules')
  await page.waitForTimeout(800)

  // 两个接口各自用同一个左闭右开窗口请求
  expect(windows.length).toBeGreaterThanOrEqual(2)
  for (const item of windows) {
    expect(item.from).toMatch(/^\d{4}-\d{2}-01$/)
    expect(item.to).toMatch(/^\d{4}-\d{2}-01$/)
  }
  // 截止日是独立标记，不与日程混在一起
  await expect(page.locator('.oa-cal__chip--deadline').first()).toBeVisible()
  const deadlineDate = windows[0]?.from.slice(0, 7)
  expect(deadlineDate).toBeTruthy()
})

test('我的日程：新建日程提交带 +08:00 偏移，编辑与取消都带最新 revision', async ({ page }) => {
  let createBody: unknown = null
  let editBody: unknown = null
  let cancelBody: unknown = null
  // 替身要跟着"后端状态"走：编辑成功后列表里的 revision 必须变成 1，
  // 否则取消带旧版本号这种情况会被测试放过。
  let revision = 0
  let title = '写测试报告'
  const base = {
    id: '41',
    description: '',
    startAt: '2026-11-20T14:00:00+08:00',
    endAt: '2026-11-20T15:00:00+08:00',
    cancelledAt: null as string | null,
  }

  await page.route(SCHEDULES, async (route) => {
    if (route.request().method() === 'POST') {
      createBody = route.request().postDataJSON()
      return route.fulfill(ok({ ...base, title, revision }))
    }
    return route.fulfill(ok(pageResult([{ ...base, title, revision }])))
  })
  await page.route(DEADLINES, (r) => r.fulfill(ok(pageResult([]))))
  await page.route(SCHEDULE_ITEM, async (route) => {
    if (route.request().method() === 'PUT') {
      editBody = route.request().postDataJSON()
      revision += 1
      title = '写测试报告（改）'
      return route.fulfill(ok({ ...base, title, revision }))
    }
    return route.fulfill(ok({ ...base, title, revision }))
  })
  await page.route(SCHEDULE_CANCEL, (route) => {
    cancelBody = route.request().postDataJSON()
    revision += 1
    return route.fulfill(ok({ ...base, title, revision, cancelledAt: '2026-11-20T16:00:00+08:00' }))
  })

  await login(page)
  await page.goto('/collab/schedules')
  await page.waitForTimeout(800)

  // 新建：居中弹窗 + 时间带 +08:00
  await page.getByRole('button', { name: '新建日程' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByPlaceholder('例如：写测试报告').fill('写测试报告')
  await dialog.getByRole('button', { name: /保\s*存/ }).click()
  await expect.poll(() => createBody).not.toBeNull()
  const createdPayload = createBody as { startAt: string; endAt: string }
  expect(createdPayload.startAt).toMatch(/\+08:00$/)
  expect(createdPayload.endAt).toMatch(/\+08:00$/)
  expect(createdPayload.startAt < createdPayload.endAt).toBe(true)

  // 编辑：带上最新 revision（0）
  await page.locator('.oa-schedule-item__actions').getByRole('button', { name: '编辑' }).first().click()
  const editDialog = page.getByRole('dialog')
  await editDialog.getByPlaceholder('例如：写测试报告').fill('写测试报告（改）')
  await editDialog.getByRole('button', { name: /保\s*存/ }).click()
  await expect.poll(() => editBody).not.toBeNull()
  expect(editBody).toMatchObject({ revision: 0, title: '写测试报告（改）' })

  // 取消：用编辑后的最新 revision（1）
  await page.locator('.oa-schedule-item__actions').getByRole('button', { name: '取消' }).first().click()
  await page.locator('.ant-popconfirm').getByRole('button', { name: /取\s*消\s*日\s*程/ }).click()
  await expect.poll(() => cancelBody).toEqual({ revision: 1 })
})