import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('../src/utils/runtime', () => ({ runtime: { apiMode: 'mock', showDemoAccounts: true, demoPassword: 'oa-demo-only' } }))

import LoginView from '../src/views/auth/LoginView.vue'

describe('LoginView', () => {
  it('渲染三个账号并在切换时填入账号密码、聚焦密码框', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/login', component: LoginView }] })
    await router.push('/login')
    await router.isReady()
    const wrapper = mount(LoginView, { attachTo: document.body, global: { plugins: [createPinia(), router] } })
    const password = wrapper.find('input[autocomplete="current-password"]')
    await password.setValue('old-password')
    await wrapper.get('[data-testid="demo-E003"]').trigger('click')
    expect((wrapper.get('input[autocomplete="username"]').element as HTMLInputElement).value).toBe('demo.engineer')
    expect((password.element as HTMLInputElement).value).toBe('oa-demo-only')
    expect(document.activeElement).toBe(password.element)
    expect(wrapper.findAll('.demo-account')).toHaveLength(3)
  })
})
