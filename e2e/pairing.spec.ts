import { execFileSync } from 'node:child_process'

import { type FakeOpencode, startFakeOpencode } from './fake-opencode'
import { expect, test } from './fixtures'

test.describe('pairing with a stand-in opencode', () => {
  let opencode: FakeOpencode

  test.beforeEach(async () => {
    opencode = await startFakeOpencode()
  })

  test.afterEach(async () => {
    await opencode.close()
  })

  test('pairs, lists the models that can call tools, keeps the choice, and disconnects', async ({
    page,
    panelUrl,
  }) => {
    await page.goto(panelUrl)
    await expect(page.getByText('Connect to opencode')).toBeVisible()

    await page.getByLabel('Pairing link').fill(opencode.pairingLink())
    await page.getByRole('button', { name: 'Connect' }).click()

    await expect(page.getByText('Connected to opencode')).toBeVisible()
    await expect(page.getByText('2.3.2')).toBeVisible()
    // The service answers preflights without CORS headers, like opencode. The extension's host permission means
    // Chromium sends no preflight at all, even with the Authorization header.
    expect(opencode.requests.filter((r) => r.method === 'OPTIONS')).toEqual([])

    const picker = page.getByRole('combobox', { name: 'Main model' })
    const chosen = picker.locator('[data-slot=select-value]')
    await expect(chosen).toHaveText("opencode's default (Claude Sonnet 5.5)")
    await picker.click()
    await expect(page.getByRole('option', { name: 'Qwen small' })).toHaveCount(0)
    await page.getByRole('option', { name: 'GPT-6' }).click()
    await expect(chosen).toHaveText('GPT-6')

    await page.reload()
    await expect(chosen).toHaveText('GPT-6')

    await page.getByRole('button', { name: 'Disconnect' }).click()
    await expect(page.getByText('Connect to opencode')).toBeVisible()
  })

  test('explains a link that was already used', async ({ page, panelUrl }) => {
    const link = opencode.pairingLink()
    await page.goto(panelUrl)
    await page.getByLabel('Pairing link').fill(link)
    await page.getByRole('button', { name: 'Connect' }).click()
    await expect(page.getByText('Connected to opencode')).toBeVisible()
    await page.getByRole('button', { name: 'Disconnect' }).click()

    await page.getByLabel('Pairing link').fill(link)
    await page.getByRole('button', { name: 'Connect' }).click()
    await expect(page.getByRole('alert')).toContainText('opencode refused this link')
  })

  test('asks to pair again when opencode revokes the token', async ({ page, panelUrl }) => {
    await page.goto(panelUrl)
    await page.getByLabel('Pairing link').fill(opencode.pairingLink())
    await page.getByRole('button', { name: 'Connect' }).click()
    await expect(page.getByText('Connected to opencode')).toBeVisible()

    opencode.revokeTokens()
    await page.reload()
    await expect(page.getByRole('alert')).toContainText(
      'opencode no longer accepts this connection',
    )
    await page.getByRole('button', { name: 'Pair again' }).click()
    await expect(page.getByText('Connect to opencode')).toBeVisible()
  })
})

// Against the opencode installed on this computer: OPENTOWORK_E2E_REAL_OPENCODE=1 pnpm e2e
test.describe('pairing with the real opencode', () => {
  test.skip(!process.env.OPENTOWORK_E2E_REAL_OPENCODE, 'set OPENTOWORK_E2E_REAL_OPENCODE=1 to run')

  test('pairs with a link from opencode pair and lists its models', async ({ page, panelUrl }) => {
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

    await expect(page.getByText('Connected to opencode')).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Main model' })).toContainText(
      "opencode's default",
    )
  })
})
