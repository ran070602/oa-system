import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { CurrentUser } from '../src/types/auth'

const authApi = vi.hoisted(() => ({
  login: vi.fn(), refresh: vi.fn(), getCurrentUser: vi.fn(), logout: vi.fn(),
}))
vi.mock('../src/api/auth', () => authApi)

import LoginView from '../src/views/auth/LoginView.vue'

const employee: CurrentUser = {
  userId: 3, employeeId: 3, employeeNo: 'E003', name: '技术部员工',
  departmentCode: 'TECH', departmentName: '技术部', positionName: '工程师',
  roles: ['EMPLOYEE'], permissions: ['leave:apply'],
}

async function mountLogin() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: LoginView },
      { path: '/dashboard', component: { template: '<div />' } },
    ],
  })
  await router.push('/login')
  await router.isReady()
  const wrapper = mount(LoginView, { attachTo: document.body, global: { plugins: [createPinia(), router] } })
  return { wrapper, router }
}

describe('LoginView', () => {
  // 说明：表单必填校验的拦阻效果在 `tests/e2e/login.spec.ts` 里断言 ——
  // happy-dom 下 Element Plus 的字段注册不生效，单元层测不出「空表单不发请求」。
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.values(authApi).forEach((mock) => mock.mockReset())
  })

  it('渲染账号与密码输入框，且不再有任何快捷账号入口', async () => {
    const { wrapper } = await mountLogin()
    expect(wrapper.find('input[autocomplete="username"]').exists()).toBe(true)
    expect(wrapper.find('input[autocomplete="current-password"]').exists()).toBe(true)
    // 快捷账号是已删除的 Mock 模式入口，这里防止它被重新引入
    expect(wrapper.find('[data-testid="demo-accounts"]').exists()).toBe(false)
    expect(wrapper.findAll('.demo-account')).toHaveLength(0)
  })

  it('填好账号密码提交后走真实接口登录，并跳转工作台', async () => {
    authApi.login.mockResolvedValue({ accessToken: 'test-token', tokenType: 'Bearer', expiresIn: 900 })
    authApi.getCurrentUser.mockResolvedValue(employee)
    const { wrapper, router } = await mountLogin()

    await wrapper.get('input[autocomplete="username"]').setValue('test.engineer')
    await wrapper.get('input[autocomplete="current-password"]').setValue('test-only-password')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(authApi.login).toHaveBeenCalledWith({ loginName: 'test.engineer', password: 'test-only-password' })
    })
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/dashboard')
  })
})
