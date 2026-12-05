import { describe, expect, it } from 'vitest'

import { createOpencodeClient } from '../opencode/client'
import { browseRequest } from './actions'
import { actionLogEntry, actionsPath, answerRequest, appendActionLog } from './log'

const directory = '/home/someone/opentowork'

/** Answers file reads and writes; a permission reply is recorded in `replies`, or fails with `replyStatus`. */
function fakeOpencode(files: Map<string, string>, replies: string[] = [], replyStatus = 204) {
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.pathname.includes('/permission/')) {
      if (replyStatus !== 204) return Response.json({ _tag: 'Error' }, { status: replyStatus })
      replies.push(`${url.pathname} ${await request.text()}`)
      return new Response(null, { status: 204 })
    }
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

const request = browseRequest(
  { id: 'per_1', action: 'browse_click', resources: ['*'], input: { tab: '7', ref: 'e4' } },
  [
    {
      id: 'msg_1',
      role: 'assistant',
      parts: [
        {
          type: 'tool',
          id: 'call_1',
          name: 'browse_snapshot',
          state: 'completed',
          input: { tab: '7' },
          output: '- button "Next" [ref=e4]',
        },
      ],
    },
  ],
)

describe('actionsPath', () => {
  it("logs a posting's actions in its folder, the general chat's at the top of the workspace", () => {
    expect(actionsPath('2026-12-04-acme-qa')).toBe('applications/2026-12-04-acme-qa/actions.jsonl')
    expect(actionsPath()).toBe('actions.jsonl')
  })
})

describe('actionLogEntry', () => {
  it('says what the action was on, and who decided', () => {
    if (!request) throw new Error('not a browse request')
    expect(
      actionLogEntry(request, {
        sessionID: 'ses_1',
        decision: 'allowed',
        at: new Date('2026-12-05T10:00:00Z'),
      }),
    ).toEqual({
      at: '2026-12-05T10:00:00.000Z',
      sessionID: 'ses_1',
      tool: 'click',
      target: 'button "Next" (e4)',
      url: undefined,
      reasons: [],
      decision: 'allowed',
      by: 'user',
      input: { tab: '7', ref: 'e4' },
    })
  })

  it('names the scope of the setting that allowed it', () => {
    if (!request) throw new Error('not a browse request')
    expect(
      actionLogEntry(request, {
        sessionID: 'ses_1',
        decision: 'allowed',
        at: new Date(),
        by: 'setting',
        rule: 'site',
      }),
    ).toMatchObject({ decision: 'allowed', by: 'setting', rule: 'site' })
  })
})

describe('answerRequest', () => {
  it("replies, then logs a browser action in the posting's folder", async () => {
    if (!request) throw new Error('not a browse request')
    const files = new Map<string, string>()
    const replies: string[] = []
    let replied = 0
    await answerRequest(fakeOpencode(files, replies), {
      directory,
      folder: '2026-12-04-acme-qa',
      sessionID: 'ses_1',
      request: { id: 'per_answered', action: 'browse_click', resources: ['*'] },
      decision: 'once',
      browse: request,
      by: 'setting',
      rule: 'application',
      onReplied: () => replied++,
    })
    expect(replies).toEqual([
      '/api/session/ses_1/permission/per_answered/reply {"decision":"once"}',
    ])
    expect(replied).toBe(1)
    const log = files.get(`${directory}/applications/2026-12-04-acme-qa/actions.jsonl`) ?? ''
    expect(JSON.parse(log)).toMatchObject({
      decision: 'allowed',
      by: 'setting',
      rule: 'application',
    })
  })

  it('logs nothing for a request it could not answer', async () => {
    if (!request) throw new Error('not a browse request')
    const files = new Map<string, string>()
    let replied = 0
    await expect(
      answerRequest(fakeOpencode(files, [], 500), {
        directory,
        sessionID: 'ses_1',
        request: { id: 'per_failed', action: 'browse_click', resources: ['*'] },
        decision: 'reject',
        browse: request,
        onReplied: () => replied++,
      }),
    ).rejects.toThrow('unexpected-response')
    expect(replied).toBe(0)
    expect(files.size).toBe(0)
  })
})

describe('appendActionLog', () => {
  it('adds each line after the others, even when two arrive at once', async () => {
    if (!request) throw new Error('not a browse request')
    const files = new Map([[`${directory}/actions.jsonl`, '{"tool":"press"}']])
    const client = fakeOpencode(files)
    const entry = (decision: 'allowed' | 'refused') =>
      actionLogEntry(request, { sessionID: 'ses_1', decision, at: new Date() })
    await Promise.all([
      appendActionLog(client, directory, 'actions.jsonl', entry('allowed')),
      appendActionLog(client, directory, 'actions.jsonl', entry('refused')),
    ])
    const lines = (files.get(`${directory}/actions.jsonl`) ?? '').split('\n')
    expect(lines.at(-1)).toBe('')
    expect(
      lines.slice(0, -1).map((line) => (JSON.parse(line) as { decision?: string }).decision),
    ).toEqual([undefined, 'allowed', 'refused'])
  })
})
