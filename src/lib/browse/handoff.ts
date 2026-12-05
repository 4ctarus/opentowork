import type { ChatMessage, ChatPart, ChatState } from '../chat/state'
import { browseCalls, browseTool, isObject, outputJson, tabOf, urlOf } from './actions'

type ToolPart = Extract<ChatPart, { type: 'tool' }>

/** How a handoff ended, as browse returns it. */
export type HandoffOutcome = 'continued' | 'timeout' | 'closed' | 'cancelled'

const OUTCOMES: readonly HandoffOutcome[] = ['continued', 'timeout', 'closed', 'cancelled']

/** A `browse_handoff` call: the agent waits for the user to act in a tab, then click Continue on browse's card there. */
export interface Handoff {
  /** The call's id. */
  id: string
  /** What the agent asks the user to do, as it wrote it. */
  message: string
  /** The tab's id in the browser, when the chat shows it: browse's numeric tab ids are the browser's. */
  tabId?: number
  /** The page the tab last showed, as browse reported it. */
  url?: string
}

export function isHandoff(part: ChatPart): boolean {
  return part.type === 'tool' && browseTool(part.name) === 'handoff'
}

/** A tab's id in the browser: as the agent gave it, or for a name it chose, from browse's results in that tab. */
function browserTabId(calls: readonly ToolPart[], tab: string | undefined): number | undefined {
  if (tab === undefined) return undefined
  if (/^\d+$/.test(tab)) return Number.isSafeInteger(Number(tab)) ? Number(tab) : undefined
  for (const call of calls) {
    const id = tabOf(call) === tab ? outputJson(call)?.tab : undefined
    if (typeof id === 'number' && Number.isSafeInteger(id)) return id
  }
  return undefined
}

/** The handoffs that wait on the user: the calls still running. */
export function waitingHandoffs(messages: readonly ChatMessage[]): Handoff[] {
  const calls = browseCalls(messages)
  return messages
    .flatMap((message) => message.parts)
    .filter(
      (part): part is ToolPart =>
        part.type === 'tool' &&
        isHandoff(part) &&
        (part.state === 'pending' || part.state === 'running'),
    )
    .map((part) => {
      const tab = tabOf(part)
      const input = isObject(part.input) ? part.input : {}
      return {
        id: part.id,
        message: typeof input.message === 'string' ? input.message : '',
        tabId: browserTabId(calls, tab),
        url: urlOf(calls, tab),
      }
    })
}

/** Whether the agent waits on the user: a request to answer, or a handoff in a tab while the chat runs. */
export function waitsOnUser(chat: ChatState | undefined): boolean {
  if (!chat) return false
  return chat.permissions.length > 0 || (chat.running && waitingHandoffs(chat.messages).length > 0)
}

/** How a completed handoff ended; undefined for a result browse did not give. */
export function handoffOutcome(part: ToolPart): HandoffOutcome | undefined {
  const outcome = outputJson(part)?.outcome
  return OUTCOMES.find((option) => option === outcome)
}
