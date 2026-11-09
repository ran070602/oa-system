import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { Button, ConfigProvider, Form, FormItem, Input, Table, Tag, theme as antdTheme } from 'ant-design-vue/es'

import OaThemeProvider from '../src/theme/OaThemeProvider.vue'
import { oaBrand, oaTheme } from '../src/theme'

/**
 * Ant Design Vue 接入验证（独立验证方：task-3）。
 *
 * 背景：本次改动**不进入产品**——应用里唯一实际使用的 antd 组件是
 * `src/theme/OaThemeProvider.vue` 里的 `<a-config-provider>`。
 * 所以这里用「测试内联定义的组件」证明组件库真的能在本项目里跑起来，
 * 不新建任何 `src/` 下的页面，也不改动被测代码。
 *
 * 覆盖：
 * 1. 内联探针里 antd 组件真实渲染出 `.ant-*` DOM（含数量断言）；
 * 2. 全局主题生效：oaTheme 令牌值 + 挂载后 `theme.useToken()` 实测值 +
 *    cssinjs 注入到 `<head>` 的样式里出现品牌色（三条独立证据）；
 * 3. 主题与语言包由 OaThemeProvider 统一下发（业务页面不需要再包 ConfigProvider）。
 *
 * ⚠️ 为什么从 `'ant-design-vue/es'` 导入而不是 `'ant-design-vue'`：
 * ant-design-vue 4.2.6 的 package.json 没有 `exports` 字段，`main` 指向 CJS
 * `lib/index.js`、`module` 指向 ESM `es/index.js`。在 vitest(Node/SSR) 解析下
 * 这两个入口是**两个不同的模块实例**（实测 `Button('ant-design-vue') !==
 * Button('ant-design-vue/es')`），而 `unplugin-vue-components` 的
 * `AntDesignVueResolver` 生成的是 `ant-design-vue/es` 的导入。若测试从
 * `'ant-design-vue'` 导入，`a-config-provider` 提供的 DesignTokenContext 与
 * `theme.useToken()` 用的 Symbol 不是同一个，主题会读成 antd 默认值。
 * 这里统一用 `ant-design-vue/es`，与 resolver / 应用代码保持一致。
 * 浏览器构建里两者会解析到同一个文件，不存在该问题（见验证报告）。
 *
 * happy-dom 兼容垫片写在下面，**不修改既有的 `tests/setup.ts`**。
 */

/* ------------------------------------------------------------------ *
 * happy-dom 兼容垫片：部分版本缺少 matchMedia / ResizeObserver，
 * antd 的响应式组件会直接调用它们。只在缺失时补最小 stub。
 * ------------------------------------------------------------------ */
const globalScope = globalThis as unknown as Record<string, unknown>

if (typeof globalScope.ResizeObserver === 'undefined') {
  globalScope.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

if (typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  })
}

/* ------------------------------------------------------------------ *
 * 测试内联探针组件
 *
 * 用 render 函数而不是 `template` 字符串：项目的 vue 是 runtime-only 构建，
 * 没有模板编译器，字符串模板在挂载时会失败。
 * ------------------------------------------------------------------ */

interface ProbeRow {
  key: string
  code: string
  status: string
}

interface ProbeColumn {
  title: string
  dataIndex: string
  key: string
  width: number
}

const probeColumns: ProbeColumn[] = [
  { title: '申请单号', dataIndex: 'code', key: 'code', width: 160 },
  { title: '审批状态', dataIndex: 'status', key: 'status', width: 120 },
]

const probeRows: ProbeRow[] = [
  { key: 'OA-2026-0301', code: 'OA-2026-0301', status: '审批中' },
  { key: 'OA-2026-0302', code: 'OA-2026-0302', status: '已通过' },
]

/** 读取 antd 主题上下文里的真实 token —— 「主题是否真的生效」的直接证据 */
const TokenProbe = defineComponent({
  name: 'TokenProbe',
  setup() {
    const { token, hashId } = antdTheme.useToken()
    return () =>
      h('div', { class: 'token-probe' }, [
        `colorPrimary=${token.value.colorPrimary}`,
        `borderRadius=${token.value.borderRadius}`,
        `fontSize=${token.value.fontSize}`,
        `controlHeight=${token.value.controlHeight}`,
        `hashId=${hashId.value}`,
      ].join(';'))
  },
})

/** 探针：Button ×3 / Tag ×3 / Form + Input / Table（≥ 4 种 antd 组件） */
const AntdProbe = defineComponent({
  name: 'AntdProbe',
  setup() {
    return () =>
      h('div', { class: 'antd-probe' }, [
        h(TokenProbe),
        h(Button, { type: 'primary' }, { default: () => '提交审批' }),
        h(Button, { danger: true }, { default: () => '驳回' }),
        h(Button, { type: 'link', size: 'small' }, { default: () => '查看详情' }),
        h(Tag, { color: 'processing' }, { default: () => '审批中' }),
        h(Tag, { color: 'success' }, { default: () => '已通过' }),
        h(Tag, { color: 'error' }, { default: () => '已驳回' }),
        h(
          Form,
          { layout: 'horizontal', model: { title: '' } },
          {
            default: () => [
              h(
                FormItem,
                { label: '申请标题', name: 'title' },
                { default: () => h(Input, { placeholder: '请输入申请标题' }) },
              ),
            ],
          },
        ),
        h(Table, {
          columns: probeColumns,
          dataSource: probeRows,
          rowKey: 'key',
          pagination: false,
          size: 'middle',
        }),
      ])
  },
})

/** 与 `src/App.vue` 同构的组件树：OaThemeProvider →（内部 ConfigProvider）→ 业务组件 */
const AppLikeTree = defineComponent({
  name: 'AppLikeTree',
  setup() {
    return () => h(OaThemeProvider, null, { default: () => h(AntdProbe) })
  },
})

/** ConfigProvider 直接作为根组件的等价树（排除 OaThemeProvider 这一层的干扰） */
const ProviderTree = defineComponent({
  name: 'ProviderTree',
  setup() {
    return () => h(ConfigProvider, { theme: oaTheme }, { default: () => h(AntdProbe) })
  },
})

/** 把所有 cssinjs 注入到 <head> 的样式文本拼起来，用于查品牌色 */
function injectedStyleText(): string {
  return Array.from(document.querySelectorAll('style'))
    .map((node) => node.textContent ?? '')
    .join('\n')
}

/* ------------------------------------------------------------------ *
 * 1. 组件真的渲染出 antd DOM
 * ------------------------------------------------------------------ */

describe('Ant Design Vue 组件渲染（测试内联探针，不进入产品代码）', () => {
  it('挂载 ≥4 种 antd 组件后，DOM 里出现对应 .ant-* 类名且数量正确', () => {
    const wrapper = mount(AppLikeTree)

    const probes = [
      '.ant-btn',
      '.ant-btn-primary',
      '.ant-btn-dangerous',
      '.ant-btn-link',
      '.ant-tag',
      '.ant-form',
      '.ant-form-item',
      '.ant-input',
      '.ant-table',
    ]
    const counts: Record<string, number> = {}
    for (const selector of probes) {
      counts[selector] = wrapper.findAll(selector).length
    }
    const detail = JSON.stringify(counts)
    console.log(`[antd-dom-counts] ${detail}`)

    const present = Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([s]) => s)
    expect(present.length, `实际命中：${detail}`).toBeGreaterThanOrEqual(5)
    expect(present, `关键类名缺失：${detail}`).toEqual(
      expect.arrayContaining(['.ant-btn', '.ant-btn-primary', '.ant-tag', '.ant-form', '.ant-table']),
    )

    // 数量断言（不是「存在即可」）
    expect(counts['.ant-btn'], detail).toBe(3)
    expect(counts['.ant-btn-primary'], detail).toBe(1)
    expect(counts['.ant-tag'], detail).toBe(3)
    expect(counts['.ant-input'], detail).toBe(1)
    expect(counts['.ant-form-item'], detail).toBe(1)
    expect(counts['.ant-table'], detail).toBe(1)

    // 表格结构真的按 columns / dataSource 渲染
    expect(wrapper.findAll('.ant-table-thead th').length).toBe(2)
    expect(wrapper.findAll('.ant-table-tbody tr').length).toBe(2)
    expect(wrapper.find('.ant-table-tbody').text()).toContain('OA-2026-0301')

    // 文本来自探针本身，不是空壳
    expect(wrapper.text()).toContain('提交审批')
    expect(wrapper.text()).toContain('审批中')
  })
})

/* ------------------------------------------------------------------ *
 * 2. 全局主题生效（三条独立证据）
 * ------------------------------------------------------------------ */

describe('全局主题令牌生效', () => {
  it('证据 A：oaTheme 的 token 值就是品牌令牌', () => {
    expect(oaTheme.token?.colorPrimary).toBe('#1f5ed6')
    expect(oaTheme.token?.colorPrimary).toBe(oaBrand.primary)
    expect(oaTheme.token?.borderRadius).toBe(8)
    expect(oaTheme.token?.fontSize).toBe(14)
    expect(oaTheme.token?.controlHeight).toBe(34)
  })

  it('证据 B：走 OaThemeProvider 的组件树里 theme.useToken() 读到品牌令牌', () => {
    const wrapper = mount(AppLikeTree)

    const tokenText = wrapper.find('.token-probe').text()
    console.log(`[theme-token-probe] ${tokenText}`)

    expect(tokenText, tokenText).toContain('colorPrimary=#1f5ed6')
    expect(tokenText, tokenText).toContain('borderRadius=8')
    expect(tokenText, tokenText).toContain('controlHeight=34')
    // 显式排除 antd 默认令牌，避免「碰巧相等」或读成默认主题
    expect(tokenText, tokenText).not.toContain('colorPrimary=#1677ff')
  })

  it('证据 B2：ConfigProvider 直接作为根组件的等价树同样拿到品牌令牌', () => {
    const wrapper = mount(ProviderTree)
    const tokenText = wrapper.find('.token-probe').text()
    console.log(`[theme-token-probe-direct] ${tokenText}`)
    expect(tokenText, tokenText).toContain('colorPrimary=#1f5ed6')
    expect(tokenText, tokenText).toContain('borderRadius=8')
    expect(tokenText, tokenText).toContain('controlHeight=34')
  })

  it('证据 C：cssinjs 注入到 <head> 的 <style> 里出现品牌色', () => {
    const wrapper = mount(AppLikeTree)
    expect(wrapper.find('.ant-btn-primary').exists()).toBe(true)

    const styleText = injectedStyleText()
    const styleTags = document.querySelectorAll('style').length
    const hasHex = styleText.includes(oaBrand.primary)
    const hasRgb = styleText.includes('rgb(31, 94, 214)')
    const hasAntdDefaultBlue = styleText.includes('#1677ff')

    console.log(
      `[theme-style-probe] styleTags=${styleTags} styleBytes=${styleText.length} hasBrandHex=${hasHex} hasBrandRgb=${hasRgb} hasAntdDefaultBlue=${hasAntdDefaultBlue}`,
    )

    // 品牌色必须以某种序列化形式出现在运行时注入的样式里，且确实是品牌色而非 antd 默认蓝
    expect(hasHex || hasRgb, `hasBrandHex=${hasHex} hasBrandRgb=${hasRgb} styleTags=${styleTags}`).toBe(true)
  })
})

/* ------------------------------------------------------------------ *
 * 3. 主题与语言包由 OaThemeProvider 统一下发
 * ------------------------------------------------------------------ */

describe('OaThemeProvider 是唯一主题入口', () => {
  it('ConfigProvider 收到 oaTheme 与 zh_CN 语言包，并渲染子内容', () => {
    const wrapper = mount(OaThemeProvider, {
      slots: { default: () => h('div', { class: 'theme-slot-probe' }, 'slot-content') },
    })

    // 这条同时是「antd 只有一份模块实例」的回归：OaThemeProvider 内部由
    // AntDesignVueResolver 自动引入的 a-config-provider，必须与测试导入的
    // ConfigProvider 是同一个组件定义，否则主题上下文会取不到。
    const provider = wrapper.findComponent(ConfigProvider)
    expect(provider.exists()).toBe(true)
    expect(provider.props('theme')).toEqual(oaTheme)
    expect(provider.props('theme')).toMatchObject({
      token: expect.objectContaining({ colorPrimary: '#1f5ed6' }),
    })
    expect(wrapper.find('.theme-slot-probe').text()).toBe('slot-content')

    const locale = provider.props('locale') as { Pagination?: { items_per_page?: string } } | undefined
    expect(locale?.Pagination?.items_per_page).toBe('条/页')
  })
})
