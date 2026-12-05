import { type ChatState, chatFromHistory, type HistoryItem, permissionRequest } from '../chat/state'
import { AGENT_ID, type CommandName } from '../workspace/templates'
import { call, type ModelRef, OpencodeError, type OpencodeClient, send } from './client'
import type { paths } from './schema'

/** How many messages the panel shows when it reopens a chat. */
const HISTORY_LIMIT = 100

export const DEFAULT_SESSION_TITLE = 'opentowork'

/** How many conversations the history lists. */
const SESSION_LIMIT = 50

export type SessionInfo =
  paths['/api/session']['get']['responses'][200]['content']['application/json']['data'][number]

/** The workspace's conversations, newest first: its sessions that no other session started. */
export async function listSessions(
  client: OpencodeClient,
  directory: string,
): Promise<SessionInfo[]> {
  const { data } = await call(() =>
    client.GET('/api/session', {
      params: {
        query: {
          directory,
          parentID: 'null',
          archived: 'false',
          order: 'desc',
          limit: String(SESSION_LIMIT),
        },
      },
    }),
  )
  return data
}

export async function createSession(
  client: OpencodeClient,
  {
    directory,
    model,
    title = DEFAULT_SESSION_TITLE,
  }: { directory: string; model: ModelRef | null; title?: string },
): Promise<string> {
  const { data } = await call(() =>
    client.POST('/api/session', {
      body: { location: { directory }, agent: AGENT_ID, model, title },
    }),
  )
  return data.id
}

/** Runs a command of the workspace (`COMMANDS`) in a session; `text` fills the template's `$ARGUMENTS`. */
export function runCommand(
  client: OpencodeClient,
  sessionID: string,
  name: CommandName,
  text: string,
): Promise<void> {
  return send(() =>
    client.POST('/api/session/{sessionID}/command', {
      params: { path: { sessionID } },
      body: { name, text },
    }),
  )
}

export async function sendPrompt(
  client: OpencodeClient,
  sessionID: string,
  text: string,
): Promise<void> {
  await call(() =>
    client.POST('/api/session/{sessionID}/prompt', {
      params: { path: { sessionID } },
      body: { text },
    }),
  )
}

/** Renames a session, or archives it or brings it back: opencode keeps an archived session out of the list. */
export function updateSession(
  client: OpencodeClient,
  sessionID: string,
  body: { title?: string; archived?: boolean },
): Promise<void> {
  return send(() =>
    client.PATCH('/api/session/{sessionID}', { params: { path: { sessionID } }, body }),
  )
}

export async function interruptSession(client: OpencodeClient, sessionID: string): Promise<void> {
  await call(() =>
    client.POST('/api/session/{sessionID}/interrupt', { params: { path: { sessionID } } }),
  )
}

export function replyPermission(
  client: OpencodeClient,
  sessionID: string,
  requestID: string,
  decision: 'once' | 'reject',
): Promise<void> {
  return send(() =>
    client.POST('/api/session/{sessionID}/permission/{requestID}/reply', {
      params: { path: { sessionID, requestID } },
      body: { decision },
    }),
  )
}

/** The chat of a session as opencode stored it, or null when the session no longer exists. */
export async function loadChat(
  client: OpencodeClient,
  sessionID: string,
): Promise<ChatState | null> {
  const params = { path: { sessionID } }
  let session
  try {
    session = await call(() => client.GET('/api/session/{sessionID}', { params }))
  } catch (error) {
    if (
      error instanceof OpencodeError &&
      error.code === 'unexpected-response' &&
      isNotFound(error.cause)
    )
      return null
    throw error
  }
  const [history, permissions] = await Promise.all([
    call(() =>
      client.GET('/api/session/{sessionID}/message', {
        params: { ...params, query: { order: 'desc', limit: String(HISTORY_LIMIT) } },
      }),
    ),
    call(() => client.GET('/api/session/{sessionID}/permission', { params })),
  ])
  // openapi-fetch types empty `metadata` objects as `{}`, the schema as `Record<string, never>`: the same JSON.
  const chat = chatFromHistory(sessionID, history.data.toReversed() as HistoryItem[], session.data)
  // Pending requests are not in the history.
  return {
    ...chat,
    permissions: permissions.data.map(permissionRequest),
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    '_tag' in error &&
    error._tag === 'SessionNotFoundError'
  )
}
