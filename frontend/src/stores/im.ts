import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as imApi from '../api/im'
import { ApiError } from '../api/http'
import { createImSocket, type ImSocket, type ImSocketState } from '../api/imSocket'
import type { ImConversation, ImMessage } from '../types/im'
import {
  IM_CONTENT_MAX_CODE_POINTS,
  codePointLength,
  compareSequence,
  isBlankContent,
  maxSequence,
  mergeMessages,
  newClientMessageId,
} from '../utils/im'

/** 本地乐观消息：服务端还没确认（或已失败）的那条 */
export interface PendingMessage {
  clientMessageId: string
  content: string
  state: 'sending' | 'failed'
  /** 失败原因（服务端原话或网络提示），供点击重试时展示 */
  error: string
}

const LIST_PAGE_SIZE = 30
const MESSAGE_PAGE_SIZE = 50
/** READY / CHANGED 后重查的「当前窗口」大小（服务端上限 100，见契约） */
const TAIL_WINDOW_SIZE = 100
/** `CHANGED` 合并窗口：契约明确「通知可合并」，且数据以 MySQL 为准 */
const CHANGED_THROTTLE_MS = 300

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return fallback
}

/**
 * 即时通讯状态。
 *
 * 设计口径（已与用户确认）：
 * - WebSocket 与未读状态**不挂页面**：由 `AppLayout` 在登录后常驻，`/im` 页只消费本 store；
 * - `CHANGED` 只是提示，收到后回服务端拉数据，并做 300ms 合并；
 * - 同步策略：用 `after` 补新消息，再重查**当前窗口**（最近 100 条）以更新撤回与已读状态，
 *   不做全历史重查；
 * - 已读由页面在消息**实际展示**时上报（`reportRead`），服务端只允许前进；
 * - 发送失败保留内容与原 `clientMessageId`，重试复用同一个 id（契约的幂等键）。
 */
export const useImStore = defineStore('im', () => {
  /* ------------------------------- 会话列表 ------------------------------- */
  const conversations = ref<ImConversation[]>([])
  const conversationTotal = ref(0)
  const listPage = ref(1)
  const listLoading = ref(false)
  const listLoaded = ref(false)
  const listError = ref('')
  const unreadTotal = ref(0)

  /* ------------------------------- 当前会话 ------------------------------- */
  const activeId = ref<string | null>(null)
  const messagesByConversation = ref<Record<string, ImMessage[]>>({})
  /** 每个会话已加载的最老序号；null 表示没有更早的消息 */
  const olderCursor = ref<Record<string, string | null>>({})
  const hasOlder = ref<Record<string, boolean>>({})
  const pendingByConversation = ref<Record<string, PendingMessage[]>>({})
  const chatLoading = ref(false)
  const chatError = ref('')

  /* --------------------------------- 连接 --------------------------------- */
  const wsState = ref<ImSocketState>('idle')
  let socket: ImSocket | null = null
  let changedTimer: ReturnType<typeof setTimeout> | null = null

  const activeConversation = computed(
    () => conversations.value.find((conversation) => conversation.id === activeId.value) ?? null,
  )
  const activeMessages = computed(() =>
    activeId.value ? (messagesByConversation.value[activeId.value] ?? []) : [],
  )
  const activePending = computed(() =>
    activeId.value ? (pendingByConversation.value[activeId.value] ?? []) : [],
  )

  function conversationById(id: string): ImConversation | null {
    return conversations.value.find((conversation) => conversation.id === id) ?? null
  }

  function messagesOf(id: string): ImMessage[] {
    return messagesByConversation.value[id] ?? []
  }

  function setMessages(id: string, merged: ImMessage[]) {
    messagesByConversation.value = { ...messagesByConversation.value, [id]: merged }
    const oldest = merged.length > 0 ? merged[0]!.sequence : null
    olderCursor.value = { ...olderCursor.value, [id]: oldest }
  }

  function setPending(id: string, list: PendingMessage[]) {
    pendingByConversation.value = { ...pendingByConversation.value, [id]: list }
  }

  /* -------------------------------- 会话列表 ------------------------------- */

  /** 拉第一页会话（刷新用；`CHANGED` 与 READY 都走这里） */
  async function refreshConversations(): Promise<void> {
    listLoading.value = true
    try {
      const page = await imApi.getConversations({ page: 1, size: LIST_PAGE_SIZE })
      conversations.value = page.records
      conversationTotal.value = page.total
      listPage.value = 1
      listLoaded.value = true
      listError.value = ''
    } catch (error) {
      listError.value = messageOf(error, '会话列表加载失败')
      throw error
    } finally {
      listLoading.value = false
    }
  }

  /** 滚动到底加载下一页（契约是页码分页，不是游标） */
  async function loadMoreConversations(): Promise<void> {
    if (listLoading.value) return
    if (conversations.value.length >= conversationTotal.value && listLoaded.value) return
    listLoading.value = true
    try {
      const next = listPage.value + 1
      const page = await imApi.getConversations({ page: next, size: LIST_PAGE_SIZE })
      const merged = [...conversations.value]
      for (const conversation of page.records) {
        if (!merged.some((item) => item.id === conversation.id)) merged.push(conversation)
      }
      conversations.value = merged
      conversationTotal.value = page.total
      listPage.value = next
      listError.value = ''
    } catch (error) {
      listError.value = messageOf(error, '会话列表加载失败')
    } finally {
      listLoading.value = false
    }
  }

  async function refreshUnread(): Promise<void> {
    try {
      unreadTotal.value = await imApi.getUnreadTotal()
    } catch {
      // 未读数是角标信息：拉取失败不打断当前操作，下一次 CHANGED / READY 会再同步
    }
  }

  /* -------------------------------- 打开会话 ------------------------------- */

  async function ensureMessages(id: string): Promise<void> {
    if (messagesByConversation.value[id]) return
    chatLoading.value = true
    chatError.value = ''
    try {
      const messages = await imApi.getMessages(id, { size: MESSAGE_PAGE_SIZE })
      setMessages(id, mergeMessages([], messages))
      hasOlder.value = { ...hasOlder.value, [id]: messages.length >= MESSAGE_PAGE_SIZE }
    } catch (error) {
      chatError.value = messageOf(error, '消息加载失败，请重试')
      throw error
    } finally {
      chatLoading.value = false
    }
  }

  async function openConversation(id: string): Promise<void> {
    activeId.value = id
    chatError.value = ''
    if (!listLoaded.value) await refreshConversations().catch(() => undefined)
    await ensureMessages(id)
  }

  function closeConversation(): void {
    activeId.value = null
  }

  /** 向上翻历史：`before` 游标不含边界 */
  async function loadOlder(): Promise<void> {
    const id = activeId.value
    if (!id || chatLoading.value) return
    if (hasOlder.value[id] === false) return
    const oldest = olderCursor.value[id]
    if (!oldest) return
    chatLoading.value = true
    try {
      const older = await imApi.getMessages(id, { before: oldest, size: MESSAGE_PAGE_SIZE })
      setMessages(id, mergeMessages(messagesOf(id), older))
      hasOlder.value = { ...hasOlder.value, [id]: older.length >= MESSAGE_PAGE_SIZE }
      chatError.value = ''
    } catch (error) {
      chatError.value = messageOf(error, '更早的消息加载失败，请重试')
    } finally {
      chatLoading.value = false
    }
  }

  /**
   * 同步当前会话：先补新（`after`），再重查最近 100 条以更新撤回与已读状态。
   * `CHANGED` / READY / 撤回之后都走这里。
   */
  async function syncActive(): Promise<void> {
    const id = activeId.value
    if (!id) return
    const loaded = messagesOf(id)
    const newest = maxSequence(loaded)
    try {
      const tasks: Array<Promise<ImMessage[]>> = [imApi.getMessages(id, { size: TAIL_WINDOW_SIZE })]
      if (newest) tasks.push(imApi.getMessages(id, { after: newest, size: TAIL_WINDOW_SIZE }))
      const results = await Promise.all(tasks)
      let merged = loaded
      for (const batch of results) merged = mergeMessages(merged, batch)
      setMessages(id, merged)
      if (hasOlder.value[id] === undefined) {
        hasOlder.value = { ...hasOlder.value, [id]: (results[0]?.length ?? 0) >= TAIL_WINDOW_SIZE }
      }
      chatError.value = ''
    } catch (error) {
      chatError.value = messageOf(error, '消息同步失败，请重试')
    }
  }

  /* --------------------------------- 发送 --------------------------------- */

  function validateContent(content: string): string {
    if (isBlankContent(content)) return '请输入消息内容'
    if (codePointLength(content) > IM_CONTENT_MAX_CODE_POINTS) {
      return `消息最多 ${IM_CONTENT_MAX_CODE_POINTS} 个字符（当前 ${codePointLength(content)}）`
    }
    return ''
  }

  /**
   * 发送一条文字消息。
   * 失败时**保留内容与原 clientMessageId**（返回失败原因，由页面提示并提供点击重试）。
   */
  async function sendMessage(content: string): Promise<string> {
    const id = activeId.value
    if (!id) return '当前没有选中的会话'
    const invalid = validateContent(content)
    if (invalid) return invalid

    const clientMessageId = newClientMessageId()
    const entry: PendingMessage = { clientMessageId, content, state: 'sending', error: '' }
    setPending(id, [...(pendingByConversation.value[id] ?? []), entry])

    try {
      const saved = await imApi.sendMessage(id, clientMessageId, content)
      setPending(id, (pendingByConversation.value[id] ?? []).filter((item) => item.clientMessageId !== clientMessageId))
      setMessages(id, mergeMessages(messagesOf(id), [saved]))
      void refreshConversations().catch(() => undefined)
      void refreshUnread()
      return ''
    } catch (error) {
      const reason = messageOf(error, '发送失败')
      setPending(
        id,
        (pendingByConversation.value[id] ?? []).map((item) =>
          item.clientMessageId === clientMessageId ? { ...item, state: 'failed', error: reason } : item,
        ),
      )
      return reason
    }
  }

  /** 重试失败的消息：复用原 clientMessageId 与内容（契约的幂等键） */
  async function retryPending(clientMessageId: string): Promise<string> {
    const id = activeId.value
    if (!id) return '当前没有选中的会话'
    const entry = (pendingByConversation.value[id] ?? []).find((item) => item.clientMessageId === clientMessageId)
    if (!entry) return '这条消息已不在待发列表里'
    setPending(
      id,
      (pendingByConversation.value[id] ?? []).map((item) =>
        item.clientMessageId === clientMessageId ? { ...item, state: 'sending', error: '' } : item,
      ),
    )
    try {
      const saved = await imApi.sendMessage(id, clientMessageId, entry.content)
      setPending(id, (pendingByConversation.value[id] ?? []).filter((item) => item.clientMessageId !== clientMessageId))
      setMessages(id, mergeMessages(messagesOf(id), [saved]))
      void refreshConversations().catch(() => undefined)
      return ''
    } catch (error) {
      const reason = messageOf(error, '发送失败')
      setPending(
        id,
        (pendingByConversation.value[id] ?? []).map((item) =>
          item.clientMessageId === clientMessageId ? { ...item, state: 'failed', error: reason } : item,
        ),
      )
      return reason
    }
  }

  /* --------------------------------- 已读 --------------------------------- */

  /**
   * 上报「已实际展示给用户的最大序号」。
   * 只前进：沿用本地 `readSequence` 先做一次判断，避免无意义请求。
   * 失败不打断阅读（下一次展示/滚动/收到消息会再试），但会重拉未读数以免本地与服务端不一致。
   */
  async function reportRead(sequence: string): Promise<void> {
    const id = activeId.value
    if (!id) return
    const conversation = conversationById(id)
    if (conversation && compareSequence(sequence, conversation.readSequence) <= 0) return

    if (conversation) {
      conversations.value = conversations.value.map((item) =>
        item.id === id ? { ...item, readSequence: sequence, unread: 0 } : item,
      )
    }
    try {
      await imApi.markConversationRead(id, sequence)
      void refreshUnread()
    } catch {
      void refreshUnread()
      void refreshConversations().catch(() => undefined)
    }
  }

  /* --------------------------------- 撤回 --------------------------------- */

  /** 撤回本人消息：成功后重查当前窗口，让双方都按服务端记录显示撤回 */
  async function recallMessage(messageId: string): Promise<void> {
    await imApi.recallMessage(messageId)
    await syncActive()
    void refreshConversations().catch(() => undefined)
  }

  /* ------------------------------ 连接与同步 ------------------------------ */

  /** READY / CHANGED 后的统一同步：列表 + 未读 + 当前会话 */
  async function syncAll(): Promise<void> {
    await Promise.all([
      refreshConversations().catch(() => undefined),
      refreshUnread(),
    ])
    await syncActive()
  }

  function scheduleChanged(): void {
    if (changedTimer !== null) return
    changedTimer = setTimeout(() => {
      changedTimer = null
      void syncAll()
    }, CHANGED_THROTTLE_MS)
  }

  /** 登录后由 `AppLayout` 调用：常驻连接，离开布局（登出/切到登录页）时停止 */
  function startSocket(): void {
    if (socket) return
    socket = createImSocket({
      onReady: () => {
        void syncAll()
      },
      onChanged: () => {
        scheduleChanged()
      },
      onStateChange: (state) => {
        wsState.value = state
      },
    })
    socket.start()
  }

  function stopSocket(): void {
    if (changedTimer !== null) {
      clearTimeout(changedTimer)
      changedTimer = null
    }
    socket?.stop()
    socket = null
    wsState.value = 'idle'
  }

  /** 登出/会话失效时清空，避免下一个账号看到上一个账号的数据 */
  function reset(): void {
    stopSocket()
    conversations.value = []
    conversationTotal.value = 0
    listPage.value = 1
    listLoaded.value = false
    listError.value = ''
    unreadTotal.value = 0
    activeId.value = null
    messagesByConversation.value = {}
    olderCursor.value = {}
    hasOlder.value = {}
    pendingByConversation.value = {}
    chatLoading.value = false
    chatError.value = ''
  }

  return {
    // 会话列表
    conversations,
    conversationTotal,
    listLoading,
    listLoaded,
    listError,
    unreadTotal,
    refreshConversations,
    loadMoreConversations,
    refreshUnread,
    // 当前会话
    activeId,
    activeConversation,
    activeMessages,
    activePending,
    chatLoading,
    chatError,
    openConversation,
    closeConversation,
    loadOlder,
    syncActive,
    hasOlder,
    // 发送与已读
    sendMessage,
    retryPending,
    reportRead,
    recallMessage,
    // 连接
    wsState,
    startSocket,
    stopSocket,
    reset,
  }
})
