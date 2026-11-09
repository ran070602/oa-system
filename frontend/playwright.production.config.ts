import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/production',
  use: { baseURL: 'http://127.0.0.1:5191', channel: 'msedge', headless: true },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 5191 --strictPort',
    url: 'http://127.0.0.1:5191/login',
    reuseExistingServer: false,
  },
})
