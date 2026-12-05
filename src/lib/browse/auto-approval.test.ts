import { describe, expect, it } from 'vitest'

import { type BrowseRequest, siteOf } from './actions'
import {
  type AutoApproval,
  autoApprovalRule,
  coveringScope,
  withApplication,
  withScope,
} from './auto-approval'

const acme = { serverUrl: 'http://127.0.0.1:4096', directory: '/home/someone/ot', key: 'acme-qa' }
const other = { ...acme, key: 'globex-qa' }
const none: AutoApproval = { allSites: false, sites: [], applications: [] }

function click(url: string | undefined, reasons: BrowseRequest['reasons'] = []): BrowseRequest {
  return {
    action: { tool: 'click', target: { kind: 'element', ref: 'e4' }, double: false },
    input: { tab: '7', ref: 'e4' },
    tab: '7',
    url,
    reasons,
  }
}

describe('autoApprovalRule', () => {
  it('lets nothing through by default', () => {
    expect(autoApprovalRule(none, click('https://jobs.example/apply'), acme)).toBeUndefined()
  })

  it('never lets a sensitive action through', () => {
    const all = { ...none, allSites: true, sites: ['jobs.example'], applications: [acme] }
    expect(autoApprovalRule(all, click('https://jobs.example/apply', ['submit']), acme)).toBe(
      undefined,
    )
  })

  it('names the widest rule that covers the action', () => {
    const settings = { allSites: false, sites: ['jobs.example'], applications: [acme] }
    expect(autoApprovalRule({ ...settings, allSites: true }, click(undefined), undefined)).toBe(
      'all',
    )
    expect(autoApprovalRule(settings, click('https://jobs.example/apply'), acme)).toBe(
      'application',
    )
    expect(autoApprovalRule(settings, click('https://jobs.example/apply'), other)).toBe('site')
  })

  it('matches the exact host of the page the action is in', () => {
    const settings = { ...none, sites: ['jobs.example'] }
    expect(autoApprovalRule(settings, click('https://jobs.example/apply'), undefined)).toBe('site')
    expect(autoApprovalRule(settings, click('https://boards.jobs.example/1'), undefined)).toBe(
      undefined,
    )
    expect(autoApprovalRule(settings, click(undefined), undefined)).toBeUndefined()
  })

  it('tells an application from the same posting in another workspace', () => {
    const settings = { ...none, applications: [acme] }
    expect(autoApprovalRule(settings, click(undefined), { ...acme, directory: '/elsewhere' })).toBe(
      undefined,
    )
  })
})

describe('coveringScope and withScope', () => {
  const context = { application: acme, site: 'jobs.example' }

  it('turns a scope on for the conversation, and off again', () => {
    const on = withScope(none, context, 'application')
    expect(on).toEqual({ allSites: false, sites: [], applications: [acme] })
    expect(coveringScope(on, context)).toBe('application')
    expect(withScope(on, context, null)).toEqual(none)
  })

  it('replaces the rule that covered the conversation, and keeps the others', () => {
    const settings = { allSites: false, sites: ['other.example'], applications: [acme, other] }
    expect(withScope(settings, context, 'site')).toEqual({
      allSites: false,
      sites: ['other.example', 'jobs.example'],
      applications: [other],
    })
  })

  it('turns All sites off for a narrower scope, or when turned off', () => {
    const all = { ...none, allSites: true }
    expect(coveringScope(all, {})).toBe('all')
    expect(withScope(all, context, 'site').allSites).toBe(false)
    expect(withScope(all, context, null).allSites).toBe(false)
  })

  it('stores only what names the application', () => {
    const record = {
      ...acme,
      url: 'https://jobs.example/1',
      folder: 'f',
      title: 'QA',
      sessionID: null,
      createdAt: '',
    }
    expect(withScope(none, { application: record }, 'application').applications).toEqual([acme])
  })
})

describe('withApplication', () => {
  it('adds the application once, and leaves All sites on', () => {
    const on = withApplication(none, acme)
    expect(on.applications).toEqual([acme])
    expect(withApplication(on, acme)).toBe(on)
    const all = { ...none, allSites: true }
    expect(withApplication(all, acme)).toBe(all)
  })
})

describe('siteOf', () => {
  it('gives the host with its port, or nothing', () => {
    expect(siteOf('http://127.0.0.1:5173/jobs/1')).toBe('127.0.0.1:5173')
    expect(siteOf('not a url')).toBeUndefined()
    expect(siteOf(undefined)).toBeUndefined()
  })
})
