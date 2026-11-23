import type { Page } from '@playwright/test'

/**
 * 人事三类（加班 / 转正 / 离职）的查询替身。
 *
 * 审批中心现在会**同时**请求六个来源（请假、出差、差旅报销 + 人事三类）。
 * 没有替身的来源会打到真实后端（未启动时是连接失败、启动时是 401），
 * 于是页面出现「部分业务的内容不可用」的提示，还给整套用例带来额外噪声与耗时。
 * 所以需要人事数据的用例统一先调用本函数兜一层空分页。
 *
 * 注意 Playwright 的路由**后注册者优先**：要真数据的用例在本函数**之后**再注册自己的
 * route 即可覆盖这里（`tests/e2e/travel.spec.ts` 里也是同一套约定）。
 */

export const STAFF_APPLICATION_TYPES = ['overtime', 'regularization', 'resignation'] as const

export type StaffApplicationType = (typeof STAFF_APPLICATION_TYPES)[number]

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

/** 注册三类人事申请的空替身：列表 / 待办 / 已办返回空分页，详情返回 404 */
export async function stubStaffApplicationsEmpty(page: Page): Promise<void> {
  for (const type of STAFF_APPLICATION_TYPES) {
    const base = `/api/v1/staff-applications/${type}`
    // 顺序有讲究：详情用通配 `/{id}`，必须在 /todo、/done 之前注册（后注册者优先）
    await page.route(new RegExp(`${escapeForRegExp(base)}/[^/]+$`), (r) =>
      r.fulfill(fail(404, 'NOT_FOUND', '不存在')))
    await page.route(new RegExp(`${escapeForRegExp(base)}\\?`), (r) => r.fulfill(ok(EMPTY_PAGE)))
    await page.route(new RegExp(`${escapeForRegExp(base)}/todo`), (r) => r.fulfill(ok(EMPTY_PAGE)))
    await page.route(new RegExp(`${escapeForRegExp(base)}/done`), (r) => r.fulfill(ok(EMPTY_PAGE)))
  }
}

function escapeForRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
