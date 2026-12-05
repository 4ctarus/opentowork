import { type QueryKey, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useReducer, useState } from 'react'

import {
  applicationsItem,
  findApplication,
  inWorkspace,
  saveApplication,
  writeAnalysis,
} from '@/lib/applications'
import { useAutoApproval } from '@/lib/browse/use-auto-approval'
import { chatsReducer } from '@/lib/chat/chats'
import { CHAT_EVENT_TYPES, emptyChat } from '@/lib/chat/state'
import { documentsKey, type HistoryEntry, historyEntries } from '@/lib/conversations'
import { findDisplayTool } from '@/lib/display-tools'
import { showAnalysisInput } from '@/lib/display-tools/analysis'
import type { Connection, ModelRef, OpencodeClient } from '@/lib/opencode/client'
import type { OpencodeEvent } from '@/lib/opencode/events'
import {
  createSession,
  listSessions,
  loadChat,
  type SessionInfo,
  updateSession,
} from '@/lib/opencode/sessions'
import { useOpencodeEvents } from '@/lib/opencode/use-events'
import { useActiveTab } from '@/lib/posting/tab'
import { chatSessionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'

/** The conversation shown: the general chat, or the conversation of an analyzed posting. */
type View = { kind: 'general' } | { kind: 'application'; key: string }

/** A turn starts or ends: the agent and the panel write their files around it. */
const TURN_EVENT_TYPES = [
  'session.execution.started',
  'session.execution.succeeded',
  'session.execution.failed',
  'session.execution.interrupted',
]

const SESSION_EVENT_TYPES = [
  'session.created',
  'session.renamed',
  'session.archived',
  'session.unarchived',
  'session.deleted',
]

const EVENT_TYPES = [...new Set([...CHAT_EVENT_TYPES, ...TURN_EVENT_TYPES, ...SESSION_EVENT_TYPES])]

function sessionOf(event: OpencodeEvent): unknown {
  return typeof event.data === 'object' && event.data !== null && 'sessionID' in event.data
    ? event.data.sessionID
    : undefined
}

/** The `show_analysis` calls already saved to `analysis.json` since the panel opened, by folder and call. */
const savedAnalyses = new Set<string>()

/** A conversation archived from the history, and where it was. */
export interface ArchivedConversation {
  sessionID: string
  /** It was the general chat. */
  general: boolean
  /** The address of its posting. */
  url?: string
}

/** Forgets a session opencode no longer has, in the general chat or the application that used it. */
export async function forgetSession(sessionID: string): Promise<void> {
  if ((await chatSessionItem.getValue())?.sessionID === sessionID)
    await chatSessionItem.setValue(null)
  const application = (await applicationsItem.getValue()).find(
    (record) => record.sessionID === sessionID,
  )
  if (application) await saveApplication({ ...application, sessionID: null })
}

/**
 * The panel's conversations: the chats it follows, the general chat, the analyzed postings, and the one shown, which
 * follows the active tab.
 */
export function useConversations({
  connection,
  client,
  directory,
  model,
  queryKey,
}: {
  connection: Connection
  client: OpencodeClient
  directory: string
  model: ModelRef | null
  /** The prefix of the connection's queries. */
  queryKey: QueryKey
}) {
  const queryClient = useQueryClient()
  const where = { serverUrl: connection.serverUrl, directory }
  const [chats, dispatch] = useReducer(chatsReducer, {})

  const general = useStorageItem(chatSessionItem)
  const generalSessionID =
    general?.serverUrl === where.serverUrl && general.directory === directory
      ? general.sessionID
      : null
  const records = useStorageItem(applicationsItem)
  const applications = useMemo(
    () =>
      records?.filter((record) =>
        inWorkspace(record, { serverUrl: connection.serverUrl, directory }),
      ),
    [records, connection.serverUrl, directory],
  )
  const autoApproved = useAutoApproval({ client, directory, chats, applications, dispatch })
  const tab = useActiveTab()
  const tabApplication =
    records && tab?.url ? findApplication(records, { ...where, url: tab.url }) : undefined

  // The conversation follows the tab: its posting's when it was analyzed, the general chat otherwise.
  const [view, setView] = useState<View>({ kind: 'general' })
  const tabKey =
    tab === undefined || records === undefined ? undefined : (tabApplication?.key ?? null)
  const [followedKey, setFollowedKey] = useState<string | null>()
  if (tabKey !== undefined && tabKey !== followedKey) {
    setFollowedKey(tabKey)
    setView(tabKey ? { kind: 'application', key: tabKey } : { kind: 'general' })
  }
  const application =
    view.kind === 'application'
      ? applications?.find((record) => record.key === view.key)
      : undefined
  const sessionID = view.kind === 'general' ? generalSessionID : (application?.sessionID ?? null)

  const sessionsKey = [...queryKey, 'sessions', directory]
  const stream = useOpencodeEvents(connection, EVENT_TYPES, {
    onEvent: (event) => {
      dispatch({ type: 'event', event })
      if (TURN_EVENT_TYPES.includes(event.type))
        void queryClient.invalidateQueries({ queryKey: documentsKey(queryKey) })
      // A turn reorders the history only if its conversation is listed: the stream carries every session's events.
      const listed = queryClient
        .getQueryData<SessionInfo[]>(sessionsKey)
        ?.some((session) => session.id === sessionOf(event))
      if (
        SESSION_EVENT_TYPES.includes(event.type) ||
        (TURN_EVENT_TYPES.includes(event.type) && listed)
      )
        void queryClient.invalidateQueries({ queryKey: sessionsKey })
    },
    // Events may have been missed: every chat is read again from its history when shown.
    onConnected: () => {
      dispatch({ type: 'clear' })
      void queryClient.resetQueries({ queryKey: [...queryKey, 'chat'] })
      void queryClient.invalidateQueries({ queryKey: sessionsKey })
    },
  })
  const sessions = useQuery({
    queryKey: sessionsKey,
    queryFn: () => listSessions(client, directory),
    // Read once the stream is open, so that no event that changes it is missed.
    enabled: stream === 'connected',
  })
  const history = useMemo(
    () => (sessions.data && applications ? historyEntries(sessions.data, applications) : undefined),
    [sessions.data, applications],
  )

  // Saves each analysis of a posting to its folder, for the applications list and to compute the score again.
  useEffect(() => {
    for (const record of records ?? []) {
      const chat = record.sessionID ? chats[record.sessionID] : undefined
      for (const part of chat?.messages.flatMap((message) => message.parts) ?? []) {
        if (part.type !== 'tool' || part.state !== 'completed') continue
        if (findDisplayTool(part.name) !== 'show_analysis') continue
        const id = `${record.serverUrl} ${record.directory} ${record.folder} ${part.id}`
        const analysis = showAnalysisInput.safeParse(part.input)
        if (savedAnalyses.has(id) || !analysis.success) continue
        savedAnalyses.add(id)
        writeAnalysis(client, record.directory, record.folder, analysis.data).then(
          () => queryClient.invalidateQueries({ queryKey: documentsKey(queryKey, record) }),
          () => savedAnalyses.delete(id),
        )
      }
    }
  }, [chats, records, client, queryClient, queryKey])

  async function startChat(title?: string): Promise<string> {
    const id = await createSession(client, { directory, model, title })
    dispatch({ type: 'set', chat: emptyChat(id) })
    return id
  }

  /**
   * Holds a session's chat before a command runs in it, or the first events of the answer would be lost. Null when
   * opencode no longer has the session.
   */
  async function holdChat(sessionID: string): Promise<string | null> {
    const chat = chats[sessionID] ?? (await loadChat(client, sessionID))
    if (!chat) return null
    dispatch({ type: 'set', chat })
    return chat.sessionID
  }

  /** Shows the general chat, and gives its session, created if needed. */
  async function generalChat(): Promise<string> {
    setView({ kind: 'general' })
    const held = generalSessionID ? await holdChat(generalSessionID) : null
    if (held) return held
    const id = await startChat()
    await chatSessionItem.setValue({ ...where, sessionID: id })
    return id
  }

  /** Shows a conversation of the history: a posting's, or a general chat, which becomes the general chat. */
  async function openConversation(entry: HistoryEntry) {
    if (entry.application) {
      setView({ kind: 'application', key: entry.application.key })
      return
    }
    await chatSessionItem.setValue({ ...where, sessionID: entry.sessionID })
    setView({ kind: 'general' })
  }

  /** Shows an empty general chat, whose session starts with its first message. */
  async function newChat() {
    await chatSessionItem.setValue(null)
    setView({ kind: 'general' })
  }

  // The history follows from opencode's events: `session.renamed`, `session.archived` and `session.unarchived`.
  async function renameConversation(entry: HistoryEntry, title: string) {
    await updateSession(client, entry.sessionID, { title })
  }

  async function archiveConversation(entry: HistoryEntry): Promise<ArchivedConversation> {
    const archived = {
      sessionID: entry.sessionID,
      general: entry.sessionID === generalSessionID,
      url: entry.application?.url,
    }
    await updateSession(client, entry.sessionID, { archived: true })
    await forgetSession(entry.sessionID)
    return archived
  }

  /** Brings an archived conversation back where it was, unless a new one took its place meanwhile. */
  async function restoreConversation({ sessionID, general, url }: ArchivedConversation) {
    const [, current, records] = await Promise.all([
      updateSession(client, sessionID, { archived: false }),
      chatSessionItem.getValue(),
      applicationsItem.getValue(),
    ])
    const record = url ? findApplication(records, { ...where, url }) : undefined
    await Promise.all([
      general && !current && chatSessionItem.setValue({ ...where, sessionID }),
      record && !record.sessionID && saveApplication({ ...record, sessionID }),
    ])
  }

  return {
    where,
    chats,
    autoApproved,
    dispatch,
    tab,
    tabApplication,
    view,
    setView,
    application,
    sessionID,
    stream,
    startChat,
    holdChat,
    generalChat,
    history,
    historyError: sessions.error,
    refetchHistory: () => void sessions.refetch(),
    openConversation,
    newChat,
    renameConversation,
    archiveConversation,
    restoreConversation,
  }
}
