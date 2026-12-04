import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { type FakeOpencode, startFakeOpencode } from './fake-opencode'
import { expect, test } from './fixtures'
import { pairWithRealOpencode, realOpencode } from './real-opencode'

/** In the extension's page, where `page.evaluate` runs. */
declare const chrome: typeof browser

const ANALYSIS_REQUEST = `Evaluate this job posting against my CV.

My CV: Jane Doe, QA engineer, 6 years. Built and maintained Playwright and Cypress suites in TypeScript at two SaaS
companies. Set up CI test pipelines on GitHub Actions. English (fluent), French (native). Based in Lyon, France.

The posting: Senior QA Automation Engineer at Acme, remote within the EU. Required: 5+ years of test automation,
Playwright, TypeScript, CI/CD. Nice to have: k6 load testing, AWS. Fluent English. Permanent contract.`

test.describe('chat with a stand-in opencode', () => {
  let opencode: FakeOpencode

  test.beforeEach(async ({ page, panelUrl }) => {
    opencode = await startFakeOpencode()
    await page.goto(panelUrl)
    await page.getByLabel('Pairing link').fill(opencode.pairingLink())
    await page.getByRole('button', { name: 'Connect' }).click()
    await expect(page.getByLabel('Workspace folder')).toHaveValue('/home/someone/opentowork')
    await page.getByRole('button', { name: 'Use this folder' }).click()
    await expect(page.getByText('Ask anything about your job search')).toBeVisible()
  })

  test.afterEach(async () => {
    await opencode.close()
  })

  test('writes the workspace, streams the answer and shows the analysis card', async ({ page }) => {
    expect([...opencode.files.keys()]).toEqual([
      '/home/someone/opentowork/AGENTS.md',
      '/home/someone/opentowork/opencode.jsonc',
      '/home/someone/opentowork/.opencode/plugins/opentowork.js',
    ])
    const plugin = opencode.files.get('/home/someone/opentowork/.opencode/plugins/opentowork.js')
    expect(plugin).toContain('show_analysis')

    await page.getByLabel('Message').fill('Evaluate this posting')
    await page.getByLabel('Message').press('Enter')
    await expect(page.getByLabel('Message')).toHaveValue('')
    await expect(page.getByText('Evaluate this posting')).toBeVisible()
    await expect(page.getByText('Here is my evaluation.')).toBeVisible()

    const card = page.getByRole('region', { name: 'Analysis: Senior QA Automation Engineer' })
    await expect(card.getByTestId('match-score')).toHaveText('67%')
    await expect(card.getByText('Deal-breaker', { exact: true })).toBeVisible()
    await expect(card.getByText('Apply, with caveats')).toBeVisible()
    await expect(page.getByText('1.5K tokens · $0.012')).toBeVisible()

    await page.reload()
    await expect(page.getByText('Evaluate this posting')).toBeVisible()
    await expect(card.getByTestId('match-score')).toHaveText('67%')

    await page.getByRole('button', { name: 'New chat' }).click()
    await expect(page.getByText('Ask anything about your job search')).toBeVisible()
  })

  test('stops the agent', async ({ page }) => {
    await page.getByLabel('Message').fill('Write slowly')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('and and and')).toBeVisible()
    await page.getByRole('button', { name: 'Stop' }).click()
    await expect(page.getByText('Stopped.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)
  })

  test('asks the user before an action the agent may not take alone', async ({ page }) => {
    await page.getByLabel('Message').fill('This needs a permission')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('The agent asks to use "webfetch" on:')).toBeVisible()
    await expect(page.getByText('https://jobs.example/1')).toBeVisible()
    await page.getByRole('button', { name: 'Deny' }).click()
    await expect(page.getByText('The agent asks to use "webfetch" on:')).toHaveCount(0)
    await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
  })
})

test.describe('chat with the real opencode', () => {
  test.skip(!realOpencode, 'set OPENTOWORK_E2E_REAL_OPENCODE=1 to run')

  test('prepares a workspace, streams the answer and shows the analysis card', async ({
    page,
    panelUrl,
  }) => {
    test.setTimeout(300_000)
    const workspace = mkdtempSync(path.join(tmpdir(), 'opentowork-e2e-'))
    try {
      await pairWithRealOpencode(page, panelUrl)
      // OPENTOWORK_E2E_MODEL=<provider>/<model> chooses the model; otherwise opencode's default.
      const model = process.env.OPENTOWORK_E2E_MODEL
      if (model) {
        const [providerID, ...id] = model.split('/')
        await page.evaluate((mainModel) => chrome.storage.local.set({ mainModel }), {
          providerID,
          id: id.join('/'),
        })
      }

      await page.getByLabel('Workspace folder').fill(workspace)
      await page.getByRole('button', { name: 'Use this folder' }).click()
      await expect(page.getByText('Ask anything about your job search')).toBeVisible({
        timeout: 30_000,
      })
      expect(readFileSync(path.join(workspace, 'opencode.jsonc'), 'utf8')).toContain('"opentowork"')

      await page.getByLabel('Message').fill(ANALYSIS_REQUEST)
      await page.getByRole('button', { name: 'Send' }).click()
      await expect(page.getByText('Jane Doe, QA engineer')).toBeVisible()

      const card = page.getByRole('region', { name: /^Analysis: / })
      await expect(card).toBeVisible({ timeout: 240_000 })
      await expect(card.getByTestId('match-score')).toHaveText(/^\d+%$/)
      await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 120_000 })

      await page.reload()
      await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
    } finally {
      // Remove the session from opencode, then the workspace folder.
      await page
        .evaluate(async () => {
          const { connection, chatSession } = (await chrome.storage.local.get([
            'connection',
            'chatSession',
          ])) as {
            connection?: { serverUrl: string; token: string }
            chatSession?: { sessionID: string }
          }
          if (!connection || !chatSession) return
          await fetch(`${connection.serverUrl}/api/session/${chatSession.sessionID}`, {
            method: 'DELETE',
            headers: { Authorization: `Basic ${btoa(`opencode:${connection.token}`)}` },
          })
        })
        .catch(() => {})
      rmSync(workspace, { recursive: true, force: true })
    }
  })
})
