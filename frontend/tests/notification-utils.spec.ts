import { describe, expect, it } from 'vitest'
import { formatNotificationTime } from '../src/utils/notification'

/** 契约：时间是北京时间（+08:00）的偏移时间串，展示用相对时间 */
const NOW = new Date('2026-11-20T18:00:00+08:00')

describe('通知中心 · 相对时间', () => {
  it('一分钟内显示「刚刚」，未来时间不显示负数', () => {
    expect(formatNotificationTime('2026-11-20T17:59:30+08:00', NOW)).toBe('刚刚')
    // 客户端时钟略快导致时间在「未来」，按刚刚处理
    expect(formatNotificationTime('2026-11-20T18:00:30+08:00', NOW)).toBe('刚刚')
  })

  it('一小时内按分钟，当天按小时', () => {
    expect(formatNotificationTime('2026-11-20T17:45:00+08:00', NOW)).toBe('15 分钟前')
    expect(formatNotificationTime('2026-11-20T12:00:00+08:00', NOW)).toBe('6 小时前')
  })

  it('昨天带时刻，更早按日期', () => {
    expect(formatNotificationTime('2026-11-19T09:30:00+08:00', NOW)).toBe('昨天 09:30')
    expect(formatNotificationTime('2026-11-02T09:30:00+08:00', NOW)).toBe('11-02')
    expect(formatNotificationTime('2025-12-31T09:30:00+08:00', NOW)).toBe('2025-12-31')
  })

  it('时间串非法时返回空串，不抛错也不显示 NaN', () => {
    expect(formatNotificationTime('not-a-date', NOW)).toBe('')
    expect(formatNotificationTime('', NOW)).toBe('')
  })
})
