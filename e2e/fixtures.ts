import path from 'node:path'

import { type BrowserContext, chromium, test as base } from '@playwright/test'

const extensionPath = path.resolve(import.meta.dirname, '../.output/chrome-mv3')

/**
 * Chromium with the built extension loaded. The side panel itself cannot be opened by Playwright, so tests open its
 * page in a tab: same page, same extension origin and permissions.
 */
export const test = base.extend<{ context: BrowserContext; extensionId: string; panelUrl: string }>(
  {
    // oxlint-disable-next-line no-empty-pattern -- Playwright fixtures take their dependencies as a destructured object.
    context: async ({}, use) => {
      const context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        locale: 'en-US',
        // The width of a side panel.
        viewport: { width: 400, height: 800 },
        args: [
          `--disable-extensions-except=${extensionPath}`,
          `--load-extension=${extensionPath}`,
          // Chromium's interface, and so the panel's strings, follow the system's language whatever the locale.
          '--lang=en-US',
        ],
      })
      await use(context)
      await context.close()
    },
    extensionId: async ({ context }, use) => {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
      await use(new URL(worker.url()).host)
    },
    panelUrl: async ({ extensionId }, use) => {
      await use(`chrome-extension://${extensionId}/sidepanel.html`)
    },
  },
)

export const expect = test.expect
