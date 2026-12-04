import { describe, expect, it } from 'vitest'

import { authorizationHeader } from './client'
import { type OpencodeEvent, readEvents } from './events'

const connection = { serverUrl: 'http://127.0.0.1:49374', token: 't0ken' }

function stream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

describe('readEvents', () => {
  it('asks for the given types with the token, and parses events split across chunks', async () => {
    const seen: Request[] = []
    const events: OpencodeEvent[] = []
    await readEvents(connection, {
      types: ['session.text.delta', 'permission.asked'],
      signal: new AbortController().signal,
      onEvent: (event) => events.push(event),
      fetchImpl: async (input, init) => {
        seen.push(new Request(input, init))
        return new Response(
          stream([
            'data: {"id":"evt_1","type":"server.connected","data":{}}\n\n: heartbeat\n\n',
            'data: {"id":"evt_2","type":"session.text.delta",',
            '"data":{"sessionID":"ses_1","delta":"Hel"}}\n\ndata: not json\n\n',
          ]),
          { headers: { 'Content-Type': 'text/event-stream' } },
        )
      },
    })
    expect(new URL(seen[0]?.url ?? '').search).toBe(
      '?types=session.text.delta&types=permission.asked',
    )
    expect(seen[0]?.headers.get('authorization')).toBe(authorizationHeader('t0ken'))
    expect(events).toEqual([
      { type: 'server.connected', data: {} },
      { type: 'session.text.delta', data: { sessionID: 'ses_1', delta: 'Hel' } },
    ])
  })

  it('reports a revoked token', async () => {
    const reading = readEvents(connection, {
      types: [],
      signal: new AbortController().signal,
      onEvent: () => {},
      fetchImpl: async () => new Response(null, { status: 401 }),
    })
    await expect(reading).rejects.toMatchObject({ code: 'unauthorized' })
  })

  it('reports a service that does not answer, but not an abort', async () => {
    const fail: typeof fetch = async (_input, init) => {
      if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      throw new TypeError('Failed to fetch')
    }
    const options = { types: [], onEvent: () => {}, fetchImpl: fail }
    await expect(
      readEvents(connection, { ...options, signal: new AbortController().signal }),
    ).rejects.toMatchObject({
      code: 'unreachable',
    })
    await expect(
      readEvents(connection, { ...options, signal: AbortSignal.abort() }),
    ).resolves.toBeUndefined()
  })
})
