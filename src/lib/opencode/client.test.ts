import { describe, expect, it } from 'vitest'

import type { ModelInfo } from './client'
import { authorizationHeader, createOpencodeClient, getChatModels, getServerInfo } from './client'

const connection = { serverUrl: 'http://127.0.0.1:49374', token: 't0ken' }

function model(providerID: string, id: string, overrides: Partial<ModelInfo> = {}): ModelInfo {
  return {
    id,
    modelID: id,
    providerID,
    name: id,
    capabilities: { tools: true, input: ['text'], output: ['text'] },
    variants: [],
    time: { released: 0 },
    cost: [],
    status: 'active',
    enabled: true,
    limit: { context: 200_000, output: 32_000 },
    ...overrides,
  }
}

/** A fetch that answers each path with the given JSON body, and 404 elsewhere. */
function fakeService(routes: Record<string, unknown>, seen: Request[] = []): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init)
    seen.push(request)
    const path = new URL(request.url).pathname
    return path in routes ? Response.json(routes[path]) : new Response(null, { status: 404 })
  }
}

const location = { directory: '/home/someone' }

describe('createOpencodeClient', () => {
  it('sends the token as the password of the user opencode', async () => {
    const seen: Request[] = []
    const client = createOpencodeClient(
      connection,
      fakeService(
        { '/api/info': { version: '2.3.2', pid: 1, urls: [], paths: { tmp: '/tmp' } } },
        seen,
      ),
    )
    await expect(getServerInfo(client)).resolves.toMatchObject({ version: '2.3.2' })
    expect(seen[0]?.headers.get('authorization')).toBe(authorizationHeader('t0ken'))
    expect(atob(authorizationHeader('t0ken').slice('Basic '.length))).toBe('opencode:t0ken')
  })

  it('reports a revoked token', async () => {
    const client = createOpencodeClient(connection, async () =>
      Response.json({ _tag: 'UnauthorizedError', message: 'no' }, { status: 401 }),
    )
    await expect(getServerInfo(client)).rejects.toMatchObject({ code: 'unauthorized' })
  })

  it('reports a service that does not answer', async () => {
    const client = createOpencodeClient(connection, async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(getServerInfo(client)).rejects.toMatchObject({ code: 'unreachable' })
  })
})

describe('getChatModels', () => {
  it('keeps the enabled models that can call tools, and the default when it is one of them', async () => {
    const client = createOpencodeClient(
      connection,
      fakeService({
        '/api/model': {
          location,
          data: [
            model('anthropic', 'claude-sonnet-5-5'),
            model('ollama', 'tiny', {
              capabilities: { tools: false, input: ['text'], output: ['text'] },
            }),
            model('openai', 'old', { enabled: false }),
            model('openrouter', 'mistral/large'),
          ],
        },
        '/api/model/default': { location, data: model('openrouter', 'mistral/large') },
      }),
    )
    const { models, defaultModel } = await getChatModels(client)
    expect(models.map((m) => `${m.providerID}/${m.id}`)).toEqual([
      'anthropic/claude-sonnet-5-5',
      'openrouter/mistral/large',
    ])
    expect(defaultModel).toEqual({ providerID: 'openrouter', id: 'mistral/large' })
  })

  it('has no default when opencode has none, or when it cannot call tools', async () => {
    const tools = { tools: false, input: ['text'], output: ['text'] }
    const withoutTools = createOpencodeClient(
      connection,
      fakeService({
        '/api/model': { location, data: [model('a', 'b')] },
        '/api/model/default': { location, data: model('ollama', 'tiny', { capabilities: tools }) },
      }),
    )
    await expect(getChatModels(withoutTools)).resolves.toMatchObject({ defaultModel: null })
    const withoutDefault = createOpencodeClient(
      connection,
      fakeService({
        '/api/model': { location, data: [] },
        '/api/model/default': { location, data: null },
      }),
    )
    await expect(getChatModels(withoutDefault)).resolves.toEqual({ models: [], defaultModel: null })
  })
})
