import type { OpencodeEvent } from '../opencode/events'
import { applyEvent, type ChatState } from './state'

/** The chats the panel holds, by session: the one shown, and those still running in the background. */
export type Chats = Readonly<Record<string, ChatState>>

export type ChatsAction =
  /** A session's chat, read from its history or just created. */
  | { type: 'set'; chat: ChatState }
  /** Forget every chat: the event stream reopened, and each chat is read again from its history when shown. */
  | { type: 'clear' }
  | { type: 'event'; event: OpencodeEvent }
  /** The panel answered a request: its card goes before opencode says so. */
  | { type: 'answered'; sessionID: string; requestID: string }

export function chatsReducer(chats: Chats, action: ChatsAction): Chats {
  switch (action.type) {
    case 'set':
      return { ...chats, [action.chat.sessionID]: action.chat }
    case 'clear':
      return {}
    case 'answered': {
      const chat = chats[action.sessionID]
      if (!chat) return chats
      const permissions = chat.permissions.filter((request) => request.id !== action.requestID)
      return { ...chats, [action.sessionID]: { ...chat, permissions } }
    }
    case 'event': {
      const { data } = action.event
      const sessionID =
        typeof data === 'object' && data !== null && 'sessionID' in data
          ? data.sessionID
          : undefined
      if (typeof sessionID !== 'string') return chats
      const chat = chats[sessionID]
      if (!chat) return chats
      const next = applyEvent(chat, action.event)
      return next === chat ? chats : { ...chats, [sessionID]: next }
    }
  }
}
