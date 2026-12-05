import type { QueryKey } from '@tanstack/react-query'

import type { ApplicationRecord } from './applications'
import { commandOfChatMessage } from './chat/commands'
import type { ChatState } from './chat/state'
import { type DisplayToolName, findDisplayTool } from './display-tools'
import { DEFAULT_SESSION_TITLE, type SessionInfo } from './opencode/sessions'
import type { WorkspaceEntry } from './workspace/files'
import {
  ACTIONS_FILE,
  AGENT_ID,
  ANALYSIS_FILE,
  applicationPath,
  BASE_CV,
  BASE_CV_HISTORY,
  baseCvReplacedAt,
  type CommandName,
  CRITERIA,
  isBaseCvSource,
  JOB_FILE,
  JOB_TEXT_FILE,
  PROFILE,
} from './workspace/templates'

/** A posting's conversation, or a general chat. */
export interface HistoryEntry {
  sessionID: string
  application?: ApplicationRecord
  /** The session's title, unless it is the panel's default. */
  title?: string
  /** When the conversation last changed, in milliseconds. */
  updated: number
}

/** The panel's sessions, in the order opencode gave them. */
export function historyEntries(
  sessions: readonly SessionInfo[],
  applications: readonly ApplicationRecord[],
): HistoryEntry[] {
  return sessions
    .filter((session) => session.agent === AGENT_ID)
    .map((session) => ({
      sessionID: session.id,
      application: applications.find((record) => record.sessionID === session.id),
      title: session.title && session.title !== DEFAULT_SESSION_TITLE ? session.title : undefined,
      updated: session.time.updated,
    }))
}

export type DocumentKind =
  | 'posting'
  | 'posting-details'
  | 'analysis'
  | 'actions'
  | 'base-cv'
  | 'imported-cv'
  | 'criteria'
  | 'previous-cv'
  | 'file'

/** A file of the workspace that a conversation produced or uses. */
export type ConversationDocument = {
  /** Relative to the workspace, with `/`. */
  path: string
  /** The file's name, which its download keeps. */
  name: string
} & (
  | { kind: Exclude<DocumentKind, 'previous-cv'> }
  | { kind: 'previous-cv'; /** When the base CV was replaced. */ replacedAt: Date }
)

/** Without a conversation, the prefix that covers every conversation's documents. */
export function documentsKey(
  queryKey: QueryKey,
  conversation?: { directory: string; folder: string | null },
): QueryKey {
  return conversation
    ? [...queryKey, 'documents', conversation.directory, conversation.folder]
    : [...queryKey, 'documents']
}

type ListFolder = (path: string) => Promise<WorkspaceEntry[] | null>

/** How deep the documents of a posting are looked for in its folder's subfolders. */
const MAX_DEPTH = 2

/**
 * A posting's documents are the files of its folder; the general chat's are the base CV, the CV file it came from,
 * the base CVs it replaced and the search criteria.
 */
export async function conversationDocuments(
  list: ListFolder,
  application?: Pick<ApplicationRecord, 'folder'>,
): Promise<ConversationDocument[]> {
  if (application) {
    const files = await listFiles(list, applicationPath(application.folder), MAX_DEPTH)
    return files.map(applicationDocument).toSorted(byKindThenName)
  }
  const [profile, history] = await Promise.all([list(PROFILE), list(BASE_CV_HISTORY)])
  return [...(profile ?? []), ...(history ?? [])]
    .filter((entry) => entry.type === 'file')
    .flatMap((entry) => profileDocument(entry.path) ?? [])
    .toSorted(byKindThenName)
}

async function listFiles(list: ListFolder, folder: string, depth: number): Promise<string[]> {
  const entries = (await list(folder)) ?? []
  const nested = await Promise.all(
    entries
      .filter((entry) => entry.type === 'directory' && depth > 0)
      .map((entry) => listFiles(list, entry.path.replace(/\/$/, ''), depth - 1)),
  )
  return [
    ...entries.filter((entry) => entry.type === 'file').map((entry) => entry.path),
    ...nested.flat(),
  ]
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** The files the panel writes into a posting's folder. */
const FILE_KINDS: Partial<Record<string, 'posting' | 'posting-details' | 'analysis' | 'actions'>> =
  {
    [JOB_TEXT_FILE]: 'posting',
    [JOB_FILE]: 'posting-details',
    [ANALYSIS_FILE]: 'analysis',
    [ACTIONS_FILE]: 'actions',
  }

function applicationDocument(path: string): ConversationDocument {
  const name = fileName(path)
  return { path, name, kind: FILE_KINDS[name] ?? 'file' }
}

function profileDocument(path: string): ConversationDocument | undefined {
  const name = fileName(path)
  if (path === BASE_CV) return { path, name, kind: 'base-cv' }
  if (path === CRITERIA) return { path, name, kind: 'criteria' }
  if (isBaseCvSource(path)) return { path, name, kind: 'imported-cv' }
  const replacedAt = baseCvReplacedAt(path)
  return replacedAt ? { path, name, kind: 'previous-cv', replacedAt } : undefined
}

const KIND_ORDER: DocumentKind[] = [
  'posting',
  'posting-details',
  'analysis',
  'actions',
  'base-cv',
  'imported-cv',
  'criteria',
  'file',
  'previous-cv',
]

function byKindThenName(a: ConversationDocument, b: ConversationDocument): number {
  const kind = KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
  if (kind !== 0) return kind
  if (a.kind === 'previous-cv' && b.kind === 'previous-cv')
    return b.replacedAt.getTime() - a.replacedAt.getTime()
  return a.path.localeCompare(b.path)
}

/**
 * A step of a conversation: a command the user ran, whose `id` is its message's, or a card the agent showed, whose
 * `id` is its tool call's.
 */
export type Step =
  | { kind: 'command'; id: string; name: CommandName }
  | { kind: 'card'; id: string; name: DisplayToolName }

export function conversationSteps(chat: ChatState | undefined): Step[] {
  return (chat?.messages ?? []).flatMap((message): Step[] => {
    const command = commandOfChatMessage(message)
    if (command) return [{ kind: 'command', id: message.id, name: command.name }]
    return message.parts.flatMap((part): Step[] => {
      const name = part.type === 'tool' ? findDisplayTool(part.name) : undefined
      return part.type === 'tool' && part.state === 'completed' && name
        ? [{ kind: 'card', id: part.id, name }]
        : []
    })
  })
}
