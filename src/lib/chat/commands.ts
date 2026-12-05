import { type CommandName, COMMANDS } from '../workspace/templates'
import type { ChatMessage } from './state'

/** The command a user message ran, from the first line of its expanded template: `/<name> <arguments>`. */
export function commandOfMessage(text: string): { name: CommandName; arguments: string } | null {
  const match = /^\/([a-z][a-z-]*)(?: (.*))?(?:\n|$)/.exec(text)
  if (!match || !Object.hasOwn(COMMANDS, match[1] as string)) return null
  return { name: match[1] as CommandName, arguments: match[2]?.trim() ?? '' }
}

export function commandOfChatMessage(
  message: ChatMessage,
): { name: CommandName; arguments: string } | null {
  if (message.role !== 'user') return null
  return commandOfMessage(
    message.parts.map((part) => (part.type === 'text' ? part.text : '')).join(''),
  )
}
