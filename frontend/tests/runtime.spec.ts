import { describe, expect, it } from 'vitest'
import { resolveRuntimeConfig } from '../src/utils/runtime'

describe('runtime config', () => {
  it('开发环境显式开启时允许 Mock 和快捷账号', () => {
    expect(resolveRuntimeConfig({ dev: true, prod: false, apiMode: 'mock', demoAccounts: 'true' }))
      .toMatchObject({ apiMode: 'mock', showDemoAccounts: true })
  })

  it('生产构建强制关闭 Mock 和快捷账号', () => {
    expect(resolveRuntimeConfig({ dev: false, prod: true, apiMode: 'mock', demoAccounts: 'true', demoPassword: 'do-not-keep' }))
      .toMatchObject({ apiMode: 'real', showDemoAccounts: false, demoPassword: '' })
  })
})
