/**
 * 抓取**真实页面**的截图（用于和排版稿对比 + 人工验收观感）。
 *
 * 为什么要单独写：排版稿是独立 HTML，真实页面才是落地结果。本脚本用 Playwright
 * 拦截请假/审批接口（与 e2e 测试同一套替身思路，产品代码里没有任何 mock 分支），
 * 登录后分别打开 /approvals/mine 与 /approvals/done 截图。
 *
 * 用法（需要已有一个 vite dev server，默认 5191 端口）：
 *   $env:NODE_PATH="D:\workspace\oa-system-frontend\frontend\node_modules"
 *   node design-mockups/capture-real-pages.cjs
 */
const path = require('path')
const { chromium } = require('playwright')

const BASE = process.env.CAPTURE_BASE || 'http://127.0.0.1:5191'
const OUT = __dirname
const W = 1600
const H = 1101
const DPR = 1896 / W

const ok = (data) => JSON.stringify({ code: 'OK', message: '成功', data, traceId: 'capture' })
const page1 = (records) => ({ page: 1, size: 10, total: records.length, records })

const mineRows = [
  {
    applicationId: '1024',
    businessType: 'leave',
    leaveType: 'PERSONAL',
    applicantId: '3',
    applicantName: '陈明',
    departmentName: '技术部',
    startTime: '2026-11-10T09:00+08:00',
    endTime: '2026-11-10T18:00+08:00',
    durationHours: 9,
    reason: '项目上线前需处理家庭事务，当天往返；工作已与同组同事交接完成。',
    status: 'PENDING',
    submittedAt: '2026-11-06T16:47:00+08:00',
    currentNode: { nodeKey: 'secondApproval', nodeName: '二级审批', assigneeName: '人力资源部' },
    allowedActions: ['WITHDRAW'],
    taskId: null,
    taskCreatedAt: null,
  },
  {
    applicationId: '1012',
    businessType: 'leave',
    leaveType: 'ANNUAL',
    applicantId: '3',
    applicantName: '陈明',
    departmentName: '技术部',
    startTime: '2026-10-03T09:00+08:00',
    endTime: '2026-10-03T18:00+08:00',
    durationHours: 9,
    reason: '国庆假期返乡探亲',
    status: 'APPROVED',
    submittedAt: '2026-09-28T10:12:00+08:00',
    currentNode: null,
    allowedActions: [],
    taskId: null,
    taskCreatedAt: null,
  },
  {
    applicationId: '0998',
    businessType: 'leave',
    leaveType: 'SICK',
    applicantId: '3',
    applicantName: '陈明',
    departmentName: '技术部',
    startTime: '2026-09-15T09:00+08:00',
    endTime: '2026-09-15T17:00+08:00',
    durationHours: 8,
    reason: '发热就医，需居家休息',
    status: 'REJECTED',
    submittedAt: '2026-09-14T21:05:00+08:00',
    currentNode: null,
    allowedActions: [],
    taskId: null,
    taskCreatedAt: null,
  },
  {
    applicationId: '0971',
    businessType: 'leave',
    leaveType: 'COMPENSATORY',
    applicantId: '3',
    applicantName: '陈明',
    departmentName: '技术部',
    startTime: '2026-09-08T13:00+08:00',
    endTime: '2026-09-08T17:00+08:00',
    durationHours: 4,
    reason: '加班调休半天',
    status: 'WITHDRAWN',
    submittedAt: '2026-09-05T09:40:00+08:00',
    currentNode: null,
    allowedActions: [],
    taskId: null,
    taskCreatedAt: null,
  },
  {
    applicationId: '0955',
    businessType: 'leave',
    leaveType: 'PERSONAL',
    applicantId: '3',
    applicantName: '陈明',
    departmentName: '技术部',
    startTime: '2026-08-27T09:00+08:00',
    endTime: '2026-08-27T18:00+08:00',
    durationHours: 9,
    reason: '陪同家人参加入学面试',
    status: 'PENDING',
    submittedAt: '2026-08-25T14:20:00+08:00',
    currentNode: { nodeKey: 'firstApproval', nodeName: '一级审批', assigneeName: '技术部负责人' },
    allowedActions: [],
    taskId: null,
    taskCreatedAt: null,
  },
]

const doneRows = [
  {
    applicationId: '1031',
    businessType: 'leave',
    leaveType: 'ANNUAL',
    applicantId: '5',
    applicantName: '王磊',
    departmentName: '产品部',
    startTime: '2026-10-12T09:00+08:00',
    endTime: '2026-10-12T18:00+08:00',
    durationHours: 9,
    reason: '回乡办理婚事相关事宜，往返两日；在手需求已同步给同组同事。',
    status: 'APPROVED',
    submittedAt: '2026-10-09T09:35:00+08:00',
    currentNode: null,
    allowedActions: [],
    taskId: 'TASK-OLD-1',
    taskCreatedAt: null,
    action: 'APPROVE',
    handledAt: '2026-10-09T10:12:00+08:00',
    comment: '已核对排班与项目节点，同意。',
  },
  {
    applicationId: '1019',
    businessType: 'leave',
    leaveType: 'SICK',
    applicantId: '6',
    applicantName: '李静',
    departmentName: '市场部',
    startTime: '2026-09-26T09:00+08:00',
    endTime: '2026-09-26T17:00+08:00',
    durationHours: 8,
    reason: '术后复查，需卧床休息',
    status: 'REJECTED',
    submittedAt: '2026-09-25T11:02:00+08:00',
    currentNode: null,
    allowedActions: [],
    taskId: 'TASK-OLD-2',
    taskCreatedAt: null,
    action: 'REJECT',
    handledAt: '2026-09-25T14:20:00+08:00',
    comment: '材料不齐，请补充诊断证明后重新提交。',
  },
  {
    applicationId: '1042',
    businessType: 'leave',
    leaveType: 'PERSONAL',
    applicantId: '7',
    applicantName: '赵婷',
    departmentName: '运营部',
    startTime: '2026-10-20T09:00+08:00',
    endTime: '2026-10-20T18:00+08:00',
    durationHours: 9,
    reason: '家中长辈住院，需要陪护',
    status: 'PENDING',
    submittedAt: '2026-10-16T10:05:00+08:00',
    currentNode: { nodeKey: 'secondApproval', nodeName: '二级审批', assigneeName: '人力资源部' },
    allowedActions: [],
    taskId: 'TASK-OLD-3',
    taskCreatedAt: null,
    action: 'APPROVE',
    handledAt: '2026-10-16T16:40:00+08:00',
    comment: '情况属实，同意。',
  },
  {
    applicationId: '0987',
    businessType: 'leave',
    leaveType: 'COMPENSATORY',
    applicantId: '8',
    applicantName: '陈默',
    departmentName: '技术部',
    startTime: '2026-10-08T13:00+08:00',
    endTime: '2026-10-08T17:00+08:00',
    durationHours: 4,
    reason: '周末值班调休',
    status: 'APPROVED',
    submittedAt: '2026-09-29T18:22:00+08:00',
    currentNode: null,
    allowedActions: [],
    taskId: 'TASK-OLD-4',
    taskCreatedAt: null,
    action: 'APPROVE',
    handledAt: '2026-09-30T09:15:00+08:00',
    comment: '同意。',
  },
  {
    applicationId: '0964',
    businessType: 'leave',
    leaveType: 'ANNUAL',
    applicantId: '9',
    applicantName: '周航',
    departmentName: '财务部',
    startTime: '2026-09-22T09:00+08:00',
    endTime: '2026-09-22T18:00+08:00',
    durationHours: 9,
    reason: '探亲休假',
    status: 'APPROVED',
    submittedAt: '2026-09-18T09:12:00+08:00',
    currentNode: null,
    allowedActions: [],
    taskId: 'TASK-OLD-5',
    taskCreatedAt: null,
    action: 'APPROVE',
    handledAt: '2026-09-18T11:30:00+08:00',
    comment: '同意。',
  },
]

const details = {
  1024: {
    application: mineRows[0],
    currentNode: { nodeKey: 'secondApproval', nodeName: '二级审批', assigneeName: '人力资源部' },
    history: [
      { action: 'SUBMIT', actorName: '陈明', nodeName: null, occurredAt: '2026-11-06T16:47:00+08:00', comment: null },
      {
        action: 'APPROVE',
        actorName: '张伟',
        nodeName: '一级审批',
        occurredAt: '2026-11-07T09:20:00+08:00',
        comment: '已核对排班与项目节点，同意。',
      },
    ],
    currentTask: null,
    allowedActions: ['WITHDRAW'],
  },
  1031: {
    application: doneRows[0],
    currentNode: null,
    history: [
      { action: 'SUBMIT', actorName: '王磊', nodeName: null, occurredAt: '2026-10-09T09:35:00+08:00', comment: null },
      {
        action: 'APPROVE',
        actorName: '陈明',
        nodeName: '一级审批',
        occurredAt: '2026-10-09T10:12:00+08:00',
        comment: '已核对排班与项目节点，同意。',
      },
      {
        action: 'APPROVE',
        actorName: '刘芳',
        nodeName: '二级审批',
        occurredAt: '2026-10-09T15:40:00+08:00',
        comment: '同意，请提前做好节前工作交接。',
      },
    ],
    currentTask: null,
    allowedActions: [],
  },
}

async function main() {
  const browser = await chromium.launch({
    channel: 'msedge',
    args: ['--force-color-profile=srgb', '--hide-scrollbars'],
  })
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: DPR,
    locale: 'zh-CN',
    colorScheme: 'light',
  })
  const page = await context.newPage()
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('[console.error]', msg.text())
  })
  page.on('pageerror', (error) => console.log('[pageerror]', error.message))
  page.on('requestfailed', (request) => console.log('[requestfailed]', request.url(), request.failure()?.errorText))

  // 详情（必须先注册，Playwright 后注册的 route 优先级更高）
  await page.route(/\/api\/v1\/leave-applications\/[^/?]+$/, (route) => {
    const id = route.request().url().split('/').pop().split('?')[0]
    const data = details[id]
    return data
      ? route.fulfill({ status: 200, contentType: 'application/json', body: ok(data) })
      : route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'NOT_FOUND', message: '不存在', data: null }) })
  })
  // 我已审批
  await page.route(/\/api\/v1\/approval-tasks/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: ok(page1(doneRows)) }),
  )
  // 我的申请
  await page.route(/\/api\/v1\/leave-applications\?/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: ok(page1(mineRows)) }),
  )

  await page.goto(`${BASE}/login`)
  await page.getByTestId('demo-E003').click()
  await page.getByRole('button', { name: '登录' }).click()
  await page.waitForURL((url) => url.pathname === '/dashboard')

  // 与 e2e 一样走站内导航：Mock 会话不保证在硬跳转后仍然有效
  await page.locator('.oa-sider__menu li.ant-menu-item:has-text("审批中心")').first().click()
  await page.waitForURL((url) => url.pathname.startsWith('/approvals/'))

  const shots = [
    { tab: '我的申请', file: 'real-approval-mine.png' },
    { tab: '我已审批', file: 'real-approval-done.png' },
  ]
  for (const shot of shots) {
    await page.getByRole('tab', { name: shot.tab }).click()
    await page.waitForSelector('[data-testid="approval-card"]', { timeout: 15000 })
    await page.waitForSelector('[data-testid="approval-detail"]', { timeout: 15000 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: path.join(OUT, shot.file) })
    console.log('[capture]', shot.tab, '->', shot.file)
  }

  await browser.close()
  console.log('[capture] done')
}

main().catch((error) => {
  console.error('[capture] failed:', error.message)
  process.exit(1)
})
