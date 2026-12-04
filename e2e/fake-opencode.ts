import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export type FakeOpencode = {
  url: string
  /** A fresh one-time pairing link, as `opencode pair` prints it. */
  pairingLink: () => string
  /** Every request the service received, with its Origin header. */
  requests: { method: string; path: string; origin: string | undefined }[]
  /** Makes every token issued so far invalid, as revoking the pairing does. */
  revokeTokens: () => void
  close: () => Promise<void>
}

const MODEL_DEFAULTS = {
  capabilities: { tools: true, input: ['text'], output: ['text'] },
  variants: [],
  time: { released: 0 },
  cost: [],
  status: 'active',
  enabled: true,
  limit: { context: 200_000, output: 32_000 },
}

const MODELS = [
  {
    id: 'claude-sonnet-5-5',
    modelID: 'claude-sonnet-5-5',
    providerID: 'anthropic',
    name: 'Claude Sonnet 5.5',
  },
  { id: 'gpt-6', modelID: 'gpt-6', providerID: 'openai', name: 'GPT-6' },
  {
    id: 'qwen-small',
    modelID: 'qwen-small',
    providerID: 'ollama',
    name: 'Qwen small',
    tools: false,
  },
].map(({ tools = true, ...model }) => ({
  ...MODEL_DEFAULTS,
  ...model,
  capabilities: { ...MODEL_DEFAULTS.capabilities, tools },
}))

const location = { directory: '/home/someone' }

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(body))
}

/**
 * A stand-in for opencode's local service with the few routes the panel uses. Like the real one (2.3.2), it answers
 * CORS preflights without Access-Control-Allow-Origin, so a page would be blocked: only the extension's host
 * permission lets its requests through.
 */
export async function startFakeOpencode(): Promise<FakeOpencode> {
  const codes = new Set<string>()
  const tokens = new Set<string>()
  const requests: FakeOpencode['requests'] = []

  function authorized(request: IncomingMessage): boolean {
    const header = request.headers.authorization ?? ''
    if (!header.startsWith('Basic ')) return false
    const [user, token] = Buffer.from(header.slice('Basic '.length), 'base64').toString().split(':')
    return user === 'opencode' && token !== undefined && tokens.has(token)
  }

  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname
    requests.push({ method: request.method ?? 'GET', path, origin: request.headers.origin })

    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'access-control-allow-methods': 'GET, HEAD, PUT, PATCH, POST, DELETE',
        'access-control-allow-headers': 'authorization',
      })
      response.end()
      return
    }

    const connect = /^\/auth\/connect\/([^/]+)$/.exec(path)
    if (connect?.[1]) {
      const code = connect[1]
      if (!codes.delete(code) || !request.headers.accept?.includes('application/json')) {
        json(response, 401, { _tag: 'UnauthorizedError', message: 'Invalid pairing code' })
        return
      }
      const token = randomBytes(27).toString('base64url')
      tokens.add(token)
      json(response, 200, { token })
      return
    }

    if (!authorized(request)) {
      json(response, 401, { _tag: 'UnauthorizedError', message: 'Unauthorized' })
      return
    }
    if (path === '/api/info') {
      json(response, 200, { version: '2.3.2', pid: 1, urls: [], paths: { tmp: '/tmp' } })
    } else if (path === '/api/model') {
      json(response, 200, { location, data: MODELS })
    } else if (path === '/api/model/default') {
      json(response, 200, { location, data: MODELS[0] })
    } else {
      json(response, 404, { _tag: 'NotFound', message: path })
    }
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  return {
    url,
    requests,
    pairingLink: () => {
      const code = randomBytes(9).toString('base64url')
      codes.add(code)
      return `${url}/auth/connect/${code}`
    },
    revokeTokens: () => tokens.clear(),
    close: () =>
      new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  }
}
