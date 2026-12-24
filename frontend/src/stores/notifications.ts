/**
 * 通知中心状态（Pinia）。
 *
 * 与 IM store 的差别（契约决定）：**本批没有实时推送**，所以不订阅 WebSocket，
 * 而是由调用方在「进入页面 / 已读操作后 / 切页或回到标签页」重新请求：
 * - 页面用 `refresh()` 拉列表 + 未读数；
 * - 布局层（顶栏铃铛 + 侧栏角标）只用 `refreshUnread()`，代价最小。
 *
 * 已读采用「乐观更新 + 回读未读数」：点击后立即变已读，再向服务端确认未读总数，
 * 避免为了一个数字把整页列表重新拉一遍。未读筛选下已读行会消失，所以那种情况直接重拉列表。
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { ApiError } from '../api/http'
import {
  getNotificationUnreadCount,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notifications'
import type { NotificationItem } from '../types/notification'

/** 契约默认值：每页 20 条，后端上限 100（这里不做「加载更多」，用分页器） */
export const NOTIFICATION_PAGE_SIZE = 20

const FALLBACK_ERROR = '请求失败，请稍后重试'

function messageOf(error: unknown): string {
  if (error instanceof ApiError) return error.message || FALLBACK_ERROR
  if (error instanceof Error) return error.message || FALLBACK_ERROR
  return FALLBACK_ERROR
}

export const useNotificationsStore = defineStore('notifications', () => {
  const items = ref<NotificationItem[]>([])
  const total = ref(0)
  const page = ref(1)
  const size = ref(NOTIFICATION_PAGE_SIZE)
  /** false = 全部通知，true = 只看未读 */
  const unreadOnly = ref(false)

  const listLoading = ref(false)
  const listError = ref('')
  const unreadCount = ref(0)
  /** 未读数请求序号：只接受最新一次响应，避免慢响应把已更新的权威值盖回去 */
  let unreadSeq = 0
  const markingId = ref<string | null>(null)
  const readAllLoading = ref(false)

  const hasItems = computed(() => items.value.length > 0)
  const isEmpty = computed(() => !listLoading.value && !listError.value && items.value.length === 0)
  const totalPages = computed(() => (size.value > 0 ? Math.max(1, Math.ceil(total.value / size.value)) : 1))

  /** 列表（当前页 + 当前筛选）+ 未读数；进页面与切筛选/翻页都走它 */
  async function refresh(): Promise<string> {
    listLoading.value = true
    listError.value = ''
    try {
      const [list, count] = await Promise.all([
        getNotifications({ unreadOnly: unreadOnly.value, page: page.value, size: size.value }),
        getNotificationUnreadCount(),
      ])
      items.value = list.records
      total.value = list.total
      unreadCount.value = count.unreadCount
      // 服务端可能把页码收敛（例如刚删到最后页的边界），以它返回的为准
      page.value = list.page
      size.value = list.size
      // 「只看未读」把最后一页读空时，服务端可能仍返回这一页（契约没写它会收敛页码）。
      // 那种状态下列表为空但未读总数 > 0，界面会同时显示「共 N 条 · 未读 N 条」与
      // 「没有未读通知」，而且分页器因 total <= size 被隐藏、用户无法翻回上一页。
      // 这里主动回退到最后一页再拉一次（page 一旦等于 totalPages 就不会再递归）。
      if (items.value.length === 0 && total.value > 0 && page.value > totalPages.value) {
        page.value = totalPages.value
        return refresh()
      }
      return ''
    } catch (error) {
      const message = messageOf(error)
      listError.value = message
      return message
    } finally {
      listLoading.value = false
    }
  }

  /** 只刷新未读总数：布局层角标用，不碰列表 */
  async function refreshUnread(): Promise<void> {
    const seq = ++unreadSeq
    try {
      const result = await getNotificationUnreadCount()
      if (seq === unreadSeq) unreadCount.value = result.unreadCount
    } catch {
      // 角标刷不出来不打扰用户：保留上一次的数字，等下一次切页再试
    }
  }

  async function setUnreadOnly(value: boolean): Promise<void> {
    if (unreadOnly.value === value) return
    unreadOnly.value = value
    page.value = 1
    await refresh()
  }

  async function goToPage(next: number): Promise<void> {
    const target = Math.min(Math.max(1, next), totalPages.value)
    if (target === page.value) return
    page.value = target
    await refresh()
  }

  /**
   * 单条已读。返回空串表示成功；否则返回给用户看的原因。
   * - 已经是已读：直接成功，不发请求（列表里点已读行不会有副作用）；
   * - 404：通知不存在或不属于本人，按契约不区分，提示后重拉列表把它清掉。
   */
  async function markRead(id: string): Promise<string> {
    const item = items.value.find((row) => row.id === id)
    if (item?.readAt) return ''
    markingId.value = id
    try {
      await markNotificationRead(id)
      if (unreadOnly.value) {
        await refresh()
      } else {
        const now = new Date().toISOString()
        items.value = items.value.map((row) => (row.id === id ? { ...row, readAt: now } : row))
        // 只有确认这条原本未读、且确实在列表里，才本地减 1；否则以服务端回读值为准
        if (item) unreadCount.value = Math.max(0, unreadCount.value - 1)
      }
      void refreshUnread()
      return ''
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        void refresh()
        return '该通知不存在或已失效'
      }
      return messageOf(error)
    } finally {
      markingId.value = null
    }
  }

  /** 全部已读。返回 updatedCount 供页面给出「已标记 N 条」的反馈 */
  async function markAllRead(): Promise<{ error: string; updatedCount: number }> {
    if (unreadCount.value === 0) return { error: '', updatedCount: 0 }
    readAllLoading.value = true
    try {
      const result = await markAllNotificationsRead()
      await refresh()
      return { error: '', updatedCount: result.updatedCount }
    } catch (error) {
      return { error: messageOf(error), updatedCount: 0 }
    } finally {
      readAllLoading.value = false
    }
  }

  /** 登出/切换账号时清空，避免下一个账号看到上一个账号的通知 */
  function reset() {
    items.value = []
    total.value = 0
    page.value = 1
    size.value = NOTIFICATION_PAGE_SIZE
    unreadOnly.value = false
    listLoading.value = false
    listError.value = ''
    unreadCount.value = 0
    markingId.value = null
    readAllLoading.value = false
  }

  return {
    items,
    total,
    page,
    size,
    unreadOnly,
    listLoading,
    listError,
    unreadCount,
    markingId,
    readAllLoading,
    hasItems,
    isEmpty,
    totalPages,
    refresh,
    refreshUnread,
    setUnreadOnly,
    goToPage,
    markRead,
    markAllRead,
    reset,
  }
})
