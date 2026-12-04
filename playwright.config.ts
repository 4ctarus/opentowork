import { defineConfig } from '@playwright/test'

// End-to-end tests load the built extension (.output/chrome-mv3) into Chromium; `pnpm e2e` builds it first.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: { trace: 'retain-on-failure' },
})
