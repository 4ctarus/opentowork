import { describe, expect, it } from 'vitest'

import { createOpencodeClient } from './client'
import {
  createSession,
  listSessions,
  loadChat,
  replyPermission,
  runCommand,
  updateSession,
} from './sessions'

const connection = { serverUrl: 'http://127.0.0.1:49374', token: 't0ken' }
const tokens = { input: 1, output: 2, reasoning: 0, cache: { read: 0, write: 0 } }

function service(answer: (request: Request, url: URL) => Response | Promise<Response>) {
  const seen: Request[] = []
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    seen.push(request.clone())
    return answer(request, new URL(request.url))
  }
  return { client: createOpencodeClient(connection, fetchImpl), seen }
}

describe('listSessions', () => {
  it("lists the workspace's conversations, newest first, without the sessions others started", async () => {
    const session = {
      id: 'ses_1',
      projectID: 'prj_1',
      title: 'QA Engineer · Acme',
      time: { created: 1, updated: 2 },
      cost: 0,
      tokens,
    }
    const { client, seen } = service(() => Response.json({ data: [session] }))
    await expect(listSessions(client, '/w')).resolves.toEqual([session])
    const url = new URL(seen[0]?.url ?? '')
    expect(seen[0]?.method).toBe('GET')
    expect(url.pathname).toBe('/api/session')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      directory: '/w',
      parentID: 'null',
      archived: 'false',
      order: 'desc',
      limit: '50',
    })
  })
})

describe('createSession', () => {
  it('creates the session in the workspace, with the opentowork agent and the chosen model', async () => {
    const { client, seen } = service(() => Response.json({ data: { id: 'ses_1' } }))
    const model = { providerID: 'anthropic', id: 'claude-sonnet-5-5' }
    await expect(createSession(client, { directory: '/w', model })).resolves.toBe('ses_1')
    expect(await seen[0]?.json()).toEqual({
      location: { directory: '/w' },
      agent: 'opentowork',
      model,
      title: 'opentowork',
    })
  })
})

describe('updateSession', () => {
  it('changes the title, and archives or restores the session', async () => {
    const { client, seen } = service(() => new Response(null, { status: 204 }))
    await updateSession(client, 'ses_1', { title: 'Divio, second round' })
    await updateSession(client, 'ses_1', { archived: true })
    await updateSession(client, 'ses_1', { archived: false })
    expect(seen.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
      ['PATCH', '/api/session/ses_1'],
      ['PATCH', '/api/session/ses_1'],
      ['PATCH', '/api/session/ses_1'],
    ])
    expect(await Promise.all(seen.map((request) => request.json()))).toEqual([
      { title: 'Divio, second round' },
      { archived: true },
      { archived: false },
    ])
  })
})

describe('runCommand', () => {
  it('runs a workspace command with its arguments', async () => {
    const { client, seen } = service(() => new Response(null, { status: 204 }))
    await runCommand(client, 'ses_1', 'analyze', 'applications/2026-12-04-acme')
    expect(new URL(seen[0]?.url ?? '').pathname).toBe('/api/session/ses_1/command')
    expect(await seen[0]?.json()).toEqual({ name: 'analyze', text: 'applications/2026-12-04-acme' })
  })
})

describe('loadChat', () => {
  it('reads the newest messages in order, and the pending permission requests', async () => {
    const { client, seen } = service((_request, url) =>
      url.pathname.endsWith('/permission')
        ? Response.json({
            data: [
              {
                id: 'per_1',
                sessionID: 'ses_1',
                action: 'browse_click',
                resources: ['*'],
                save: ['*'],
                metadata: { input: { tab: '7', ref: 'e4' } },
                source: { type: 'tool', messageID: 'msg_2', id: 'call_1' },
              },
            ],
          })
        : url.pathname.endsWith('/message')
          ? Response.json({
              data: [
                { id: 'msg_2', time: { created: 2 }, type: 'user', text: 'Second' },
                { id: 'msg_1', time: { created: 1 }, type: 'user', text: 'First' },
              ],
              cursor: {},
            })
          : Response.json({
              data: { id: 'ses_1', time: { created: 1, updated: 2 }, cost: 0, tokens },
            }),
    )
    const chat = await loadChat(client, 'ses_1')
    expect(chat?.messages.map((message) => message.id)).toEqual(['msg_1', 'msg_2'])
    expect(chat?.permissions).toEqual([
      {
        id: 'per_1',
        action: 'browse_click',
        resources: ['*'],
        input: { tab: '7', ref: 'e4' },
        callID: 'call_1',
      },
    ])
    expect(new URL(seen[1]?.url ?? '').search).toBe('?order=desc&limit=100')
  })

  it('returns null for a session opencode no longer has', async () => {
    const { client } = service(() =>
      Response.json(
        { _tag: 'SessionNotFoundError', sessionID: 'ses_1', message: 'Session not found' },
        { status: 404 },
      ),
    )
    await expect(loadChat(client, 'ses_1')).resolves.toBeNull()
  })
})

describe('replyPermission', () => {
  it('accepts the empty answer opencode gives', async () => {
    const { client, seen } = service(() => new Response(null, { status: 204 }))
    await expect(replyPermission(client, 'ses_1', 'per_1', 'reject')).resolves.toBeUndefined()
    expect(new URL(seen[0]?.url ?? '').pathname).toBe('/api/session/ses_1/permission/per_1/reply')
    expect(await seen[0]?.json()).toEqual({ decision: 'reject' })
  })
})
