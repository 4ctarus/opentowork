import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Page } from '@playwright/test'

import {
  FOLLOW_UPS,
  type FakeOpencode,
  REVIEW,
  startFakeOpencode,
  TAILORED,
  TAILORED_FRENCH,
} from './fake-opencode'
import { expect, test } from './fixtures'
import { startJobBoard } from './job-board'
import { pdfText, pdfWithLines } from './pdf'
import { pairWithRealOpencode, realOpencode } from './real-opencode'

/** The workspace folder the panel suggests with the stand-in opencode. */
const WORKSPACE = '/home/someone/opentowork'

/** What lets browse upload the files of the stand-in's workspace. */
const FILE_ROOTS_COMMAND = `export OPENCODE_BROWSER_FILE_ROOTS='${WORKSPACE}/applications' && browse restart`

/** In the extension's page, where `page.evaluate` runs. */
declare const chrome: typeof browser

const BASE_CV = `# Jane Doe

QA engineer, 6 years. Lyon, France.

- Built and maintained Playwright and Cypress suites in TypeScript at two SaaS companies.
- Set up CI test pipelines on GitHub Actions.
- Languages: English (fluent), French (native).
`

const ANALYSIS_REQUEST = `Evaluate this job posting against my CV.

My CV: Jane Doe, QA engineer, 6 years. Built and maintained Playwright and Cypress suites in TypeScript at two SaaS
companies. Set up CI test pipelines on GitHub Actions. English (fluent), French (native). Based in Lyon, France.

The posting: Senior QA Automation Engineer at Acme, remote within the EU. Required: 5+ years of test automation,
Playwright, TypeScript, CI/CD. Nice to have: k6 load testing, AWS. Fluent English. Permanent contract.`

/** The follow-up that analyzes the posting of the active tab, until it is analyzed. */
const ANALYZE = /^Analyze the posting (on|in) /

/** The lines of an `actions.jsonl`, the general chat's by default, once there are `count`. */
async function actionLog(
  opencode: FakeOpencode,
  count: number,
  path = `${WORKSPACE}/actions.jsonl`,
): Promise<Record<string, unknown>[]> {
  const read = () =>
    (opencode.files.get(path) ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>)
  await expect.poll(() => read().length).toBe(count)
  return read()
}

/** A readable document name in the panel, for Acme's posting: `posting_acme_05_12_26.md`. */
function named(word: string, extension: string): RegExp {
  return new RegExp(`^${word}_acme_\\d{2}_\\d{2}_\\d{2}\\.${extension}`)
}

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

    // The composer shows focus on its border: the field inside draws no ring of its own.
    await page.getByLabel('Message', { exact: true }).click()
    await expect(page.getByLabel('Message', { exact: true })).toHaveCSS('outline-style', 'none')
    await page.getByLabel('Message', { exact: true }).fill('Evaluate this posting')
    await page.getByLabel('Message', { exact: true }).press('Enter')
    await expect(page.getByLabel('Message', { exact: true })).toHaveValue('')
    await expect(page.getByText('Evaluate this posting')).toBeVisible()
    await expect(page.getByText('Here is my evaluation.')).toBeVisible()

    const card = page.getByRole('region', { name: 'Analysis: Senior QA Automation Engineer' })
    await expect(card.getByTestId('match-score')).toHaveText('67%')
    await expect(card.getByText('Deal-breaker', { exact: true })).toBeVisible()
    await expect(card.getByText('Apply, with caveats')).toBeVisible()
    // The usage is inside the message field, which floats over the conversation.
    const composer = page.locator('form', { has: page.getByLabel('Message', { exact: true }) })
    await expect(composer.getByText('1.5K tokens · $0.012')).toBeVisible()
    await expect(composer.locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')

    await page.reload()
    await expect(page.getByText('Evaluate this posting')).toBeVisible()
    await expect(card.getByTestId('match-score')).toHaveText('67%')

    await page.getByRole('toolbar').getByRole('button', { name: 'New chat' }).click()
    await expect(page.getByText('Ask anything about your job search')).toBeVisible()
  })

  test('stops the agent', async ({ page }) => {
    await page.getByLabel('Message', { exact: true }).fill('Write slowly')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText('and and and')).toBeVisible()
    await page.getByRole('button', { name: 'Stop' }).click()
    await expect(page.getByText('Stopped.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Stop' })).toHaveCount(0)
  })

  test('asks the user before an action the agent may not take alone', async ({ page }) => {
    await page.getByLabel('Message', { exact: true }).fill('This needs a permission')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Use “webfetch”' })
    await expect(card.getByText('https://jobs.example/1')).toBeVisible()
    await card.getByRole('button', { name: 'Deny' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
  })

  test('shows the element a browser action acts on, and logs who allowed it', async ({ page }) => {
    await page.getByLabel('Message', { exact: true }).fill('Fill in the form with browse')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Click “Next”' })
    await expect(card.getByText('On jobs.example')).toBeVisible()
    await expect(card.getByText('This button seems to send the form')).toHaveCount(0)
    await card.getByRole('button', { name: 'Why?' }).click()
    await expect(card.getByText('button "Next" (e4)')).toBeVisible()
    await card.getByRole('button', { name: 'Allow' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
    // The tool calls say what they do.
    await expect(page.getByText('Opening jobs.example')).toBeVisible()
    await expect(page.getByText('Reading the page')).toBeVisible()
    await expect(page.getByText('Clicking in the page')).toBeVisible()
    expect(await actionLog(opencode, 1)).toEqual([
      expect.objectContaining({
        tool: 'click',
        target: 'button "Next" (e4)',
        reasons: [],
        decision: 'allowed',
        by: 'user',
        input: { tab: '7', ref: 'e4' },
      }),
    ])
  })

  test('warns before a click on a button that seems to send the form', async ({ page }) => {
    await page
      .getByLabel('Message', { exact: true })
      .fill('Fill in the form with browse and submit it')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Click “Submit application”' })
    await expect(card.getByText('This button seems to send the form')).toBeVisible()
    await card.getByRole('button', { name: 'Why?' }).click()
    await expect(card.getByText(/The final submission is yours/)).toBeVisible()
    await expect(card.getByText('On the page: button "Submit application" (e6)')).toBeVisible()
    await card.getByRole('button', { name: 'Refuse' }).click()
    await expect(card).toHaveCount(0)
    expect(await actionLog(opencode, 1)).toEqual([
      expect.objectContaining({
        target: 'button "Submit application" (e6)',
        reasons: ['submit'],
        decision: 'refused',
      }),
    ])
  })

  test('shows a pending browser action again when the panel reopens', async ({ page }) => {
    await page.getByLabel('Message', { exact: true }).fill('Fill in the form with browse')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Click “Next”' })
    await expect(card).toBeVisible()
    await page.reload()
    await card.getByRole('button', { name: 'Why?' }).click()
    await expect(card.getByText('button "Next" (e4)')).toBeVisible()
  })

  test('shows how to let browse read the applications folder when it refuses an upload', async ({
    page,
  }) => {
    await page.getByLabel('Message', { exact: true }).fill('Fill in the form and upload my CV')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: /^Upload / })
    await card.getByRole('button', { name: 'Allow' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByText(/is outside the file roots/)).toBeVisible()
    await expect(page.getByText(FILE_ROOTS_COMMAND)).toBeVisible()
    await expect(page.getByText('Then ask the agent to send the file again.')).toBeVisible()
  })

  test('explains once that another extension blocks browse from the tab', async ({
    page,
    context,
  }) => {
    await page.getByLabel('Message', { exact: true }).fill('Read the blocked form')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByText(/Another extension's popup/)).toHaveCount(2)
    await expect(page.getByText(/often a password manager/)).toHaveCount(1)
    const extensions = context.waitForEvent('page')
    await page.getByRole('button', { name: "Open Chrome's extensions" }).click()
    expect((await extensions).url()).toMatch(/^chrome:\/\/extensions/)
  })

  test('shows in the settings whether opencode runs browse, and how to install it', async ({
    page,
  }) => {
    const settingsButton = page.getByRole('toolbar').getByRole('button', { name: 'Settings' })
    await settingsButton.click()
    const section = page
      .getByRole('dialog', { name: 'Settings' })
      .getByRole('region', { name: 'Browser actions' })
    await expect(section.getByText('Connected')).toBeVisible()
    await expect(section.getByText('browse pair')).toBeVisible()
    await expect(section.getByText(FILE_ROOTS_COMMAND)).toBeVisible()
    await expect(
      section.getByRole('switch', { name: 'Auto-approve minor actions' }),
    ).not.toBeChecked()
    await page.keyboard.press('Escape')
    // The sheet reads browse's status again each time it opens.
    await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0)

    opencode.setBrowse(null)
    await settingsButton.click()
    await expect(section.getByText('Not installed')).toBeVisible()
    await expect(section.getByText('browse install')).toBeVisible()
  })

  test("follows the browser's theme, or the one chosen in the settings", async ({ page }) => {
    const root = page.locator('html')
    const body = page.locator('body')
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expect(body).toHaveCSS('color-scheme', 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(root).toHaveAttribute('data-theme', 'light')
    await expect(body).toHaveCSS('color-scheme', 'light')

    await page.getByRole('toolbar').getByRole('button', { name: 'Settings' }).click()
    const theme = page
      .getByRole('dialog', { name: 'Settings' })
      .getByRole('radiogroup', { name: 'Theme' })
    await expect(theme.getByRole('radio', { name: 'Same as the browser' })).toBeChecked()
    await theme.getByRole('radio', { name: 'Dark' }).click()
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await expect(body).toHaveCSS('color-scheme', 'dark')

    // The choice outlasts the panel, whatever the browser's theme.
    await page.reload()
    await expect(page.getByText('Ask anything about your job search')).toBeVisible()
    await expect(root).toHaveAttribute('data-theme', 'dark')
    await page.getByRole('toolbar').getByRole('button', { name: 'Settings' }).click()
    await theme.getByRole('radio', { name: 'Same as the browser' }).click()
    await expect(root).toHaveAttribute('data-theme', 'light')
  })

  test('auto-approves minor actions on the site the agent acts on, never a sensitive one', async ({
    page,
  }) => {
    await page.getByLabel('Message', { exact: true }).fill('Fill in the form with browse')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Click “Next”' })
    // The general chat has no application to allow.
    await expect(card.getByRole('button', { name: 'Allow for this application' })).toHaveCount(0)
    await card.getByRole('button', { name: 'Allow', exact: true }).click()
    await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()

    await page.getByRole('toolbar').getByRole('button', { name: 'Settings' }).click()
    const settings = page.getByRole('dialog', { name: 'Settings' })
    await settings.getByRole('switch', { name: 'Auto-approve minor actions' }).click()
    const where = settings.getByRole('radiogroup', { name: 'Where' })
    await expect(where.getByRole('radio')).toHaveCount(2)
    await expect(where.getByRole('radio', { name: 'This site · jobs.example' })).toBeChecked()
    await page.keyboard.press('Escape')

    await page.getByLabel('Message', { exact: true }).fill('Fill in the form with browse again')
    await page.getByRole('button', { name: 'Send' }).click()
    await expect(page.getByRole('region', { name: /^Analysis: / })).toHaveCount(2)
    await expect(card).toHaveCount(0)

    await page
      .getByLabel('Message', { exact: true })
      .fill('Fill in the form with browse and submit it')
    await page.getByRole('button', { name: 'Send' }).click()
    const submit = page.getByRole('group', { name: 'Click “Submit application”' })
    await expect(submit.getByRole('button', { name: 'Allow for this application' })).toHaveCount(0)
    await submit.getByRole('button', { name: 'Refuse' }).click()
    expect(await actionLog(opencode, 3)).toEqual([
      expect.objectContaining({ decision: 'allowed', by: 'user' }),
      expect.objectContaining({
        target: 'button "Next" (e4)',
        decision: 'allowed',
        by: 'setting',
        rule: 'site',
      }),
      expect.objectContaining({ reasons: ['submit'], decision: 'refused', by: 'user' }),
    ])
  })

  test('shows what the agent waits for in a tab, and brings that tab to the front', async ({
    page,
  }) => {
    // browse opens its tabs in the background.
    const tabId = await page.evaluate(async () => (await chrome.tabs.create({ active: false })).id)
    expect(tabId).toBeDefined()
    await page
      .getByLabel('Message', { exact: true })
      .fill(`Fill in the form, then hand off tab ${tabId}`)
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Your turn in the tab' })
    await expect(
      card.getByText('Check the form, click “Submit application”, then Continue.'),
    ).toBeVisible()
    await expect(card.getByText('On jobs.example')).toBeVisible()
    await expect(
      card.getByText('The agent waits until you click Continue in the tab'),
    ).toBeVisible()
    await expect(page.getByText('Waiting for you in the tab')).toBeVisible()
    await expect(page.getByText('Working…')).toHaveCount(0)
    await card.getByRole('button', { name: 'Show the tab' }).click()
    await expect
      .poll(() => page.evaluate(async (id) => (await chrome.tabs.get(id)).active, tabId as number))
      .toBe(true)
    opencode.finishHandoff()
    await expect(card).toHaveCount(0)
    await expect(page.getByText('You continued in the tab')).toBeVisible()
  })

  test('renames and archives a conversation, and brings it back', async ({ page }) => {
    await page.getByLabel('Message', { exact: true }).fill('What should I ask about the salary?')
    await page.getByLabel('Message', { exact: true }).press('Enter')
    await expect(page.getByText('Here is my evaluation.')).toBeVisible()

    await page.getByRole('button', { name: 'History' }).click()
    const history = page.getByRole('dialog', { name: 'History' })
    await history.getByRole('button', { name: 'Actions for “General chat”' }).click()
    await page.getByRole('menuitem', { name: 'Rename' }).click()
    const rename = page.getByRole('dialog', { name: 'Rename the conversation' })
    await expect(rename.getByLabel('Name')).toHaveValue('General chat')
    await rename.getByLabel('Name').fill('Salary questions')
    await rename.getByLabel('Name').press('Enter')
    await expect(rename).toHaveCount(0)
    await expect(history.getByRole('button', { name: /^Salary questions/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Salary questions')

    await page.getByRole('button', { name: 'History' }).click()
    await history.getByRole('button', { name: 'Actions for “Salary questions”' }).click()
    await page.getByRole('menuitem', { name: 'Archive' }).click()
    await expect(history.getByText('No conversations yet.')).toBeVisible()
    await expect(page.getByText('Conversation archived')).toBeVisible()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(history.getByRole('button', { name: /^Salary questions/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByText('What should I ask about the salary?')).toBeVisible()
    expect(opencode.requests.filter((request) => request.method === 'PATCH')).toHaveLength(3)
  })

  test('suggests next requests above the message field, each sent with one press', async ({
    page,
  }) => {
    await page
      .getByLabel('Message', { exact: true })
      .fill('Evaluate this, then suggest what to do next')
    await page.getByLabel('Message', { exact: true }).press('Enter')
    const followUps = page.getByRole('group', { name: 'Suggested follow-ups' })
    await expect(followUps.getByRole('button')).toHaveText(FOLLOW_UPS)
    await followUps.getByRole('button', { name: 'Write the cover letter' }).click()
    await expect(followUps).toHaveCount(0)
    await expect(page.getByRole('log').getByText('Write the cover letter')).toBeVisible()
    await expect(page.getByText('Here is my evaluation.')).toHaveCount(2)
    await expect(followUps).toHaveCount(0)
  })

  test('scrolls the page, keeping the header, the follow-ups and the message field in view', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 500 })
    const scroll = () =>
      page.evaluate(() => {
        const { scrollTop, scrollHeight, clientHeight } = document.documentElement
        return {
          scrolled: scrollHeight > clientHeight,
          atBottom: scrollTop + clientHeight >= scrollHeight - 2,
        }
      })
    await page
      .getByLabel('Message', { exact: true })
      .fill('Evaluate this posting, then suggest what to do next')
    await page.getByLabel('Message', { exact: true }).press('Enter')
    await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
    const followUps = page.getByRole('group', { name: 'Suggested follow-ups' })
    await expect(followUps.getByRole('button')).toHaveText(FOLLOW_UPS)
    await expect.poll(scroll).toEqual({ scrolled: true, atBottom: true })
    await expect(page.getByRole('heading', { level: 1 })).toBeInViewport()

    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(page.getByLabel('Message', { exact: true })).toBeInViewport()
    // The follow-ups stick above the field with it, rather than under the last answer.
    await expect(followUps).toBeInViewport()
    await page.getByRole('button', { name: 'Scroll to the latest message' }).click()
    await expect.poll(scroll).toEqual({ scrolled: true, atBottom: true })
  })
})

test.describe('analyzing the posting in the active tab, with a stand-in opencode', () => {
  let opencode: FakeOpencode

  test.beforeEach(async ({ page, panelUrl }) => {
    opencode = await startFakeOpencode()
    await page.goto(panelUrl)
    await page.getByLabel('Pairing link').fill(opencode.pairingLink())
    await page.getByRole('button', { name: 'Connect' }).click()
    await page.getByRole('button', { name: 'Use this folder' }).click()
    await expect(page.getByText('Ask anything about your job search')).toBeVisible()
  })

  test.afterEach(async () => {
    await opencode.close()
  })

  test('reads the posting, analyzes it in its own conversation, and reopens it with its tab', async ({
    context,
    page,
  }) => {
    opencode.files.set(`${WORKSPACE}/profiles/main/base-cv.md`, BASE_CV)
    const board = await startJobBoard()
    try {
      // The panel reads the active tab of its window: here, the tab in front of the panel's own tab.
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      // The follow-up names the tab's site, first among the suggestions.
      await page
        .getByRole('button', { name: `Analyze the posting on ${new URL(board.postingUrl).host}` })
        .click()

      const card = page.getByRole('region', { name: 'Analysis: Senior QA Automation Engineer' })
      await expect(card.getByTestId('match-score')).toHaveText('67%')
      await expect(page.getByText('Evaluate this posting')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Analyze this posting again' })).toBeVisible()
      // The files the agent read, in words, with their names.
      const reads = page.locator('[data-slot="tool-call"]')
      await expect(reads.filter({ hasText: 'Reading the posting' })).toContainText('job.md')
      await expect(reads.filter({ hasText: 'Reading the base CV' })).toContainText('base-cv.md')

      const jobPath = [...opencode.files.keys()].find((path) =>
        /\/opentowork\/applications\/\d{4}-\d{2}-\d{2}-acme-senior-qa-automation-engineer\/job\.json$/.test(
          path,
        ),
      )
      expect(jobPath).toBeDefined()
      const job = JSON.parse(opencode.files.get(jobPath!)!) as Record<string, unknown>
      expect(job).toMatchObject({
        url: board.postingUrl,
        source: 'json-ld',
        title: 'Senior QA Automation Engineer',
        company: 'Acme',
        location: 'European Union',
        remote: true,
      })
      expect(job).not.toHaveProperty('text')
      expect(opencode.files.get(jobPath!.replace(/job\.json$/, 'job.md'))).toContain(
        '- Playwright and TypeScript',
      )
      const analysisPath = jobPath!.replace(/job\.json$/, 'analysis.json')
      await expect.poll(() => opencode.files.has(analysisPath)).toBe(true)
      expect(JSON.parse(opencode.files.get(analysisPath)!)).toMatchObject({
        score: { percent: 67, unknown: 0, dealBreakers: ['German'] },
      })

      // The header has no way back but the history.
      await expect(page.getByRole('button', { name: 'General chat' })).toHaveCount(0)
      await page.getByRole('button', { name: 'New chat' }).click()
      await expect(page.getByText('Ask anything about your job search')).toBeVisible()
      await expect(card).toHaveCount(0)

      // Another tab shows the general chat; the posting's tab brings its conversation back, after a reload too.
      // The panel reads the tab once activated: it must see the other tab before the posting's comes back.
      await page.bringToFront()
      await expect(page.getByRole('button', { name: /^Analyze/ })).toHaveCount(0)
      await posting.bringToFront()
      await expect(card.getByTestId('match-score')).toHaveText('67%')
      await page.reload()
      await expect(card.getByTestId('match-score')).toHaveText('67%')

      // Analyzing again keeps the folder and the conversation.
      await page.getByRole('button', { name: 'Analyze this posting again' }).click()
      await expect(page.getByText('Evaluate this posting')).toHaveCount(2)
      await expect(card).toHaveCount(2)
      expect([...opencode.files.keys()].filter((path) => path.endsWith('/job.json'))).toEqual([
        jobPath,
      ])
    } finally {
      await board.close()
    }
  })

  test('lists the conversations, and the steps and documents of the one shown', async ({
    context,
    page,
  }) => {
    opencode.files.set(`${WORKSPACE}/profiles/main/base-cv.md`, BASE_CV)
    const board = await startJobBoard()
    try {
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()
      const card = page.getByRole('region', { name: 'Analysis: Senior QA Automation Engineer' })
      await expect(card.getByTestId('match-score')).toHaveText('67%')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Senior QA Automation Engineer',
      )

      // The documents download as they are in the workspace.
      const jobPath = [...opencode.files.keys()].find((path) => path.endsWith('/job.json'))!
      await expect
        .poll(() => opencode.files.has(jobPath.replace('job.json', 'analysis.json')))
        .toBe(true)
      await page.getByRole('button', { name: 'Documents' }).click()
      const sheet = page.getByRole('dialog', { name: 'Documents' })
      const source = sheet.getByRole('region', { name: 'Source' }).getByRole('link')
      await expect(source).toHaveAccessibleName(/Senior QA Automation Engineer/)
      await expect(source).toHaveAttribute('href', board.postingUrl)
      await expect(source).toHaveAttribute('target', '_blank')
      const documents = sheet.getByRole('region', { name: 'Documents' })
      await expect(documents.getByRole('button', { name: named('analysis', 'json') })).toBeVisible()
      const download = page.waitForEvent('download')
      await expect(documents.getByRole('button', { name: named('posting', 'json') })).toBeVisible()
      await documents.getByRole('button', { name: named('posting', 'md') }).click()
      expect((await download).suggestedFilename()).toMatch(named('posting', 'md'))
      expect(readFileSync(await (await download).path(), 'utf8')).toBe(
        opencode.files.get(jobPath.replace('job.json', 'job.md')),
      )

      // A step closes the sheet and scrolls the conversation to its message.
      const steps = sheet.getByRole('region', { name: 'Steps' })
      await expect(steps.getByRole('button')).toHaveText(['Evaluate this posting', 'Job analysis'])
      await steps.getByRole('button', { name: 'Evaluate this posting' }).click()
      await expect(sheet).toHaveCount(0)
      await expect(page.getByText('Evaluate this posting')).toBeInViewport()

      // The history lists every conversation of the workspace, and switches between them.
      await page.getByRole('button', { name: 'New chat' }).click()
      // The new chat mounts its own composer: text typed before it shows would be lost.
      await expect(page.getByText('Ask anything about your job search')).toBeVisible()
      await page.getByLabel('Message', { exact: true }).fill('What should I ask about the salary?')
      await page.getByLabel('Message', { exact: true }).press('Enter')
      await expect(page.getByText('Here is my evaluation.')).toBeVisible()
      await page.getByRole('button', { name: 'History' }).click()
      const history = page.getByRole('dialog', { name: 'History' })
      await expect(history.getByRole('listitem')).toHaveCount(2)
      await expect(history.getByRole('listitem').first()).toHaveAttribute('aria-current', 'true')
      await history.getByRole('button', { name: /^Senior QA Automation Engineer/ }).click()
      await expect(card.getByTestId('match-score')).toHaveText('67%')
      await expect(page.getByText('What should I ask about the salary?')).toHaveCount(0)

      // Back in the general chat, its conversation is still there.
      await page.getByRole('button', { name: 'History' }).click()
      await history.getByRole('button', { name: /^General chat/ }).click()
      await expect(page.getByText('What should I ask about the salary?')).toBeVisible()
    } finally {
      await board.close()
    }
  })

  test('tailors the CV to the posting, then saves it and its PDF with the posting', async ({
    context,
    page,
  }) => {
    opencode.files.set(`${WORKSPACE}/profiles/main/base-cv.md`, BASE_CV)
    // The panel reads the base CV it shows the changes against.
    await page.reload()
    await expect(page.getByText('Ask anything about your job search')).toBeVisible()
    const board = await startJobBoard()
    try {
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()
      const analysis = page.getByRole('region', { name: 'Analysis: Senior QA Automation Engineer' })
      await analysis.getByRole('button', { name: 'Tailor my CV' }).click()

      const card = page.getByRole('region', { name: 'Tailored CV' })
      await expect(card.getByText(TAILORED.changes[0]!.reason)).toBeVisible()
      await expect(card.getByText(TAILORED.questions[0]!)).toBeVisible()
      await expect(card.getByTestId('tailored-diff').locator('ins')).toHaveText([
        'automation ',
        'test ',
      ])

      await card.getByRole('button', { name: 'Save this CV' }).click()
      await expect(card.getByText('Saved', { exact: true })).toBeVisible()
      await expect(page.getByText('I saved the tailored CV')).toBeVisible()
      await expect(page.getByText('Your tailored CV is saved.')).toBeVisible()
      const folder = [...opencode.files.keys()]
        .find((path) => path.endsWith('/job.json'))!
        .replace(/job\.json$/, '')
      expect(opencode.files.get(`${folder}cv.md`)).toBe(TAILORED.markdown)
      const pdf = opencode.bytes.get(`${folder}cv.pdf`)!
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
      const text = await pdfText(pdf)
      expect(text).toContain('Jane Doe')
      expect(text).toContain('QA automation engineer, 6 years.')

      await page.getByRole('button', { name: 'Documents' }).click()
      const sheet = page.getByRole('dialog', { name: 'Documents' })
      const documents = sheet.getByRole('region', { name: 'Documents' })
      await expect(documents.getByRole('button', { name: named('cv', 'md') })).toBeVisible()
      await expect(documents.getByRole('button', { name: named('cv', 'pdf') })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(sheet).toHaveCount(0)

      // Translated, the CV shows whole rather than as changes.
      await page.getByLabel('Message', { exact: true }).fill('Tailor my CV in French')
      await page.getByLabel('Message', { exact: true }).press('Enter')
      const translated = page.getByRole('region', { name: 'Tailored CV' }).last()
      await expect(translated.getByText('Translated: French')).toBeVisible()
      await expect(translated.getByText(/^Ingénieure QA automatisation/)).toBeVisible()
      await expect(translated.getByTestId('tailored-diff')).toHaveCount(0)
      await translated.getByRole('button', { name: 'Save this CV' }).click()
      await expect(translated.getByText('Saved', { exact: true })).toBeVisible()
      expect(opencode.files.get(`${folder}cv.md`)).toBe(TAILORED_FRENCH.markdown)
      await expect
        .poll(async () => pdfText(opencode.bytes.get(`${folder}cv.pdf`)!))
        .toContain('Ingénieure QA automatisation')
    } finally {
      await board.close()
    }
  })

  test('shows the history and the documents beside the conversation in a wide panel', async ({
    context,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    opencode.files.set(`${WORKSPACE}/profiles/main/base-cv.md`, BASE_CV)
    const board = await startJobBoard()
    try {
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()
      await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()

      const history = page.getByRole('navigation', { name: 'History' })
      await expect(
        history.getByRole('button', { name: /^Senior QA Automation Engineer/ }),
      ).toBeVisible()
      const aside = page.getByRole('complementary', { name: 'Documents' })
      await expect(aside.getByRole('button', { name: 'Evaluate this posting' })).toBeVisible()
      await expect(aside.getByRole('button', { name: named('posting', 'md') })).toBeVisible()
      // The history has the New chat button.
      await expect(page.getByRole('toolbar').getByRole('button')).toHaveCount(1)
      await expect(page.getByRole('toolbar').getByRole('button')).toHaveAccessibleName('Settings')

      await page.setViewportSize({ width: 1280, height: 400 })
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollTop))
        .toBeGreaterThan(0)
      await expect(history.getByRole('heading', { name: 'History' })).toBeInViewport()
      await expect(page.getByRole('heading', { level: 1 })).toBeInViewport()
      await expect(aside.getByRole('button', { name: 'Evaluate this posting' })).toBeInViewport()
    } finally {
      await board.close()
    }
  })

  test("allows minor actions for the application from the card, then logs them as the setting's", async ({
    context,
    page,
  }) => {
    opencode.files.set(`${WORKSPACE}/profiles/main/base-cv.md`, BASE_CV)
    const board = await startJobBoard()
    try {
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()
      const analyses = page.getByRole('region', { name: /^Analysis: / })
      await expect(analyses).toHaveCount(1)

      await page.getByLabel('Message', { exact: true }).fill('Fill in the form with browse')
      await page.getByRole('button', { name: 'Send' }).click()
      const card = page.getByRole('group', { name: 'Click “Next”' })
      await card.getByRole('button', { name: 'Allow for this application' }).click()
      await expect(card).toHaveCount(0)
      await expect(analyses).toHaveCount(2)

      await page.getByLabel('Message', { exact: true }).fill('Fill in the form with browse again')
      await page.getByRole('button', { name: 'Send' }).click()
      await expect(analyses).toHaveCount(3)
      await expect(card).toHaveCount(0)

      const jobPath = [...opencode.files.keys()].find((path) => path.endsWith('/job.json'))!
      expect(await actionLog(opencode, 2, jobPath.replace('job.json', 'actions.jsonl'))).toEqual([
        expect.objectContaining({ decision: 'allowed', by: 'user' }),
        expect.objectContaining({ decision: 'allowed', by: 'setting', rule: 'application' }),
      ])

      // The settings show the rule that covers this conversation.
      await page.getByRole('toolbar').getByRole('button', { name: 'Settings' }).click()
      const settings = page.getByRole('dialog', { name: 'Settings' })
      await expect(
        settings.getByRole('switch', { name: 'Auto-approve minor actions' }),
      ).toBeChecked()
      await expect(
        settings.getByRole('radio', {
          name: 'This application · Senior QA Automation Engineer · Acme',
        }),
      ).toBeChecked()
    } finally {
      await board.close()
    }
  })

  test('asks for access to a site it may not read', async ({ context, page }) => {
    await context.route('http://jobs.example/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>QA at Example</title><p>QA</p>' }),
    )
    const posting = await context.newPage()
    await posting.goto('http://jobs.example/42')
    await posting.bringToFront()
    // Without access, the browser hides the tab's address from the extension.
    await page.getByRole('button', { name: 'Analyze the posting in this tab' }).click()
    await expect(
      page.getByText('opentowork may not read this tab yet.', { exact: false }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Allow on all sites' })).toBeVisible()
    expect([...opencode.files.keys()].some((path) => path.includes('/applications/'))).toBe(false)
  })
})

test.describe('the base CV, with a stand-in opencode', () => {
  let opencode: FakeOpencode

  test.beforeEach(async ({ page, panelUrl }) => {
    opencode = await startFakeOpencode()
    await page.goto(panelUrl)
    await page.getByLabel('Pairing link').fill(opencode.pairingLink())
    await page.getByRole('button', { name: 'Connect' }).click()
    await page.getByRole('button', { name: 'Use this folder' }).click()
    await expect(page.getByText('Ask anything about your job search')).toBeVisible()
  })

  test.afterEach(async () => {
    await opencode.close()
  })

  test('asks for the CV, reads a PDF, has the user approve it, then evaluates the posting', async ({
    context,
    page,
  }) => {
    const board = await startJobBoard()
    try {
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()

      await expect(page.getByText('The agent asks for your CV')).toBeVisible()
      await expect(page.getByText('I need your CV to evaluate this posting.')).toBeVisible()
      const pdf = pdfWithLines(['Jane Doe', 'QA engineer, 6 years', 'Playwright, TypeScript'])
      await page.getByLabel('CV file').setInputFiles({
        name: 'Jane Doe CV.pdf',
        mimeType: 'application/pdf',
        buffer: pdf,
      })

      // pdf.js reads the text in the panel; the file and its text go to the workspace.
      const proposal = page.getByRole('region', { name: 'Proposed base CV' })
      await expect(proposal.getByRole('heading', { name: 'Base CV', exact: true })).toBeVisible()
      await expect(proposal.getByText('Playwright, TypeScript')).toBeVisible()
      await expect(proposal.getByText('The dates of the first position are unclear.')).toBeVisible()
      await expect(page.getByText('Import my CV')).toBeVisible()
      expect(opencode.bytes.get(`${WORKSPACE}/profiles/main/base-cv.source.pdf`)?.equals(pdf)).toBe(
        true,
      )
      expect(opencode.files.get(`${WORKSPACE}/profiles/main/base-cv.source.txt`)).toBe(
        'Jane Doe\nQA engineer, 6 years\nPlaywright, TypeScript\n',
      )
      await expect(page.getByText('Answered.')).toBeVisible()

      // Approving saves the CV, and the agent carries on with the evaluation.
      await proposal.getByRole('button', { name: 'Approve this CV' }).click()
      await expect(proposal.getByText('Saved as your base CV.')).toBeVisible()
      expect(opencode.files.get(`${WORKSPACE}/profiles/main/base-cv.md`)).toBe(
        '# Base CV\n\nJane Doe\nQA engineer, 6 years\nPlaywright, TypeScript\n',
      )
      await expect(page.getByText('I approved my base CV')).toBeVisible()
      const card = page.getByRole('region', { name: 'Analysis: Senior QA Automation Engineer' })
      await expect(card.getByTestId('match-score')).toHaveText('67%')

      await page.reload()
      await expect(proposal.getByText('Saved as your base CV.')).toBeVisible()
      await expect(proposal.getByRole('button', { name: 'Approve this CV' })).toHaveCount(0)
    } finally {
      await board.close()
    }
  })

  test('replaces the base CV from the general chat and keeps the previous one', async ({
    page,
  }) => {
    opencode.files.set(`${WORKSPACE}/profiles/main/base-cv.md`, '# Old CV\n')
    await page.reload()
    await expect(page.getByRole('button', { name: 'Replace your CV' })).toBeVisible()
    await page.getByLabel('CV file').setInputFiles({
      name: 'cv.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('Jane Doe\n\nQA engineer\n'),
    })
    const proposal = page.getByRole('region', { name: 'Proposed base CV' })
    await proposal.getByRole('button', { name: 'Approve this CV' }).click()
    await expect(page.getByText('Your base CV is saved.')).toBeVisible()
    expect(opencode.files.get(`${WORKSPACE}/profiles/main/base-cv.md`)).toBe(
      '# Base CV\n\nJane Doe\n\nQA engineer\n',
    )
    const history = [...opencode.files].filter(([path]) =>
      /\/profiles\/main\/history\/base-cv\.\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ\.md$/.test(path),
    )
    expect(history.map(([, content]) => content)).toEqual(['# Old CV\n'])

    // The general chat's documents: the base CV, the file it came from and the one it replaced.
    await page.getByRole('button', { name: 'Documents' }).click()
    const documents = page.getByRole('dialog', { name: 'Documents' }).getByRole('region', {
      name: 'Documents',
    })
    await expect(documents.getByRole('listitem')).toHaveText([
      /^base-cv\.md/,
      /^imported-cv\.md/,
      /^base-cv_\d{2}_\d{2}_\d{2}\.md/,
    ])
  })

  test('reviews the base CV and applies the changes the user accepted', async ({ page }) => {
    opencode.files.set(`${WORKSPACE}/profiles/main/base-cv.md`, BASE_CV)
    await page.reload()
    // The empty chat offers the review, as the header does.
    await page.getByRole('button', { name: 'Review your CV' }).last().click()
    await expect(page.getByText('Review my CV')).toBeVisible()

    const review = page.getByRole('region', { name: 'CV review' })
    await expect(review.getByText(REVIEW.summary)).toBeVisible()
    await expect(review.getByText('How many tests did you automate?')).toBeVisible()
    await expect(review.getByText('Change 1 of 2')).toBeVisible()
    await expect(review.getByText('Clarity')).toBeVisible()
    await expect(review.getByTestId('review-diff').locator('ins')).toHaveText('test ')
    await expect(review.getByText('Say what the suites test.')).toBeVisible()

    // Going back changes a decision.
    await review.getByRole('button', { name: 'Reject', exact: true }).click()
    await expect(review.getByText('Change 2 of 2')).toBeVisible()
    await review.getByRole('button', { name: 'Previous change' }).click()
    await review.getByRole('button', { name: 'Accept', exact: true }).click()
    await review.getByRole('button', { name: 'Reject', exact: true }).click()
    await expect(review.getByText('Accepted: 1 · rejected: 1')).toBeVisible()
    await review.getByRole('button', { name: 'Apply the accepted changes (1)' }).click()

    await expect(page.getByText('I went through the review')).toBeVisible()
    await expect(page.getByText('Done: accepted 1; rejected 2.')).toBeVisible()
    await expect(review.getByText('Review finished.')).toBeVisible()
    await expect(review.getByRole('button', { name: 'Accept', exact: true })).toHaveCount(0)
    expect(opencode.files.get(`${WORKSPACE}/profiles/main/base-cv.md`)).toBe(
      BASE_CV.replace('Cypress suites', 'Cypress test suites'),
    )
    const history = [...opencode.files].filter(([path]) =>
      /\/profiles\/main\/history\/base-cv\.[^/]+\.md$/.test(path),
    )
    expect(history.map(([, content]) => content)).toEqual([BASE_CV])
  })

  test('downloads the CV file the user imported, byte for byte', async ({ page }) => {
    const pdf = pdfWithLines(['Jane Doe', 'QA engineer'])
    await page.getByLabel('CV file').setInputFiles({
      name: 'cv.pdf',
      mimeType: 'application/pdf',
      buffer: pdf,
    })
    await expect(page.getByRole('region', { name: 'Proposed base CV' })).toBeVisible()
    await page.getByRole('button', { name: 'Documents' }).click()
    const documents = page.getByRole('dialog', { name: 'Documents' })
    const download = page.waitForEvent('download')
    await documents.getByRole('button', { name: /^imported-cv\.pdf/ }).click()
    expect((await download).suggestedFilename()).toBe('imported-cv.pdf')
    expect(readFileSync(await (await download).path()).equals(pdf)).toBe(true)
  })

  test('explains a file it cannot read', async ({ page }) => {
    // The empty chat offers to import the CV, as the header does.
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import your CV' }).last().click()
    await (
      await chooser
    ).setFiles({
      name: 'scan.pdf',
      mimeType: 'application/pdf',
      buffer: pdfWithLines([]),
    })
    await expect(page.getByText('This file has no text, as with a scanned PDF.')).toBeVisible()
  })
})

test.describe('chat with the real opencode', () => {
  test.skip(!realOpencode, 'set OPENTOWORK_E2E_REAL_OPENCODE=1 to run')

  /** Pairs, chooses the model of OPENTOWORK_E2E_MODEL (`<provider>/<model>`) if set, and prepares `workspace`. */
  async function openWorkspace(page: Page, panelUrl: string, workspace: string) {
    await pairWithRealOpencode(page, panelUrl)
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
  }

  /** Removes the sessions the test created from opencode. */
  async function deleteSessions(page: Page) {
    await page
      .evaluate(async () => {
        const { connection, chatSession, applications } = (await chrome.storage.local.get([
          'connection',
          'chatSession',
          'applications',
        ])) as {
          connection?: { serverUrl: string; token: string }
          chatSession?: { sessionID: string } | null
          applications?: { sessionID: string | null }[]
        }
        if (!connection) return
        const ids = [
          chatSession?.sessionID,
          ...(applications ?? []).map((record) => record.sessionID),
        ]
        for (const id of ids.filter(Boolean))
          await fetch(`${connection.serverUrl}/api/session/${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Basic ${btoa(`opencode:${connection.token}`)}` },
          })
      })
      .catch(() => {})
  }

  test('prepares a workspace, streams the answer and shows the analysis card', async ({
    page,
    panelUrl,
  }) => {
    test.setTimeout(300_000)
    const workspace = mkdtempSync(path.join(tmpdir(), 'opentowork-e2e-'))
    try {
      // Without an approved base CV, the agent proposes one before it evaluates anything.
      mkdirSync(path.join(workspace, 'profiles/main'), { recursive: true })
      writeFileSync(path.join(workspace, 'profiles/main/base-cv.md'), BASE_CV)
      await openWorkspace(page, panelUrl, workspace)
      expect(readFileSync(path.join(workspace, 'opencode.jsonc'), 'utf8')).toContain('"opentowork"')

      await page.getByLabel('Message', { exact: true }).fill(ANALYSIS_REQUEST)
      await page.getByRole('button', { name: 'Send' }).click()
      await expect(page.getByText('Jane Doe, QA engineer')).toBeVisible()

      const card = page.getByRole('region', { name: /^Analysis: / })
      await expect(card).toBeVisible({ timeout: 240_000 })
      await expect(card.getByTestId('match-score')).toHaveText(/^\d+%$/)
      await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 120_000 })

      await page.reload()
      await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
    } finally {
      await deleteSessions(page)
      rmSync(workspace, { recursive: true, force: true })
    }
  })

  test('reads the posting in the active tab and runs /analyze on it', async ({
    context,
    page,
    panelUrl,
  }) => {
    test.setTimeout(300_000)
    const workspace = mkdtempSync(path.join(tmpdir(), 'opentowork-e2e-'))
    const board = await startJobBoard()
    try {
      mkdirSync(path.join(workspace, 'profiles/main'), { recursive: true })
      writeFileSync(path.join(workspace, 'profiles/main/base-cv.md'), BASE_CV)
      await openWorkspace(page, panelUrl, workspace)

      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()

      const card = page.getByRole('region', { name: /^Analysis: / })
      await expect(card).toBeVisible({ timeout: 240_000 })
      await expect(card.getByTestId('match-score')).toHaveText(/^\d+%$/)
      await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 120_000 })

      const [folder] = readdirSync(path.join(workspace, 'applications'))
      const files = readdirSync(path.join(workspace, 'applications', folder!))
      expect(files).toEqual(expect.arrayContaining(['job.md', 'job.json', 'analysis.json']))
    } finally {
      await deleteSessions(page)
      await board.close()
      rmSync(workspace, { recursive: true, force: true })
    }
  })

  test('reviews the base CV and applies the changes the user accepted', async ({
    page,
    panelUrl,
  }) => {
    test.setTimeout(480_000)
    const workspace = mkdtempSync(path.join(tmpdir(), 'opentowork-e2e-'))
    const baseCvPath = path.join(workspace, 'profiles/main/base-cv.md')
    try {
      mkdirSync(path.dirname(baseCvPath), { recursive: true })
      writeFileSync(baseCvPath, BASE_CV)
      await openWorkspace(page, panelUrl, workspace)
      await page.getByRole('button', { name: 'Review your CV' }).last().click()

      const review = page.getByRole('region', { name: 'CV review' })
      await expect(review).toBeVisible({ timeout: 240_000 })
      await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 120_000 })
      // The agent may not change the base CV itself: only the panel does, once the user accepts.
      expect(readFileSync(baseCvPath, 'utf8')).toBe(BASE_CV)

      const accept = review.getByRole('button', { name: 'Accept', exact: true })
      while (await accept.isVisible()) await accept.click()
      await review
        .getByRole('button', { name: /^(Apply the accepted changes|Finish the review)/ })
        .click()
      await expect(page.getByText('I went through the review')).toBeVisible()
      await expect(review.getByText('Review finished.')).toBeVisible()
      await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 240_000 })

      const history = path.join(workspace, 'profiles/main/history')
      const changed = readFileSync(baseCvPath, 'utf8') !== BASE_CV
      expect(changed).toBe(true)
      const [kept] = readdirSync(history)
      expect(readFileSync(path.join(history, kept!), 'utf8')).toBe(BASE_CV)
    } finally {
      await deleteSessions(page)
      rmSync(workspace, { recursive: true, force: true })
    }
  })

  test('tailors the CV to the posting in its language, and saves it with its PDF', async ({
    context,
    page,
    panelUrl,
  }) => {
    test.setTimeout(480_000)
    const workspace = mkdtempSync(path.join(tmpdir(), 'opentowork-e2e-'))
    const board = await startJobBoard()
    try {
      mkdirSync(path.join(workspace, 'profiles/main'), { recursive: true })
      writeFileSync(path.join(workspace, 'profiles/main/base-cv.md'), BASE_CV)
      await openWorkspace(page, panelUrl, workspace)
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()
      const analysis = page.getByRole('region', { name: /^Analysis: / })
      await expect(analysis).toBeVisible({ timeout: 240_000 })
      await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 120_000 })

      await analysis.getByRole('button', { name: 'Tailor my CV' }).click()
      const card = page.getByRole('region', { name: 'Tailored CV' })
      await expect(card).toBeVisible({ timeout: 240_000 })
      await expect(page.getByText('Working…')).toHaveCount(0, { timeout: 120_000 })
      const [folder] = readdirSync(path.join(workspace, 'applications'))
      const folderPath = path.join(workspace, 'applications', folder!)
      // The agent may not write the tailored CV itself: only the panel does, once the user saves it.
      expect(readdirSync(folderPath)).not.toContain('cv.md')

      await card.getByRole('button', { name: 'Save this CV' }).click()
      await expect(card.getByText('Saved', { exact: true })).toBeVisible({ timeout: 60_000 })
      const markdown = readFileSync(path.join(folderPath, 'cv.md'), 'utf8')
      expect(markdown).toMatch(/^# Jane Doe/)
      const text = await pdfText(readFileSync(path.join(folderPath, 'cv.pdf')))
      expect(text).toContain('Jane Doe')
      expect(text).toContain('Playwright')
    } finally {
      await deleteSessions(page)
      await board.close()
      rmSync(workspace, { recursive: true, force: true })
    }
  })

  test('asks for the CV, proposes it from a PDF, then evaluates the posting once it is approved', async ({
    context,
    page,
    panelUrl,
  }) => {
    test.setTimeout(480_000)
    const workspace = mkdtempSync(path.join(tmpdir(), 'opentowork-e2e-'))
    const board = await startJobBoard()
    try {
      await openWorkspace(page, panelUrl, workspace)
      const posting = await context.newPage()
      await posting.goto(board.postingUrl)
      await posting.bringToFront()
      await page.getByRole('button', { name: ANALYZE }).click()

      await expect(page.getByText('The agent asks for your CV')).toBeVisible({ timeout: 240_000 })
      await page.getByLabel('CV file').setInputFiles({
        name: 'Jane Doe CV.pdf',
        mimeType: 'application/pdf',
        buffer: pdfWithLines(BASE_CV.split('\n').filter(Boolean)),
      })
      const proposal = page.getByRole('region', { name: 'Proposed base CV' })
      await expect(proposal).toBeVisible({ timeout: 240_000 })
      await expect(proposal.getByText('Jane Doe', { exact: false }).first()).toBeVisible()

      await proposal.getByRole('button', { name: 'Approve this CV' }).click()
      await expect(proposal.getByText('Saved as your base CV.')).toBeVisible()
      expect(readFileSync(path.join(workspace, 'profiles/main/base-cv.md'), 'utf8')).toContain(
        'Jane Doe',
      )
      const card = page.getByRole('region', { name: /^Analysis: / })
      await expect(card).toBeVisible({ timeout: 240_000 })
      await expect(card.getByTestId('match-score')).toHaveText(/^\d+%$/)
    } finally {
      await deleteSessions(page)
      await board.close()
      rmSync(workspace, { recursive: true, force: true })
    }
  })
})
