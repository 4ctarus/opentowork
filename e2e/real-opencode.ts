import { execFileSync } from 'node:child_process'

import type { Page } from '@playwright/test'

import { expect } from './fixtures'

/** Whether to run the tests against the opencode installed on this computer: OPENTOWORK_E2E_REAL_OPENCODE=1 pnpm e2e */
export const realOpencode = Boolean(process.env.OPENTOWORK_E2E_REAL_OPENCODE)

/** Pairs the panel open in `page` with a link from `opencode pair`. */
export async function pairWithRealOpencode(page: Page, panelUrl: string) {
  const printed = execFileSync('opencode', ['pair'], {
    encoding: 'utf8',
    timeout: 30_000,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const link = /http:\/\/(?:127\.0\.0\.1|localhost):\d+\/auth\/connect\/\S+/.exec(printed)?.[0]
  expect(link, 'opencode pair printed no local link').toBeTruthy()

  await page.goto(panelUrl)
  await page.getByLabel('Pairing link').fill(link!)
  await page.getByRole('button', { name: 'Connect' }).click()
}
