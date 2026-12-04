import createClient from 'openapi-fetch'

import type { components, paths } from './schema'

export type Connection = { serverUrl: string; token: string }

export type ServerInfo = components['schemas']['ServerInfo']
export type ModelInfo = components['schemas']['Model.Info']
export type ModelRef = components['schemas']['Model.Ref']

/** opencode takes the pairing token as the password of HTTP Basic auth, with the user name `opencode`. */
export function authorizationHeader(token: string): string {
  return `Basic ${btoa(`opencode:${token}`)}`
}

export function createOpencodeClient(connection: Connection, fetchImpl?: typeof fetch) {
  return createClient<paths>({
    baseUrl: connection.serverUrl,
    headers: { Authorization: authorizationHeader(connection.token) },
    credentials: 'omit',
    fetch: fetchImpl,
  })
}

export type OpencodeClient = ReturnType<typeof createOpencodeClient>

export type OpencodeErrorCode =
  /** The token was revoked or never valid: the extension must pair again. */
  | 'unauthorized'
  /** The service is not running, or not at that address. */
  | 'unreachable'
  | 'unexpected-response'

export class OpencodeError extends Error {
  constructor(
    readonly code: OpencodeErrorCode,
    options?: ErrorOptions,
  ) {
    super(code, options)
    this.name = 'OpencodeError'
  }
}

export type FetchResult<T> = { data?: T; error?: unknown; response: Response }

export async function run<T>(request: () => Promise<FetchResult<T>>): Promise<FetchResult<T>> {
  let result: FetchResult<T>
  try {
    result = await request()
  } catch (error) {
    throw new OpencodeError('unreachable', { cause: error })
  }
  if (result.response.status === 401) throw new OpencodeError('unauthorized')
  return result
}

/** Runs an openapi-fetch request and turns its failures into an `OpencodeError`. */
export async function call<T>(request: () => Promise<FetchResult<T>>): Promise<T> {
  const result = await run(request)
  if (result.data === undefined)
    throw new OpencodeError('unexpected-response', { cause: result.error })
  return result.data
}

/** Like `call`, for a request whose success has no body. */
export async function send(request: () => Promise<FetchResult<unknown>>): Promise<void> {
  const result = await run(request)
  if (!result.response.ok) throw new OpencodeError('unexpected-response', { cause: result.error })
}

export function getServerInfo(client: OpencodeClient): Promise<ServerInfo> {
  return call(() => client.GET('/api/info'))
}

export type ChatModels = {
  /** Enabled chat models that can call tools: the panel's display tools and browse need tool calls. */
  models: ModelInfo[]
  /** The model opencode uses when a session names none, if it is among `models`. */
  defaultModel: ModelRef | null
}

export async function getChatModels(client: OpencodeClient): Promise<ChatModels> {
  const [list, fallback] = await Promise.all([
    call(() => client.GET('/api/model')),
    call(() => client.GET('/api/model/default')),
  ])
  const models = list.data.filter((model) => model.enabled && model.capabilities.tools)
  const byDefault = fallback.data
  const defaultModel =
    byDefault && models.some((model) => sameModel(model, byDefault))
      ? { providerID: byDefault.providerID, id: byDefault.id }
      : null
  return { models, defaultModel }
}

export function sameModel(
  a: Pick<ModelRef, 'providerID' | 'id'>,
  b: Pick<ModelRef, 'providerID' | 'id'>,
): boolean {
  return a.providerID === b.providerID && a.id === b.id
}
