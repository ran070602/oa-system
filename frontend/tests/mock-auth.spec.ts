import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/utils/runtime', () => ({ runtime: { apiMode: 'mock', showDemoAccounts: true, demoPassword: 'test-only-value' } }))

import { mockLogin } from '../src/mocks/auth'

describe('mock auth', () => {
  it('错误密码返回明确错误', async () => {
    await expect(mockLogin({ loginName: 'demo.engineer', password: 'wrong' })).rejects.toThrow('账号或密码错误')
  })
})
