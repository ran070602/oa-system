import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotificationItem } from '../src/types/notification'

/** 只替身接口层：store 的乐观更新、筛选与 404 处理按真实实现跑 */
vi.mock('../src/api/notifications', () => ({
  getNotifications: vi.fn(),
  getNotificationUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}))

import * as notificationApi from '../src/api/notifications'
import { ApiError } from '../src/api/http'
import { NOTIFICATION_PAGE_SIZE, useNotificationsStore } from '../src/stores/notifications'

const mocked = vi.mocked(notificationApi)

function item(id: string, readAt: string | null = null): NotificationItem {
  return {
    id,
    title: `通知 ${id}`,
    body: '内容',
    createdAt: '2026-11-20T17:30:00+08:00',
    readAt,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocked.getNotifications.mockResolvedValue({
    page: 1,
    size: NOTIFICATION_PAGE_SIZE,
    total: 2,
    records: [item('11'), item('10', '2026-11-20T10:00:00+08:00')],
  })
  mocked.getNotificationUnreadCount.mockResolvedValue({ unreadCount: 1 })
  mocked.markNotificationRead.mockResolvedValue(null)
  mocked.markAllNotificationsRead.mockResolvedValue({ updatedCount: 1 })
})

describe('通知中心 store · 列表与筛选', () => {
  it('刷新同时取列表与未读数', async () => {
    const store = useNotificationsStore()
    expect(await store.refresh()).toBe('')

    expect(mocked.getNotifications).toHaveBeenCalledWith({ unreadOnly: false, page: 1, size: NOTIFICATION_PAGE_SIZE })
    expect(store.items.map((row) => row.id)).toEqual(['11', '10'])
    expect(store.unreadCount).toBe(1)
    expect(store.total).toBe(2)
    expect(store.isEmpty).toBe(false)
  })

  it('切到「未读」会带上 unreadOnly 并回到第 1 页', async () => {
    const store = useNotificationsStore()
    // 先让 store 知道自己有两页（每页 20 条、共 40 条），否则 goToPage 会夹紧回第 1 页
    mocked.getNotifications.mockResolvedValue({
      page: 1,
      size: NOTIFICATION_PAGE_SIZE,
      total: 40,
      records: [item('12')],
    })
    await store.refresh()
    mocked.getNotifications.mockResolvedValue({
      page: 2,
      size: NOTIFICATION_PAGE_SIZE,
      total: 40,
      records: [item('1')],
    })
    await store.goToPage(2)
    expect(mocked.getNotifications).toHaveBeenLastCalledWith({ unreadOnly: false, page: 2, size: NOTIFICATION_PAGE_SIZE })

    mocked.getNotifications.mockClear()
    await store.setUnreadOnly(true)

    expect(mocked.getNotifications).toHaveBeenCalledWith({ unreadOnly: true, page: 1, size: NOTIFICATION_PAGE_SIZE })
  })

  it('翻页越界时收敛到最后一页，不会请求不存在的页码', async () => {
    const store = useNotificationsStore()
    await store.refresh()

    // 总 2 条 / 每页 20 → 只有 1 页，请求第 9 页应被收敛回第 1 页且不重复请求
    mocked.getNotifications.mockClear()
    await store.goToPage(9)

    expect(mocked.getNotifications).not.toHaveBeenCalled()
    expect(store.page).toBe(1)
  })

  it('列表失败时给出可读原因，且不把已有数据清空', async () => {
    const store = useNotificationsStore()
    await store.refresh()
    mocked.getNotifications.mockRejectedValueOnce(new ApiError('服务暂时不可用', 500))

    const reason = await store.refresh()

    expect(reason).toBe('服务暂时不可用')
    expect(store.listError).toBe('服务暂时不可用')
    expect(store.items).toHaveLength(2)
  })

  it('未读筛选下把最后一页读空：回退到最后一页，不停在空页', async () => {
    const store = useNotificationsStore()
    // 先造出「未读共 40 条 = 两页」，并停在第 2 页（stub 按请求页码回显，与真实后端一致）
    mocked.getNotifications.mockImplementation(async (query) => ({
      page: query?.page ?? 1,
      size: NOTIFICATION_PAGE_SIZE,
      total: 40,
      records: [item('12')],
    }))
    await store.setUnreadOnly(true)
    await store.goToPage(2)
    expect(store.page).toBe(2)

    // 服务端在第 2 页返回空页、但未读总数仍为 20（契约没写会收敛页码）
    mocked.getNotifications.mockReset()
    mocked.getNotifications
      .mockResolvedValueOnce({ page: 2, size: NOTIFICATION_PAGE_SIZE, total: 20, records: [] })
      .mockResolvedValueOnce({ page: 1, size: NOTIFICATION_PAGE_SIZE, total: 20, records: [item('11')] })
    await store.refresh()

    // 不能出现「共 20 条 · 未读 20 条」+「没有未读通知」这种自相矛盾且无法翻页的状态
    expect(mocked.getNotifications).toHaveBeenCalledTimes(2)
    expect(store.page).toBe(1)
    expect(store.items.map((row) => row.id)).toEqual(['11'])
  })

  it('reset 清空列表与未读数（登出/换账号）', async () => {
    const store = useNotificationsStore()
    await store.refresh()
    store.reset()

    expect(store.items).toEqual([])
    expect(store.total).toBe(0)
    expect(store.unreadCount).toBe(0)
    expect(store.unreadOnly).toBe(false)
  })
})

describe('通知中心 store · 已读', () => {
  it('单条已读：本地立即变已读，并回读未读总数', async () => {
    const store = useNotificationsStore()
    await store.refresh()
    mocked.getNotificationUnreadCount.mockResolvedValue({ unreadCount: 0 })

    const reason = await store.markRead('11')

    expect(reason).toBe('')
    expect(mocked.markNotificationRead).toHaveBeenCalledWith('11')
    expect(store.items.find((row) => row.id === '11')?.readAt).not.toBeNull()
    await vi.waitFor(() => expect(store.unreadCount).toBe(0))
  })

  it('已是已读的行不再发请求（重复已读由服务端保留首次时间）', async () => {
    const store = useNotificationsStore()
    await store.refresh()

    expect(await store.markRead('10')).toBe('')
    expect(mocked.markNotificationRead).not.toHaveBeenCalled()
  })

  it('未读筛选下已读行会消失，所以直接重拉列表', async () => {
    const store = useNotificationsStore()
    await store.setUnreadOnly(true)
    mocked.getNotifications.mockClear()
    mocked.getNotifications.mockResolvedValue({ page: 1, size: NOTIFICATION_PAGE_SIZE, total: 1, records: [item('10', '2026-11-20T10:00:00+08:00')] })

    await store.markRead('11')

    expect(mocked.getNotifications).toHaveBeenCalledWith({ unreadOnly: true, page: 1, size: NOTIFICATION_PAGE_SIZE })
    expect(store.items.map((row) => row.id)).toEqual(['10'])
  })

  it('404（通知不存在或不属于本人）返回明确原因并重拉列表', async () => {
    const store = useNotificationsStore()
    await store.refresh()
    mocked.markNotificationRead.mockRejectedValueOnce(new ApiError('资源不存在', 404))
    mocked.getNotifications.mockClear()

    const reason = await store.markRead('11')

    expect(reason).toBe('该通知不存在或已失效')
    expect(mocked.getNotifications).toHaveBeenCalled()
  })

  it('全部已读返回更新条数；没有未读时不发请求', async () => {
    const store = useNotificationsStore()
    await store.refresh()

    expect(await store.markAllRead()).toEqual({ error: '', updatedCount: 1 })
    expect(mocked.markAllNotificationsRead).toHaveBeenCalledTimes(1)

    // 服务端回读后未读数为 0 → 再点不发请求
    mocked.getNotificationUnreadCount.mockResolvedValue({ unreadCount: 0 })
    await store.refreshUnread()
    expect(await store.markAllRead()).toEqual({ error: '', updatedCount: 0 })
    expect(mocked.markAllNotificationsRead).toHaveBeenCalledTimes(1)
  })

  it('全部已读失败时返回原因，未读数保持不变', async () => {
    const store = useNotificationsStore()
    await store.refresh()
    mocked.markAllNotificationsRead.mockRejectedValueOnce(new ApiError('服务暂时不可用', 500))

    expect(await store.markAllRead()).toEqual({ error: '服务暂时不可用', updatedCount: 0 })
    expect(store.unreadCount).toBe(1)
  })
})
