import type { Page } from '@playwright/test'

/**
 * 普通费用报销（`/expense-applications`）的查询替身。
 *
 * 审批中心现在会**同时**请求七个来源（请假、出差、差旅报销、加班、转正、离职、费用报销）。
 * 没有替身的来源会打到真实后端（未启动时连接失败、启动时 401），页面会出现
 * 「部分业务的内容不可用」，还给整套用例带来额外噪声与耗时 —— 所以统一先兜一层空分页。
 *
 * 注意 Playwright 路由**后注册者优先**：要真数据的用例在本函数**之后**再注册自己的 route 覆盖。
 */

const EMPTY_PAGE = { page: 1, size: 20, total: 0, records: [] }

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

/** 注册费用报销的空替身：列表 / 待办 / 已办返回空分页，详情 404 */
export async function stubExpenseApplicationsEmpty(page: Page): Promise<void> {
  const base = '/api/v1/expense-applications'
  // 顺序有讲究：详情用通配 `/{id}`，必须在 /todo、/done 之前注册（后注册者优先）
  await page.route(new RegExp(`${escapeForRegExp(base)}/[^/]+$`), (r) =>
    r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
  await page.route(new RegExp(`${escapeForRegExp(base)}\\?`), (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(new RegExp(`${escapeForRegExp(base)}/todo`), (r) => r.fulfill(ok(EMPTY_PAGE)))
  await page.route(new RegExp(`${escapeForRegExp(base)}/done`), (r) => r.fulfill(ok(EMPTY_PAGE)))
}

function escapeForRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
