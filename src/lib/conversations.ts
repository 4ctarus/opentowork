import type { QueryKey } from '@tanstack/react-query'

import { type ApplicationRecord, chatTitle } from './applications'
import { commandOfChatMessage } from './chat/commands'
import type { ChatMessage, ChatPart, ChatState } from './chat/state'
import { type CardToolName, findCardTool, findDisplayTool } from './display-tools'
import { followUpsInput } from './display-tools/follow-ups'
import { DEFAULT_SESSION_TITLE, type SessionInfo } from './opencode/sessions'
import { slug } from './posting/job'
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
  CV_FILE,
  CV_PDF_FILE,
  isBaseCvSource,
  JOB_FILE,
  JOB_TEXT_FILE,
  PROFILE,
} from './workspace/templates'

/** A posting's conversation, or a general chat. */
export interface HistoryEntry {
  sessionID: string
  application?: ApplicationRecord
  /** The session's title, unless the panel gave it. */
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
    .map((session) => {
      const application = applications.find((record) => record.sessionID === session.id)
      const given = [DEFAULT_SESSION_TITLE, application && chatTitle(application)]
      return {
        sessionID: session.id,
        application,
        title: session.title && !given.includes(session.title) ? session.title : undefined,
        updated: session.time.updated,
      }
    })
}

export type DocumentKind =
  | 'posting'
  | 'posting-details'
  | 'analysis'
  | 'tailored-cv'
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
  /** The file's name in the folder. */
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
    const folder = applicationPath(application.folder)
    const files = await listFiles(list, folder, MAX_DEPTH)
    return files.map((path) => applicationDocument(folder, path)).toSorted(byKindThenName)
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

/** The words of the readable file names, in the interface's language. */
export interface FileNameWords {
  posting: string
  analysis: string
  cv: string
  actions: string
  baseCv: string
  importedCv: string
  criteria: string
}

/** A date in a file name: `05_12_26`. */
function fileDate(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${two(date.getDate())}_${two(date.getMonth() + 1)}_${two(date.getFullYear() % 100)}`
}

/** A file name's stem and extension: `["cv", ".pdf"]`. A leading dot starts no extension. */
export function splitExtension(name: string): [stem: string, extension: string] {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
}

const FILE_NAME_WORDS = {
  posting: 'posting',
  'posting-details': 'posting',
  analysis: 'analysis',
  'tailored-cv': 'cv',
  actions: 'actions',
  'base-cv': 'baseCv',
  'imported-cv': 'importedCv',
  criteria: 'criteria',
  'previous-cv': 'baseCv',
} satisfies Record<Exclude<DocumentKind, 'file'>, keyof FileNameWords>

/**
 * The name a document is shown and downloaded under: what it is and, for a posting's, the company and the day it was
 * saved: `posting_acme_05_12_26.md`. The files keep their names on disk; those the agent wrote keep theirs here too.
 */
export function documentFileName(
  document: ConversationDocument,
  application: Pick<ApplicationRecord, 'company' | 'title' | 'createdAt'> | undefined,
  words: FileNameWords,
): string {
  if (document.kind === 'file') return document.name
  // A profile's documents have no posting: they are the general chat's.
  const details =
    document.kind === 'previous-cv'
      ? [fileDate(document.replacedAt)]
      : application
        ? [
            slug(application.company || application.title)
              .slice(0, 40)
              .replace(/-+$/, ''),
            fileDate(new Date(application.createdAt)),
          ]
        : []
  const [, extension] = splitExtension(document.name)
  return [words[FILE_NAME_WORDS[document.kind]], ...details].filter(Boolean).join('_') + extension
}

/** The files the panel writes at the top of a posting's folder, by their path in it. */
const FILE_KINDS: Partial<Record<string, Exclude<DocumentKind, 'previous-cv'>>> = {
  [JOB_TEXT_FILE]: 'posting',
  [JOB_FILE]: 'posting-details',
  [ANALYSIS_FILE]: 'analysis',
  [CV_FILE]: 'tailored-cv',
  [CV_PDF_FILE]: 'tailored-cv',
  [ACTIONS_FILE]: 'actions',
}

function applicationDocument(folder: string, path: string): ConversationDocument {
  return {
    path,
    name: fileName(path),
    kind: FILE_KINDS[path.slice(folder.length + 1)] ?? 'file',
  }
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
  'tailored-cv',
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
  | { kind: 'card'; id: string; name: CardToolName }

export function conversationSteps(chat: ChatState | undefined): Step[] {
  return (chat?.messages ?? []).flatMap((message): Step[] => {
    const command = commandOfChatMessage(message)
    if (command) return [{ kind: 'command', id: message.id, name: command.name }]
    return message.parts.flatMap((part): Step[] => {
      const name =
        part.type === 'tool' && part.state === 'completed' ? findCardTool(part.name) : undefined
      return name ? [{ kind: 'card', id: part.id, name }] : []
    })
  })
}

/** A `suggest_follow_ups` call, which shows under the latest answer rather than in its message. */
export function isFollowUps(part: ChatPart): boolean {
  return part.type === 'tool' && findDisplayTool(part.name) === 'suggest_follow_ups'
}

/** What the latest answer suggests asking next: its last `suggest_follow_ups` call; none once the user wrote again. */
export function latestFollowUps(messages: readonly ChatMessage[]): string[] {
  if (messages.at(-1)?.role !== 'assistant') return []
  const answer = messages.slice(messages.findLastIndex((message) => message.role === 'user') + 1)
  const call = answer
    .flatMap((message) => message.parts)
    .findLast((part) => part.type === 'tool' && part.state === 'completed' && isFollowUps(part))
  const input = followUpsInput.safeParse(call?.type === 'tool' ? call.input : undefined)
  return input.success
    ? input.data.suggestions.map((suggestion) => suggestion.trim()).filter(Boolean)
    : []
}
