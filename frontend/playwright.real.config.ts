import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/real',
  timeout: 60_000,
  use: { channel: 'msedge', headless: true, trace: 'off', screenshot: 'off', video: 'off' },
})
