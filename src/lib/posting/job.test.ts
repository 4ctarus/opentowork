import { describe, expect, it } from 'vitest'

import { applicationFolderName, jobFile, pageReadingSchema, postingKey } from './job'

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
})
