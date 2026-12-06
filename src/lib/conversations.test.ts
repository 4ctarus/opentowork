import { describe, expect, it } from 'vitest'

import type { ApplicationRecord } from './applications'
import type { ChatMessage, ChatState } from './chat/state'
import {
  type ConversationDocument,
  conversationDocuments,
  conversationSteps,
  documentFileName,
  historyEntries,
  latestFollowUps,
} from './conversations'
import { displayToolId } from './display-tools'
import type { SessionInfo } from './opencode/sessions'
import type { WorkspaceEntry } from './workspace/files'

const where = { serverUrl: 'http://127.0.0.1:4096', directory: '/home/someone/opentowork' }

function session(id: string, fields: Partial<SessionInfo> = {}): SessionInfo {
  return {
    id,
    projectID: 'project',
    agent: 'opentowork',
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: 1, updated: 2 },
    location: { directory: where.directory },
    ...fields,
  } as SessionInfo
}

const application: ApplicationRecord = {
  ...where,
  key: 'https://jobs.example/1',
  url: 'https://jobs.example/1',
  folder: '2026-12-05-acme-qa',
  title: 'QA Engineer',
  company: 'Acme',
  sessionID: 'ses_posting',
  createdAt: '2026-12-05T10:00:00.000Z',
}

describe('historyEntries', () => {
  it("keeps the panel's sessions and links each to its posting", () => {
    const entries = historyEntries(
      [
        session('ses_posting', { title: 'QA Engineer · Acme', time: { created: 1, updated: 9 } }),
        session('ses_other', { agent: 'build' }),
        session('ses_general', { title: 'opentowork' }),
        session('ses_named', { title: 'Salary questions' }),
        session('ses_renamed', { title: 'Acme, second round' }),
      ],
      [application, { ...application, key: 'https://jobs.example/2', sessionID: 'ses_renamed' }],
    )
    expect(entries).toEqual([
      { sessionID: 'ses_posting', application, title: undefined, updated: 9 },
      { sessionID: 'ses_general', application: undefined, title: undefined, updated: 2 },
      { sessionID: 'ses_named', application: undefined, title: 'Salary questions', updated: 2 },
      {
        sessionID: 'ses_renamed',
        application: { ...application, key: 'https://jobs.example/2', sessionID: 'ses_renamed' },
        title: 'Acme, second round',
        updated: 2,
      },
    ])
  })
})

function folders(tree: Record<string, WorkspaceEntry[]>) {
  return async (path: string) => tree[path] ?? null
}

describe('conversationDocuments', () => {
  it("lists a posting's folder, its subfolders included, the panel's files first", async () => {
    const folder = 'applications/2026-12-05-acme-qa'
    const documents = await conversationDocuments(
      folders({
        [folder]: [
          { path: `${folder}/notes.md`, type: 'file' },
          { path: `${folder}/tailored/`, type: 'directory' },
          { path: `${folder}/analysis.json`, type: 'file' },
          { path: `${folder}/job.json`, type: 'file' },
          { path: `${folder}/job.md`, type: 'file' },
          { path: `${folder}/cv.pdf`, type: 'file' },
          { path: `${folder}/cv.md`, type: 'file' },
          { path: `${folder}/actions.jsonl`, type: 'file' },
        ],
        [`${folder}/tailored`]: [{ path: `${folder}/tailored/cv.md`, type: 'file' }],
      }),
      application,
    )
    expect(documents.map(({ name, kind }) => [name, kind])).toEqual([
      ['job.md', 'posting'],
      ['job.json', 'posting-details'],
      ['analysis.json', 'analysis'],
      ['cv.md', 'tailored-cv'],
      ['cv.pdf', 'tailored-cv'],
      ['actions.jsonl', 'actions'],
      ['notes.md', 'file'],
      ['cv.md', 'file'],
    ])
  })

  it('finds nothing in a folder that is gone', async () => {
    expect(await conversationDocuments(folders({}), application)).toEqual([])
  })

  it('gives the general chat the CV files, the replaced CVs, newest first, and the criteria', async () => {
    const documents = await conversationDocuments(
      folders({
        'profiles/main': [
          { path: 'profiles/main/base-cv.source.txt', type: 'file' },
          { path: 'profiles/main/criteria.md', type: 'file' },
          { path: 'profiles/main/history/', type: 'directory' },
          { path: 'profiles/main/base-cv.source.pdf', type: 'file' },
          { path: 'profiles/main/base-cv.md', type: 'file' },
          { path: 'profiles/main/scratch.md', type: 'file' },
        ],
        'profiles/main/history': [
          { path: 'profiles/main/history/base-cv.2026-12-01T09-00-00Z.md', type: 'file' },
          { path: 'profiles/main/history/base-cv.2026-12-04T18-30-15Z.md', type: 'file' },
          { path: 'profiles/main/history/base-cv.not-a-date.md', type: 'file' },
        ],
      }),
    )
    expect(
      documents.map((document) => [
        document.path,
        document.kind,
        document.kind === 'previous-cv' ? document.replacedAt : undefined,
      ]),
    ).toEqual([
      ['profiles/main/base-cv.md', 'base-cv', undefined],
      ['profiles/main/base-cv.source.pdf', 'imported-cv', undefined],
      ['profiles/main/criteria.md', 'criteria', undefined],
      [
        'profiles/main/history/base-cv.2026-12-04T18-30-15Z.md',
        'previous-cv',
        new Date('2026-12-04T18:30:15Z'),
      ],
      [
        'profiles/main/history/base-cv.2026-12-01T09-00-00Z.md',
        'previous-cv',
        new Date('2026-12-01T09:00:00Z'),
      ],
    ])
  })
})

describe('conversationSteps', () => {
  it('lists the commands the user ran and the cards the agent showed', () => {
    const chat: ChatState = {
      sessionID: 'ses_posting',
      running: false,
      permissions: [],
      messages: [
        {
          id: 'msg_1',
          role: 'user',
          parts: [
            {
              type: 'text',
              id: 'p1',
              text: '/analyze applications/x\nRead the posting.',
              streaming: false,
            },
          ],
        },
        {
          id: 'msg_2',
          role: 'assistant',
          parts: [
            { type: 'text', id: 'p2', text: 'Reading it.', streaming: false },
            { type: 'tool', id: 'call_read', name: 'read', state: 'completed' },
            {
              type: 'tool',
              id: 'call_show',
              name: displayToolId('show_analysis'),
              state: 'completed',
            },
            {
              type: 'tool',
              id: 'call_next',
              name: displayToolId('suggest_follow_ups'),
              state: 'completed',
            },
            {
              type: 'tool',
              id: 'call_running',
              name: displayToolId('show_base_cv'),
              state: 'running',
            },
          ],
        },
        {
          id: 'msg_3',
          role: 'user',
          parts: [{ type: 'text', id: 'p3', text: 'Thanks', streaming: false }],
        },
      ],
    }
    expect(conversationSteps(chat)).toEqual([
      { kind: 'command', id: 'msg_1', name: 'analyze' },
      { kind: 'card', id: 'call_show', name: 'show_analysis' },
    ])
    expect(conversationSteps(undefined)).toEqual([])
  })
})

describe('documentFileName', () => {
  const words = {
    posting: 'offre',
    analysis: 'analyse',
    cv: 'cv',
    actions: 'actions',
    baseCv: 'cv-base',
    importedCv: 'cv-importe',
    criteria: 'criteres',
  }
  const document = (path: string, kind: ConversationDocument['kind']) =>
    ({ path, name: path.slice(path.lastIndexOf('/') + 1), kind }) as ConversationDocument

  it("names a posting's files after what they are, the company and the day", () => {
    const folder = 'applications/2026-12-05-acme-qa'
    const posting = { ...application, company: 'Société Générale & Co' }
    expect(
      [
        document(`${folder}/job.md`, 'posting'),
        document(`${folder}/job.json`, 'posting-details'),
        document(`${folder}/analysis.json`, 'analysis'),
        document(`${folder}/cv.md`, 'tailored-cv'),
        document(`${folder}/cv.pdf`, 'tailored-cv'),
        document(`${folder}/actions.jsonl`, 'actions'),
        document(`${folder}/cv_acme_05_12_26.pdf`, 'file'),
      ].map((each) => documentFileName(each, posting, words)),
    ).toEqual([
      'offre_societe-generale-co_05_12_26.md',
      'offre_societe-generale-co_05_12_26.json',
      'analyse_societe-generale-co_05_12_26.json',
      'cv_societe-generale-co_05_12_26.md',
      'cv_societe-generale-co_05_12_26.pdf',
      'actions_societe-generale-co_05_12_26.jsonl',
      'cv_acme_05_12_26.pdf',
    ])
  })

  it("uses the posting's title when it has no company", () => {
    const posting = { ...application, company: undefined }
    expect(documentFileName(document('a/job.md', 'posting'), posting, words)).toBe(
      'offre_qa-engineer_05_12_26.md',
    )
  })

  it('names the files of the general chat', () => {
    expect(
      [
        document('profiles/main/base-cv.md', 'base-cv'),
        document('profiles/main/base-cv.source.pdf', 'imported-cv'),
        document('profiles/main/criteria.md', 'criteria'),
      ].map((each) => documentFileName(each, undefined, words)),
    ).toEqual(['cv-base.md', 'cv-importe.pdf', 'criteres.md'])
    const replaced: ConversationDocument = {
      path: 'profiles/main/history/base-cv.2026-12-04T12-30-15Z.md',
      name: 'base-cv.2026-12-04T12-30-15Z.md',
      kind: 'previous-cv',
      replacedAt: new Date('2026-12-04T12:30:15Z'),
    }
    expect(documentFileName(replaced, undefined, words)).toBe('cv-base_04_12_26.md')
  })
})

describe('latestFollowUps', () => {
  const user = (id: string): ChatMessage => ({
    id,
    role: 'user',
    parts: [{ type: 'text', id: `${id}_text`, text: 'Evaluate it', streaming: false }],
  })
  const answer = (id: string, suggestions: unknown): ChatMessage => ({
    id,
    role: 'assistant',
    parts: [
      { type: 'text', id: `${id}_text`, text: 'A good match.', streaming: false },
      {
        type: 'tool',
        id: `${id}_next`,
        name: displayToolId('suggest_follow_ups'),
        state: 'completed',
        input: { suggestions },
      },
    ],
  })

  it("gives the latest answer's suggestions", () => {
    const suggestions = ['Tailor my CV to this posting', ' Write the cover letter ', 'Apply to it']
    expect(latestFollowUps([user('msg_1'), answer('msg_2', suggestions)])).toEqual([
      'Tailor my CV to this posting',
      'Write the cover letter',
      'Apply to it',
    ])
  })

  it('gives none once the user wrote again, or for an invalid call', () => {
    expect(latestFollowUps([answer('msg_1', ['Apply to it']), user('msg_2')])).toEqual([])
    expect(latestFollowUps([user('msg_1'), answer('msg_2', ['a', 'b', 'c', 'd'])])).toEqual([])
    expect(latestFollowUps([user('msg_1'), answer('msg_2', [])])).toEqual([])
    expect(latestFollowUps([])).toEqual([])
  })

  it('ignores the suggestions of an earlier answer', () => {
    const earlier = answer('msg_2', ['Apply to it'])
    const later: ChatMessage = {
      id: 'msg_4',
      role: 'assistant',
      parts: [{ type: 'text', id: 't', text: 'Done.', streaming: false }],
    }
    expect(latestFollowUps([user('msg_1'), earlier, user('msg_3'), later])).toEqual([])
  })
})
