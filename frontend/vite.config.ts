import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { AntDesignVueResolver, ElementPlusResolver } from 'unplugin-vue-components/resolvers'

export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    Components({
      // 按需自动引入组件，保持产物体积可控。
      // 解析顺序：先 Ant Design Vue（新的统一组件库），再 Element Plus（存量页面）。
      // Ant Design Vue 4.x 采用 CSS-in-JS，没有按组件拆分的样式文件，
      // 因此必须使用 importStyle: false，样式由组件自身在运行时注入。
      resolvers: [
        AntDesignVueResolver({ importStyle: false, resolveIcons: true }),
        ElementPlusResolver({ importStyle: mode === 'test' ? false : 'css' }),
      ],
    }),
  ],
  server: {
    warmup: {
      clientFiles: ['./src/views/**/*.vue'],
    },
    proxy: {
      // Local overrides can select the authentication backend without changing its default port.
      // `ws: true` 是即时通讯要求的：浏览器连接同源 /api/v1/im/ws，代理必须转发 WebSocket Upgrade
      // （契约 docs/api/im-v1.md）。生产环境由同源网关承担同样的转发。
      '/api': {
        target: loadEnv(mode, process.cwd(), '').OA_API_PROXY_TARGET || 'http://127.0.0.1:8080',
        ws: true,
      },
    },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: './tests/setup.ts',
    exclude: ['tests/e2e/**', 'tests/production/**', 'tests/real/**', 'node_modules/**'],
  },
}))
