import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImConversation, ImMessage } from '../src/types/im'

/** 只替身接口层：store 的合并、幂等重试、已读只前进这些逻辑按真实实现跑 */
vi.mock('../src/api/im', () => ({
  getConversations: vi.fn(),
  getUnreadTotal: vi.fn(),
  getMessages: vi.fn(),
  sendMessage: vi.fn(),
  markConversationRead: vi.fn(),
  recallMessage: vi.fn(),
  openDirectConversation: vi.fn(),
}))

import * as imApi from '../src/api/im'
import { useImStore } from '../src/stores/im'

const mocked = vi.mocked(imApi)

const conversation: ImConversation = {
  id: '7',
  peerId: '2',
  peerName: '技术部负责人',
  lastSequence: '3',
  readSequence: '1',
  unread: 2,
  lastContent: '出差申请已经批了',
  lastRecalled: false,
  updatedAt: '2026-11-20T02:00:00Z',
}

function message(overrides: Partial<ImMessage> & { id: string; sequence: string }): ImMessage {
  return {
    senderId: '2',
    clientMessageId: `c-${overrides.id}`,
    content: '内容',
    sentAt: '2026-11-20T02:00:00Z',
    recalledAt: null,
    readByPeer: false,
    ...overrides,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocked.getConversations.mockResolvedValue({ page: 1, size: 30, total: 1, records: [conversation] })
  mocked.getUnreadTotal.mockResolvedValue(2)
  mocked.getMessages.mockResolvedValue([
    message({ id: '11', sequence: '1' }),
    message({ id: '12', sequence: '2', senderId: '3', readByPeer: true }),
  ])
  mocked.markConversationRead.mockResolvedValue(null)
  mocked.recallMessage.mockResolvedValue(null)
})

describe('即时通讯 store · 会话与消息', () => {
  it('打开会话加载消息，并记录是否还有更早的消息', async () => {
    const store = useImStore()
    await store.openConversation('7')

    expect(mocked.getMessages).toHaveBeenCalledWith('7', { size: 50 })
    expect(store.activeMessages.map((item) => item.sequence)).toEqual(['1', '2'])
    // 只取到 2 条（少于页大小）→ 不再显示「加载更早」
    expect(store.hasOlder['7']).toBe(false)
  })

  it('`CHANGED` 后的同步用 after 补新，并重查当前窗口（不做全历史重查）', async () => {
    const store = useImStore()
    await store.openConversation('7')
    mocked.getMessages.mockClear()

    mocked.getMessages.mockImplementation(async (_id, query) => {
      if (query?.after) return [message({ id: '13', sequence: '3' })]
      return [message({ id: '12', sequence: '2', senderId: '3', content: null, recalledAt: '2026-11-20T02:05:00Z' })]
    })
    await store.syncActive()

    expect(mocked.getMessages).toHaveBeenCalledWith('7', { size: 100 })
    expect(mocked.getMessages).toHaveBeenCalledWith('7', { after: '2', size: 100 })
    // 窗口重查的结果覆盖了同 id 的旧记录（撤回），新消息补齐
    const merged = store.activeMessages
    expect(merged.map((item) => item.sequence)).toEqual(['1', '2', '3'])
    expect(merged.find((item) => item.id === '12')?.content).toBeNull()
  })

  it('reset 清空会话、消息与待发队列', async () => {
    const store = useImStore()
    await store.openConversation('7')
    store.reset()

    expect(store.activeId).toBeNull()
    expect(store.conversations).toEqual([])
    expect(store.activeMessages).toEqual([])
    expect(store.unreadTotal).toBe(0)
  })
})

describe('即时通讯 store · 发送与幂等重试', () => {
  it('发送成功：服务端消息进入流，待发项清空', async () => {
    const store = useImStore()
    await store.openConversation('7')
    mocked.sendMessage.mockResolvedValue(message({ id: '14', sequence: '3', senderId: '3' }))

    const reason = await store.sendMessage('明天提报销单')

    expect(reason).toBe('')
    expect(store.activePending).toHaveLength(0)
    expect(store.activeMessages.map((item) => item.sequence)).toEqual(['1', '2', '3'])
  })

  it('发送失败：保留内容与原 clientMessageId，重试复用同一个 id', async () => {
    const store = useImStore()
    await store.openConversation('7')
    mocked.sendMessage.mockRejectedValueOnce(new Error('服务暂时不可用'))

    const reason = await store.sendMessage('行程单我放共享盘了')
    expect(reason).toBe('服务暂时不可用')

    const failed = store.activePending[0]
    expect(failed?.state).toBe('failed')
    expect(failed?.content).toBe('行程单我放共享盘了')

    mocked.sendMessage.mockResolvedValueOnce(message({ id: '14', sequence: '3', senderId: '3' }))
    await store.retryPending(failed!.clientMessageId)

    const [firstId, secondId] = mocked.sendMessage.mock.calls.map((call) => call[1])
    expect(secondId).toBe(firstId)
    expect(store.activePending).toHaveLength(0)
  })

  it('拒绝空白内容与超过 2000 码点的内容，不发请求', async () => {
    const store = useImStore()
    await store.openConversation('7')

    expect(await store.sendMessage('   ')).toBe('请输入消息内容')
    expect(await store.sendMessage('👍'.repeat(2001))).toContain('最多')
    expect(mocked.sendMessage).not.toHaveBeenCalled()
  })
})

describe('即时通讯 store · 已读只前进', () => {
  it('上报比本地更新的序号，并同步本地未读', async () => {
    const store = useImStore()
    await store.refreshConversations()
    await store.openConversation('7')

    await store.reportRead('3')

    expect(mocked.markConversationRead).toHaveBeenCalledWith('7', '3')
    expect(store.conversations[0]?.readSequence).toBe('3')
    expect(store.conversations[0]?.unread).toBe(0)
  })

  it('序号没有前进时不发请求', async () => {
    const store = useImStore()
    await store.refreshConversations()
    await store.openConversation('7')

    await store.reportRead('1')

    expect(mocked.markConversationRead).not.toHaveBeenCalled()
  })
})
