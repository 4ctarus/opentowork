import { describe, expect, it } from 'vitest'

import { toolCallSubject, toolFile } from './tool-calls'

describe('toolFile', () => {
  it('names the files the panel writes, from an absolute Windows path or a workspace path', () => {
    const folder = 'C:\\Users\\someone\\opentowork\\applications\\2026-12-06-acme-qa'
    expect(toolFile(`${folder}\\job.md`)).toEqual({ known: 'posting', name: 'job.md' })
    expect(toolFile(`${folder}\\job.json`)).toEqual({ known: 'postingDetails', name: 'job.json' })
    expect(toolFile('applications/2026-12-06-acme-qa/cv.md')).toEqual({
      known: 'tailoredCv',
      name: 'cv.md',
    })
    expect(toolFile('C:\\Users\\someone\\opentowork\\profiles\\main\\base-cv.md')).toEqual({
      known: 'baseCv',
      name: 'base-cv.md',
    })
    expect(toolFile('/home/someone/opentowork/profiles/main/criteria.md')).toEqual({
      known: 'criteria',
      name: 'criteria.md',
    })
    expect(toolFile('/home/someone/opentowork/actions.jsonl')).toEqual({
      known: 'actions',
      name: 'actions.jsonl',
    })
  })

  it('gives other files their name only', () => {
    expect(toolFile('/home/someone/opentowork/applications/acme/notes.md')).toEqual({
      name: 'notes.md',
    })
    expect(toolFile('/home/someone/opentowork/applications/acme/tailored/job.md')).toEqual({
      name: 'job.md',
    })
    expect(
      toolFile('/home/someone/opentowork/profiles/main/history/base-cv.2026-12-05T10-30-00Z.md'),
    ).toEqual({
      name: 'base-cv.2026-12-05T10-30-00Z.md',
    })
  })
})

describe('toolCallSubject', () => {
  it('reads what the file tools work on', () => {
    expect(toolCallSubject('read', { path: '/w/applications/acme/job.md' })).toEqual({
      tool: 'read',
      file: { known: 'posting', name: 'job.md' },
    })
    expect(toolCallSubject('write', { filePath: '/w/applications/acme/letter.md' })).toEqual({
      tool: 'write',
      file: { name: 'letter.md' },
    })
    expect(toolCallSubject('grep', { pattern: 'Playwright', path: '/w' })).toEqual({
      tool: 'grep',
      pattern: 'Playwright',
    })
    expect(toolCallSubject('list', { path: 'C:\\w\\applications\\' })).toEqual({
      tool: 'list',
      folder: 'applications',
    })
  })

  it("reads browse's tools, and the site a tab opens", () => {
    expect(
      toolCallSubject('browse_navigate', { tab: '7', url: 'https://jobs.example/apply' }),
    ).toEqual({ tool: 'navigate', host: 'jobs.example' })
    expect(toolCallSubject('browse_snapshot', { tab: '7' })).toEqual({
      tool: 'browse',
      action: 'snapshot',
    })
  })

  it('describes nothing it cannot read', () => {
    expect(toolCallSubject('read', {})).toBeUndefined()
    expect(toolCallSubject('read', undefined)).toBeUndefined()
    expect(toolCallSubject('browse_eval', { tab: '7' })).toBeUndefined()
    expect(toolCallSubject('webfetch', { url: 'https://example.com' })).toBeUndefined()
  })
})
