import { describe, expect, it } from 'vitest'
import type { ImMessage } from '../src/types/im'
import {
  codePointLength,
  compareSequence,
  conversationPreview,
  formatConversationTime,
  formatDayLabel,
  formatMessageTime,
  isBlankContent,
  isWithinRecallWindow,
  maxSequence,
  mergeMessages,
  newClientMessageId,
  recalledLabel,
} from '../src/utils/im'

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

describe('即时通讯 · 序号处理', () => {
  it('按数值而不是字典序比较十进制字符串', () => {
    // 字典序会认为 '10' < '9'，这里必须按数值判断
    expect(compareSequence('9', '10')).toBeLessThan(0)
    expect(compareSequence('10', '9')).toBeGreaterThan(0)
    expect(compareSequence('007', '7')).toBe(0)
  })

  it('超出安全整数范围也不丢精度（BigInt 比较）', () => {
    expect(compareSequence('9007199254740993', '9007199254740992')).toBeGreaterThan(0)
  })

  it('取最大序号；空数组返回 null', () => {
    expect(maxSequence([])).toBeNull()
    expect(maxSequence([message({ id: '1', sequence: '9' }), message({ id: '2', sequence: '10' })])).toBe('10')
  })
})

describe('即时通讯 · 合并消息', () => {
  it('按 id 去重、后者覆盖前者（撤回与已读状态以最新一次查询为准）', () => {
    const current = [message({ id: '1', sequence: '1', content: '原始' })]
    const incoming = [message({ id: '1', sequence: '1', content: null, recalledAt: '2026-11-20T02:01:00Z' })]
    const merged = mergeMessages(current, incoming)
    expect(merged).toHaveLength(1)
    expect(merged[0]!.content).toBeNull()
    expect(merged[0]!.recalledAt).not.toBeNull()
  })

  it('结果按序号升序，且不改动入参', () => {
    const current = [message({ id: '3', sequence: '30' })]
    const incoming = [message({ id: '1', sequence: '9' }), message({ id: '2', sequence: '10' })]
    expect(mergeMessages(current, incoming).map((item) => item.sequence)).toEqual(['9', '10', '30'])
    expect(current.map((item) => item.sequence)).toEqual(['30'])
  })
})

describe('即时通讯 · 内容校验', () => {
  it('按 Unicode 码点计数（emoji 算 1 个）', () => {
    expect(codePointLength('abc')).toBe(3)
    expect(codePointLength('技术部')).toBe(3)
    expect(codePointLength('👍')).toBe(1)
    expect(codePointLength('a👍b')).toBe(3)
  })

  it('空白内容不算有效消息', () => {
    expect(isBlankContent('   ')).toBe(true)
    expect(isBlankContent('\n\t')).toBe(true)
    expect(isBlankContent(' 有内容 ')).toBe(false)
  })

  it('生成小写 UUID v4', () => {
    const id = newClientMessageId()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(newClientMessageId()).not.toBe(id)
  })
})

describe('即时通讯 · 展示文案', () => {
  it('撤回优先于内容；没有内容时给「暂无消息」', () => {
    expect(conversationPreview('你好', false)).toBe('你好')
    expect(conversationPreview(null, true)).toBe('已撤回一条消息')
    expect(conversationPreview(null, false)).toBe('暂无消息')
    expect(conversationPreview('   ', false)).toBe('暂无消息')
  })

  it('撤回提示区分自己与对方', () => {
    expect(recalledLabel(true)).toBe('你撤回了一条消息')
    expect(recalledLabel(false)).toBe('对方撤回了一条消息')
  })

  it('会话时间：今天 / 昨天 / 更早', () => {
    const now = new Date('2026-11-20T10:00:00+08:00')
    expect(formatConversationTime(new Date('2026-11-20T09:24:00+08:00').toISOString(), now)).toBe('09:24')
    expect(formatConversationTime(new Date('2026-11-19T18:05:00+08:00').toISOString(), now)).toBe('昨天 18:05')
    expect(formatConversationTime(new Date('2026-11-02T18:05:00+08:00').toISOString(), now)).toBe('11-02')
    expect(formatConversationTime(new Date('2025-12-31T18:05:00+08:00').toISOString(), now)).toBe('2025-12-31')
  })

  it('消息时刻与日期分隔标签', () => {
    const now = new Date('2026-11-20T10:00:00+08:00')
    expect(formatMessageTime(new Date('2026-11-20T09:05:00+08:00').toISOString())).toBe('09:05')
    expect(formatDayLabel(new Date('2026-11-20T09:05:00+08:00').toISOString(), now)).toBe('今天')
    expect(formatDayLabel(new Date('2026-11-19T09:05:00+08:00').toISOString(), now)).toBe('昨天')
    expect(formatDayLabel(new Date('2026-11-01T09:05:00+08:00').toISOString(), now)).toBe('2026-11-01')
  })

  it('时间串非法时不抛错，返回空串', () => {
    expect(formatConversationTime('not-a-date')).toBe('')
    expect(formatMessageTime('not-a-date')).toBe('')
    expect(formatDayLabel('not-a-date')).toBe('')
  })
})

describe('即时通讯 · 撤回窗口', () => {
  const now = new Date('2026-11-20T10:00:00+08:00')

  it('2 分钟内可撤回，超过窗口或时间在未来都不显示入口', () => {
    expect(isWithinRecallWindow(new Date('2026-11-20T09:59:00+08:00').toISOString(), now)).toBe(true)
    expect(isWithinRecallWindow(new Date('2026-11-20T09:57:59+08:00').toISOString(), now)).toBe(false)
    expect(isWithinRecallWindow(new Date('2026-11-20T10:05:00+08:00').toISOString(), now)).toBe(false)
    expect(isWithinRecallWindow('not-a-date', now)).toBe(false)
  })
})
