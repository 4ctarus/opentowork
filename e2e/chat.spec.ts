import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { type FakeOpencode, REVIEW, startFakeOpencode } from './fake-opencode'
import { expect, test } from './fixtures'
import { startJobBoard } from './job-board'
import { pdfWithLines } from './pdf'
import { pairWithRealOpencode, realOpencode } from './real-opencode'

/** The workspace folder the panel suggests with the stand-in opencode. */
const WORKSPACE = '/home/someone/opentowork'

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
    await page.getByLabel('Message').click()
    await expect(page.getByLabel('Message')).toHaveCSS('outline-style', 'none')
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

    await page.getByRole('button', { name: 'History' }).click()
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
    const card = page.getByRole('group', { name: 'Use “webfetch”' })
    await expect(card.getByText('https://jobs.example/1')).toBeVisible()
    await card.getByRole('button', { name: 'Deny' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
  })

  /** The lines of the general chat's `actions.jsonl`, once there are `count`. */
  async function actionLog(count: number): Promise<Record<string, unknown>[]> {
    const read = () =>
      (opencode.files.get(`${WORKSPACE}/actions.jsonl`) ?? '')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>)
    await expect.poll(() => read().length).toBe(count)
    return read()
  }

  test('shows the element a browser action acts on, and logs who allowed it', async ({ page }) => {
    await page.getByLabel('Message').fill('Fill in the form with browse')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Click “Next”' })
    await expect(card.getByText('On jobs.example')).toBeVisible()
    await expect(card.getByText('This button seems to send the form')).toHaveCount(0)
    await card.getByRole('button', { name: 'Why?' }).click()
    await expect(card.getByText('button "Next" (e4)')).toBeVisible()
    await card.getByRole('button', { name: 'Allow' }).click()
    await expect(card).toHaveCount(0)
    await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()
    expect(await actionLog(1)).toEqual([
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
    await page.getByLabel('Message').fill('Fill in the form with browse and submit it')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Click “Submit application”' })
    await expect(card.getByText('This button seems to send the form')).toBeVisible()
    await card.getByRole('button', { name: 'Why?' }).click()
    await expect(card.getByText(/The final submission is yours/)).toBeVisible()
    await expect(card.getByText('On the page: button "Submit application" (e6)')).toBeVisible()
    await card.getByRole('button', { name: 'Refuse' }).click()
    await expect(card).toHaveCount(0)
    expect(await actionLog(1)).toEqual([
      expect.objectContaining({
        target: 'button "Submit application" (e6)',
        reasons: ['submit'],
        decision: 'refused',
      }),
    ])
  })

  test('shows a pending browser action again when the panel reopens', async ({ page }) => {
    await page.getByLabel('Message').fill('Fill in the form with browse')
    await page.getByRole('button', { name: 'Send' }).click()
    const card = page.getByRole('group', { name: 'Click “Next”' })
    await expect(card).toBeVisible()
    await page.reload()
    await card.getByRole('button', { name: 'Why?' }).click()
    await expect(card.getByText('button "Next" (e4)')).toBeVisible()
  })

  test('shows what the agent waits for in a tab, and brings that tab to the front', async ({
    page,
  }) => {
    // browse opens its tabs in the background.
    const tabId = await page.evaluate(async () => (await chrome.tabs.create({ active: false })).id)
    expect(tabId).toBeDefined()
    await page.getByLabel('Message').fill(`Fill in the form, then hand off tab ${tabId}`)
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
      const bar = page.getByRole('region', { name: 'This tab' })
      await expect(bar.getByText('Senior QA Automation Engineer at Acme | Jobs')).toBeVisible()
      await bar.getByRole('button', { name: 'Analyze this posting' }).click()

      const card = page.getByRole('region', { name: 'Analysis: Senior QA Automation Engineer' })
      await expect(card.getByTestId('match-score')).toHaveText('67%')
      await expect(page.getByText('Evaluate this posting')).toBeVisible()
      await expect(bar.getByRole('button', { name: 'Analyze again' })).toBeVisible()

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

      // The general chat is another conversation.
      await page.getByRole('button', { name: 'General chat', exact: true }).click()
      await expect(page.getByText('Ask anything about your job search')).toBeVisible()
      await expect(card).toHaveCount(0)

      // Another tab shows the general chat; the posting's tab brings its conversation back, after a reload too.
      // The panel reads the tab once activated: it must see the other tab before the posting's comes back.
      await page.bringToFront()
      await expect(bar.getByText('Not a web page')).toBeVisible()
      await posting.bringToFront()
      await expect(card.getByTestId('match-score')).toHaveText('67%')
      await page.reload()
      await expect(card.getByTestId('match-score')).toHaveText('67%')

      // Analyzing again keeps the folder and the conversation.
      await bar.getByRole('button', { name: 'Analyze again' }).click()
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
      await page.getByRole('button', { name: 'Analyze this posting' }).click()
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
      const documents = sheet.getByRole('region', { name: 'Documents' })
      await expect(documents.getByRole('button', { name: /^Job analysis/ })).toBeVisible()
      const download = page.waitForEvent('download')
      await expect(documents.getByRole('button', { name: /^Posting details/ })).toBeVisible()
      await documents.getByRole('button', { name: /^Posting job\.md/ }).click()
      expect((await download).suggestedFilename()).toBe('job.md')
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
      await page.getByRole('button', { name: 'History' }).click()
      await page.getByRole('button', { name: 'New chat' }).click()
      await page.getByLabel('Message').fill('What should I ask about the salary?')
      await page.getByLabel('Message').press('Enter')
      await expect(page.getByText('Here is my evaluation.')).toBeVisible()
      await page.getByRole('button', { name: 'History' }).click()
      const history = page.getByRole('dialog', { name: 'History' })
      await expect(history.getByRole('listitem')).toHaveCount(2)
      await expect(history.getByRole('listitem').first()).toHaveAttribute('aria-current', 'true')
      await history.getByRole('button', { name: /^Senior QA Automation Engineer/ }).click()
      await expect(card.getByTestId('match-score')).toHaveText('67%')
      await expect(page.getByText('What should I ask about the salary?')).toHaveCount(0)

      // Back in the general chat, its conversation is still there.
      await page.getByRole('button', { name: 'General chat', exact: true }).click()
      await expect(page.getByText('What should I ask about the salary?')).toBeVisible()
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
      await page.getByRole('button', { name: 'Analyze this posting' }).click()
      await expect(page.getByRole('region', { name: /^Analysis: / })).toBeVisible()

      const history = page.getByRole('navigation', { name: 'History' })
      await expect(
        history.getByRole('button', { name: /^Senior QA Automation Engineer/ }),
      ).toBeVisible()
      const aside = page.getByRole('complementary', { name: 'Documents' })
      await expect(aside.getByRole('button', { name: 'Evaluate this posting' })).toBeVisible()
      await expect(aside.getByRole('button', { name: /^Posting job\.md/ })).toBeVisible()
      // The toolbar keeps Settings only.
      await expect(page.getByRole('toolbar').getByRole('button')).toHaveCount(1)
      await expect(page.getByRole('toolbar').getByRole('button')).toHaveAccessibleName('Settings')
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
    const bar = page.getByRole('region', { name: 'This tab' })
    // Without access, the browser hides the tab's address and title from the extension.
    await expect(bar.getByText('This tab', { exact: true })).toBeVisible()
    await bar.getByRole('button', { name: 'Analyze this posting' }).click()
    await expect(
      bar.getByText('opentowork may not read this tab yet.', { exact: false }),
    ).toBeVisible()
    await expect(bar.getByRole('button', { name: 'Allow on all sites' })).toBeVisible()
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
      await page.getByRole('button', { name: 'Analyze this posting' }).click()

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
      /^Base CVbase-cv\.md/,
      /^Imported CV filebase-cv\.source\.md/,
      /^Base CV replaced on .+base-cv\.\d{4}-.+\.md/,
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
    await documents.getByRole('button', { name: /^Imported CV file/ }).click()
    expect((await download).suggestedFilename()).toBe('base-cv.source.pdf')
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
      await page.getByRole('button', { name: 'Analyze this posting' }).click()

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
      await page.getByRole('button', { name: 'Analyze this posting' }).click()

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
