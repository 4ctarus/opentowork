import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'

import {
  type ApplicationRecord,
  applicationsItem,
  chatTitle,
  findApplication,
  inWorkspace,
  saveApplication,
  writePosting,
} from './applications'
import { createOpencodeClient } from './opencode/client'

const directory = '/home/someone/opentowork'
const now = new Date('2026-12-04T10:00:00Z')
const reading = {
  url: 'https://jobs.example/1?utm_source=mail',
  source: 'json-ld' as const,
  title: 'QA Engineer',
  company: 'Acme',
  text: 'We test.',
}

function fakeOpencode(files: Map<string, string>) {
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/fs/read/')) {
      const content = files.get(
        `${directory}/${decodeURIComponent(url.pathname.slice('/api/fs/read/'.length))}`,
      )
      return content === undefined
        ? Response.json({ _tag: 'FileNotFoundError' }, { status: 404 })
        : new Response(content)
    }
    files.set(url.searchParams.get('path') ?? '', await request.text())
    return Response.json({ location: { directory }, data: {} })
  }
  return createOpencodeClient({ serverUrl: 'http://127.0.0.1:1', token: 't' }, fetchImpl)
}

describe('writePosting', () => {
  it('writes job.md and job.json into a new folder named after the posting', async () => {
    const files = new Map<string, string>()
    await expect(writePosting(fakeOpencode(files), directory, reading, { now })).resolves.toBe(
      '2026-12-04-acme-qa-engineer',
    )
    const folder = `${directory}/applications/2026-12-04-acme-qa-engineer`
    expect(files.get(`${folder}/job.md`)).toBe('We test.\n')
    const job = JSON.parse(files.get(`${folder}/job.json`) ?? '')
    expect(job).toMatchObject({ title: 'QA Engineer', readAt: '2026-12-04T10:00:00.000Z' })
    expect(job).not.toHaveProperty('text')
  })

  it('keeps every line of a long posting short enough for the agent to read it whole', async () => {
    const files = new Map<string, string>()
    const text = `Join us.\n\n${'We test everything, every day. '.repeat(200).trim()}\n\n- Fluent German`
    await writePosting(fakeOpencode(files), directory, { ...reading, text }, { now })
    const lines = (
      files.get(`${directory}/applications/2026-12-04-acme-qa-engineer/job.md`) ?? ''
    ).split('\n')
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(1_000)
    expect(lines.at(-2)).toBe('- Fluent German')
  })

  it('numbers the folder when another posting has its name', async () => {
    const files = new Map([
      [
        `${directory}/applications/2026-12-04-acme-qa-engineer/job.json`,
        JSON.stringify({ url: 'https://jobs.example/2' }),
      ],
    ])
    await expect(writePosting(fakeOpencode(files), directory, reading, { now })).resolves.toBe(
      '2026-12-04-acme-qa-engineer-2',
    )
  })

  it('reuses the folder of the same posting', async () => {
    const files = new Map([
      [
        `${directory}/applications/2026-12-04-acme-qa-engineer/job.json`,
        JSON.stringify({ url: 'https://jobs.example/1' }),
      ],
    ])
    await expect(writePosting(fakeOpencode(files), directory, reading, { now })).resolves.toBe(
      '2026-12-04-acme-qa-engineer',
    )
  })
})

describe('chatTitle', () => {
  it('names the posting and its company', () => {
    expect(chatTitle({ title: 'QA Engineer', company: 'Acme' })).toBe('QA Engineer · Acme')
  })

  it('is the title alone without a company', () => {
    expect(chatTitle({ title: 'QA Engineer' })).toBe('QA Engineer')
    expect(chatTitle({ title: 'QA Engineer', company: '' })).toBe('QA Engineer')
  })
})

describe('applications', () => {
  beforeEach(() => fakeBrowser.reset())

  const record: ApplicationRecord = {
    serverUrl: 'http://127.0.0.1:1',
    directory,
    key: 'https://jobs.example/1',
    url: 'https://jobs.example/1',
    folder: '2026-12-04-acme-qa-engineer',
    title: 'QA Engineer',
    sessionID: 'ses_1',
    createdAt: now.toISOString(),
  }

  it('belongs only to the workspace of its service and folder', () => {
    const where = { serverUrl: record.serverUrl, directory }
    expect(inWorkspace(record, where)).toBe(true)
    expect(inWorkspace(record, { ...where, directory: '/other' })).toBe(false)
    expect(inWorkspace(record, { ...where, serverUrl: 'http://127.0.0.1:2' })).toBe(false)
  })

  it('finds an application from any link to its posting', async () => {
    await saveApplication(record)
    const records = await applicationsItem.getValue()
    expect(
      findApplication(records, {
        serverUrl: record.serverUrl,
        directory,
        url: 'https://jobs.example/1?utm_campaign=x#top',
      }),
    ).toEqual(record)
    expect(
      findApplication(records, {
        serverUrl: record.serverUrl,
        directory: '/other',
        url: record.url,
      }),
    ).toBeUndefined()
  })

  it('replaces the application of the same posting', async () => {
    await saveApplication(record)
    await saveApplication({ ...record, sessionID: 'ses_2' })
    expect(await applicationsItem.getValue()).toEqual([{ ...record, sessionID: 'ses_2' }])
  })
})
