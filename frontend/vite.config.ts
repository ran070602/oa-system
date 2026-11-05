import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    Components({ resolvers: [ElementPlusResolver({ importStyle: mode === 'test' ? false : 'css' })] }),
  ],
  server: {
    warmup: {
      clientFiles: ['./src/views/**/*.vue'],
    },
    proxy: {
      '/api': 'http://127.0.0.1:8080',
    },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: './tests/setup.ts',
    exclude: ['tests/e2e/**', 'tests/production/**', 'node_modules/**'],
  },
}))
