import type { components, paths } from '../opencode/schema'

type Schemas = components['schemas']

export type ToolState = 'pending' | 'running' | 'completed' | 'error'

export type ChatPart =
  | { type: 'text'; id: string; text: string; streaming: boolean }
  | { type: 'reasoning'; id: string; text: string; streaming: boolean }
  | {
      type: 'tool'
      /** The call's id, as the model gave it. */
      id: string
      name: string
      state: ToolState
      input?: unknown
      output?: string
      error?: string
    }

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  parts: ChatPart[]
}

export interface PermissionRequest {
  id: string
  action: string
  resources: string[]
  /** What the tool that asks was called with: browse's `tab`, `ref`, `files`… */
  input?: unknown
  /** The id of the tool call that asks. */
  callID?: string
}

/** A request as opencode gives it, in `permission.asked` and `GET /api/session/{id}/permission`. */
export function permissionRequest(request: {
  id: string
  action: string
  resources: string[]
  metadata?: object
  source?: { id: string }
}): PermissionRequest {
  const { id, action, resources, metadata, source } = request
  const input = metadata && 'input' in metadata ? metadata.input : undefined
  return {
    id,
    action,
    resources,
    ...(input === undefined ? {} : { input }),
    ...(source ? { callID: source.id } : {}),
  }
}

export interface ChatState {
  sessionID: string
  messages: ChatMessage[]
  running: boolean
  /** How the last turn ended, when it did not succeed. */
  outcome?: { type: 'failed'; message: string } | { type: 'interrupted' }
  permissions: PermissionRequest[]
  usage?: { cost: number; tokens: Schemas['TokenUsage.Info'] }
}

/** The event types the chat reads. */
export const CHAT_EVENT_TYPES = [
  'session.inbox.enqueued',
  'session.execution.started',
  'session.execution.succeeded',
  'session.execution.failed',
  'session.execution.interrupted',
  'session.step.started',
  'session.text.started',
  'session.text.delta',
  'session.text.ended',
  'session.reasoning.started',
  'session.reasoning.delta',
  'session.reasoning.ended',
  'session.tool.input.started',
  'session.tool.called',
  'session.tool.success',
  'session.tool.failed',
  'session.usage.updated',
  'permission.asked',
  'permission.replied',
] as const

type ChatEventType = (typeof CHAT_EVENT_TYPES)[number]
type EventData<T extends ChatEventType> = Schemas[T]['data']

export function emptyChat(sessionID: string): ChatState {
  return { sessionID, messages: [], running: false, permissions: [] }
}

/** An item of `GET /api/session/{id}/message`. */
export type HistoryItem =
  paths['/api/session/{sessionID}/message']['get']['responses'][200]['content']['application/json']['data'][number]

/** The chat as opencode stored it: `items` from `GET /api/session/{id}/message`, oldest first. */
export function chatFromHistory(
  sessionID: string,
  items: readonly HistoryItem[],
  session: Pick<Schemas['Session.Info'], 'time' | 'outcome' | 'cost' | 'tokens'>,
): ChatState {
  const messages: ChatMessage[] = []
  for (const item of items) {
    if (item.type === 'user') {
      messages.push({ id: item.id, role: 'user', parts: [textPart(`${item.id}:text`, item.text)] })
    } else if (item.type === 'assistant') {
      messages.push({
        id: item.id,
        role: 'assistant',
        parts: partsFromHistory(item.id, item.content),
      })
    }
  }
  const { busy, idle } = session.time
  const running = busy !== undefined && (idle === undefined || busy > idle)
  return {
    sessionID,
    messages,
    running,
    outcome: running || session.outcome !== 'interrupted' ? undefined : { type: 'interrupted' },
    permissions: [],
    usage: { cost: session.cost, tokens: session.tokens },
  }
}

type AssistantContent = Extract<HistoryItem, { type: 'assistant' }>['content'][number]

/**
 * Gives each part the id the event stream gives it: `<message>:<text|reasoning>:<ordinal>`, the ordinal counting the
 * parts of that kind in the message, or the call id for a tool.
 */
function partsFromHistory(messageID: string, content: readonly AssistantContent[]): ChatPart[] {
  const ordinals = { text: 0, reasoning: 0 }
  return content.flatMap((item): ChatPart[] => {
    switch (item.type) {
      case 'text':
      case 'reasoning':
        return [
          {
            type: item.type,
            id: `${messageID}:${item.type}:${ordinals[item.type]++}`,
            text: item.text,
            streaming: false,
          },
        ]
      case 'tool': {
        const { state } = item
        return [
          {
            type: 'tool',
            id: item.id,
            name: item.name,
            state:
              state.status === 'completed'
                ? 'completed'
                : state.status === 'error'
                  ? 'error'
                  : 'running',
            input: 'input' in state ? state.input : undefined,
            output: 'content' in state ? contentText(state.content) : undefined,
            error: state.status === 'error' ? state.error.message : undefined,
          },
        ]
      }
      default:
        return []
    }
  })
}

function textPart(id: string, text: string): ChatPart {
  return { type: 'text', id, text, streaming: false }
}

function contentText(
  content: readonly { type: string; text?: string }[] | undefined,
): string | undefined {
  const text = content
    ?.flatMap((item) => (item.type === 'text' && item.text !== undefined ? [item.text] : []))
    .join('\n')
  return text || undefined
}

/** Applies an event of the stream. Events of other sessions leave the state as it is. */
export function applyEvent(state: ChatState, event: { type: string; data: unknown }): ChatState {
  if (!isChatEvent(event) || !isObject(event.data)) return state
  const data = event.data as { sessionID?: string }
  if (data.sessionID !== state.sessionID) return state

  switch (event.type) {
    case 'session.inbox.enqueued': {
      const { inboxID, item } = event.data as EventData<'session.inbox.enqueued'>
      if (item.type !== 'user' || state.messages.some((message) => message.id === inboxID))
        return state
      return {
        ...state,
        messages: [
          ...state.messages,
          { id: inboxID, role: 'user', parts: [textPart(`${inboxID}:text`, item.payload.text)] },
        ],
      }
    }
    case 'session.execution.started':
      return { ...state, running: true, outcome: undefined }
    case 'session.execution.succeeded':
      return endTurn(state, undefined)
    case 'session.execution.failed': {
      const { error } = event.data as EventData<'session.execution.failed'>
      return endTurn(state, { type: 'failed', message: error.message })
    }
    case 'session.execution.interrupted':
      return endTurn(state, { type: 'interrupted' })
    case 'session.step.started': {
      const { assistantMessageID } = event.data as EventData<'session.step.started'>
      return withAssistant(state, assistantMessageID, (parts) => parts)
    }
    case 'session.text.started':
    case 'session.reasoning.started': {
      const { assistantMessageID, ordinal } = event.data as EventData<'session.text.started'>
      const kind = event.type === 'session.text.started' ? 'text' : 'reasoning'
      const id = `${assistantMessageID}:${kind}:${ordinal}`
      return withAssistant(state, assistantMessageID, (parts) =>
        parts.some((part) => part.id === id)
          ? parts
          : [...parts, { type: kind, id, text: '', streaming: true }],
      )
    }
    case 'session.text.delta':
    case 'session.reasoning.delta': {
      const { assistantMessageID, ordinal, delta } = event.data as EventData<'session.text.delta'>
      const kind = event.type === 'session.text.delta' ? 'text' : 'reasoning'
      const id = `${assistantMessageID}:${kind}:${ordinal}`
      return withAssistant(state, assistantMessageID, (parts) => {
        const part = parts.find((candidate) => candidate.id === id)
        if (!part) return [...parts, { type: kind, id, text: delta, streaming: true }]
        if (part.type === 'tool' || !part.streaming) return parts
        return replace(parts, id, { ...part, text: part.text + delta })
      })
    }
    case 'session.text.ended':
    case 'session.reasoning.ended': {
      const { assistantMessageID, ordinal, text } = event.data as EventData<'session.text.ended'>
      const kind = event.type === 'session.text.ended' ? 'text' : 'reasoning'
      const id = `${assistantMessageID}:${kind}:${ordinal}`
      return withAssistant(state, assistantMessageID, (parts) =>
        parts.some((part) => part.id === id)
          ? replace(parts, id, { type: kind, id, text, streaming: false })
          : [...parts, { type: kind, id, text, streaming: false }],
      )
    }
    case 'session.tool.input.started': {
      const { assistantMessageID, id, name } = event.data as EventData<'session.tool.input.started'>
      return withAssistant(state, assistantMessageID, (parts) =>
        parts.some((part) => part.id === id)
          ? parts
          : [...parts, { type: 'tool', id, name, state: 'pending' }],
      )
    }
    case 'session.tool.called': {
      const { assistantMessageID, id, input } = event.data as EventData<'session.tool.called'>
      return updateTool(state, assistantMessageID, id, { state: 'running', input })
    }
    case 'session.tool.success': {
      const { assistantMessageID, id, content } = event.data as EventData<'session.tool.success'>
      return updateTool(state, assistantMessageID, id, {
        state: 'completed',
        output: contentText(content),
      })
    }
    case 'session.tool.failed': {
      const { assistantMessageID, id, error } = event.data as EventData<'session.tool.failed'>
      return updateTool(state, assistantMessageID, id, { state: 'error', error: error.message })
    }
    case 'session.usage.updated': {
      const { cost, tokens } = event.data as EventData<'session.usage.updated'>
      return { ...state, usage: { cost, tokens } }
    }
    case 'permission.asked': {
      const data = event.data as EventData<'permission.asked'>
      if (state.permissions.some((request) => request.id === data.id)) return state
      return { ...state, permissions: [...state.permissions, permissionRequest(data)] }
    }
    case 'permission.replied': {
      const { requestID } = event.data as EventData<'permission.replied'>
      return {
        ...state,
        permissions: state.permissions.filter((request) => request.id !== requestID),
      }
    }
  }
}

function isChatEvent(event: { type: string }): event is { type: ChatEventType; data: unknown } {
  return (CHAT_EVENT_TYPES as readonly string[]).includes(event.type)
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

function endTurn(state: ChatState, outcome: ChatState['outcome']): ChatState {
  return {
    ...state,
    running: false,
    outcome,
    // A permission request does not outlive the turn that asked it.
    permissions: [],
    messages: state.messages.map((message) => ({
      ...message,
      parts: message.parts.map((part) =>
        part.type !== 'tool' && part.streaming
          ? { ...part, streaming: false }
          : part.type === 'tool' &&
              (part.state === 'pending' || part.state === 'running') &&
              outcome
            ? { ...part, state: 'error' as const }
            : part,
      ),
    })),
  }
}

function withAssistant(
  state: ChatState,
  id: string,
  update: (parts: ChatPart[]) => ChatPart[],
): ChatState {
  const index = state.messages.findIndex((message) => message.id === id)
  if (index === -1)
    return { ...state, messages: [...state.messages, { id, role: 'assistant', parts: update([]) }] }
  const message = state.messages[index] as ChatMessage
  const parts = update(message.parts)
  if (parts === message.parts) return state
  return { ...state, messages: state.messages.with(index, { ...message, parts }) }
}

function updateTool(
  state: ChatState,
  messageID: string,
  id: string,
  changes: Partial<Extract<ChatPart, { type: 'tool' }>>,
): ChatState {
  return withAssistant(state, messageID, (parts) => {
    const part = parts.find((candidate) => candidate.id === id)
    if (part?.type === 'tool') return replace(parts, id, { ...part, ...changes })
    return [...parts, { type: 'tool', id, name: '', state: 'pending', ...changes }]
  })
}

function replace(parts: ChatPart[], id: string, part: ChatPart): ChatPart[] {
  return parts.map((candidate) => (candidate.id === id ? part : candidate))
}
