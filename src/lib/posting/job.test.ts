import { describe, expect, it } from 'vitest'

import {
  applicationFolderName,
  jobFile,
  jobText,
  MAX_LINE_LENGTH,
  pageReadingSchema,
  postingKey,
} from './job'

describe('postingKey', () => {
  it('drops the fragment and tracking parameters, and sorts the others', () => {
    expect(
      postingKey('https://jobs.example/view?utm_source=mail&id=42&gclid=x&currentJobId=7#apply'),
    ).toBe('https://jobs.example/view?currentJobId=7&id=42')
  })
})

describe('applicationFolderName', () => {
  const date = new Date('2026-12-04T10:00:00Z')

  it('names the folder after the date, the company and the title', () => {
    expect(applicationFolderName(date, 'Ingénieur·e QA (H/F)', 'Acme & Co')).toBe(
      '2026-12-04-acme-co-ingenieur-e-qa-h-f',
    )
  })

  it('stays short and never ends with a dash', () => {
    const name = applicationFolderName(date, 'a '.repeat(50))
    expect(name.length).toBeLessThanOrEqual(71)
    expect(name.endsWith('-')).toBe(false)
  })

  it('has a name even without a title', () => {
    expect(applicationFolderName(date, '***')).toBe('2026-12-04-posting')
  })
})

describe('pageReadingSchema', () => {
  const reading = { url: 'https://jobs.example/1', source: 'page', title: 'QA', text: 'Hello' }

  it('accepts what the reading script returns', () => {
    expect(pageReadingSchema.parse(reading)).toEqual(reading)
  })

  it('refuses a page that is not on the web', () => {
    expect(pageReadingSchema.safeParse({ ...reading, url: 'file:///etc/passwd' }).success).toBe(
      false,
    )
  })
})

describe('jobFile', () => {
  it('records when the page was read', () => {
    const reading = {
      url: 'https://jobs.example/1',
      source: 'page' as const,
      title: 'QA',
      text: '',
    }
    expect(jobFile(reading, new Date('2026-12-04T10:00:00Z')).readAt).toBe(
      '2026-12-04T10:00:00.000Z',
    )
  })

  it('leaves the text to job.md', () => {
    const reading = {
      url: 'https://jobs.example/1',
      source: 'page' as const,
      title: 'QA',
      text: 'Hi',
    }
    expect(jobFile(reading, new Date())).not.toHaveProperty('text')
  })
})

describe('jobText', () => {
  it('keeps the lines of the text', () => {
    expect(jobText('Join us.\n\n- Playwright\n- CI/CD')).toBe('Join us.\n\n- Playwright\n- CI/CD\n')
  })

  it('wraps a long paragraph at spaces, without losing a word', () => {
    const paragraph = 'automation '.repeat(500).trim()
    const lines = jobText(paragraph).trimEnd().split('\n')
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(MAX_LINE_LENGTH)
    expect(lines.join(' ')).toBe(paragraph)
  })

  it('cuts a long line that has no space', () => {
    const word = 'x'.repeat(MAX_LINE_LENGTH * 2 + 10)
    expect(jobText(word)).toBe(
      `${'x'.repeat(MAX_LINE_LENGTH)}\n${'x'.repeat(MAX_LINE_LENGTH)}\n${'x'.repeat(10)}\n`,
    )
  })
})
