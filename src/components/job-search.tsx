import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftIcon, SquarePenIcon } from 'lucide-react'
import { useEffect, useReducer, useState } from 'react'

import { i18n } from '#i18n'
import { ChatView } from '@/components/chat-view'
import { ConnectionError } from '@/components/connection-error'
import { PageBar } from '@/components/page-bar'
import { Button } from '@/components/ui/button'
import {
  type ApplicationRecord,
  applicationsItem,
  findApplication,
  saveApplication,
  writeAnalysis,
  writePosting,
} from '@/lib/applications'
import { chatsReducer } from '@/lib/chat/chats'
import { CHAT_EVENT_TYPES, type ChatState, emptyChat } from '@/lib/chat/state'
import { findDisplayTool } from '@/lib/display-tools'
import { showAnalysisInput } from '@/lib/display-tools/analysis'
import type { Connection, ModelRef, OpencodeClient } from '@/lib/opencode/client'
import { createSession, loadChat, runCommand } from '@/lib/opencode/sessions'
import { useOpencodeEvents } from '@/lib/opencode/use-events'
import { postingKey } from '@/lib/posting/job'
import { ALL_SITES, readTab, useActiveTab } from '@/lib/posting/tab'
import { chatSessionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'
import { applicationPath } from '@/lib/workspace/templates'

type View = { kind: 'general' } | { kind: 'application'; key: string }

/** The `show_analysis` calls already saved to `analysis.json` since the panel opened, by folder and call. */
const savedAnalyses = new Set<string>()

/** Forgets a session opencode no longer has, in the general chat or the application that used it. */
async function forgetSession(sessionID: string): Promise<void> {
  if ((await chatSessionItem.getValue())?.sessionID === sessionID)
    await chatSessionItem.setValue(null)
  const application = (await applicationsItem.getValue()).find(
    (record) => record.sessionID === sessionID,
  )
  if (application) await saveApplication({ ...application, sessionID: null })
}

/**
 * The panel's main view: the tab it can read, and the conversation shown. The general chat holds free-form requests;
 * each analyzed posting has a conversation of its own, shown while its tab is active.
 */
export function JobSearch({
  connection,
  client,
  directory,
  model,
}: {
  connection: Connection
  client: OpencodeClient
  directory: string
  model: ModelRef | null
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
      ? records?.find(
          (record) =>
            record.key === view.key &&
            record.serverUrl === where.serverUrl &&
            record.directory === directory,
        )
      : undefined
  const sessionID = view.kind === 'general' ? generalSessionID : (application?.sessionID ?? null)

  const stream = useOpencodeEvents(connection, CHAT_EVENT_TYPES, {
    onEvent: (event) => dispatch({ type: 'event', event }),
    // Events may have been missed: every chat is read again from its history when shown.
    onConnected: () => {
      dispatch({ type: 'clear' })
      void queryClient.resetQueries({
        queryKey: ['opencode', connection.serverUrl, connection.token, 'chat'],
      })
    },
  })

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
        writeAnalysis(client, record.directory, record.folder, analysis.data).catch(() =>
          savedAnalyses.delete(id),
        )
      }
    }
  }, [chats, records, client])

  async function startChat(title?: string): Promise<string> {
    const id = await createSession(client, { directory, model, title })
    dispatch({ type: 'set', chat: emptyChat(id) })
    return id
  }

  const analyze = useMutation({
    mutationFn: async (tabId: number) => {
      const reading = await readTab(tabId)
      const now = new Date()
      const existing = findApplication(await applicationsItem.getValue(), {
        ...where,
        url: reading.url,
      })
      const folder = await writePosting(client, directory, reading, {
        folder: existing?.folder,
        now,
      })
      const record: ApplicationRecord = {
        ...where,
        key: postingKey(reading.url),
        url: reading.url,
        folder,
        title: reading.title,
        company: reading.company,
        sessionID: existing?.sessionID ?? null,
        createdAt: existing?.createdAt ?? now.toISOString(),
      }
      // The chat must be held before the command runs, or the first events of its answer would be lost.
      const chat: ChatState | null = record.sessionID
        ? (chats[record.sessionID] ?? (await loadChat(client, record.sessionID)))
        : null
      if (chat) dispatch({ type: 'set', chat })
      const id =
        chat?.sessionID ??
        (await startChat([reading.title, reading.company].filter(Boolean).join(' · ')))
      await saveApplication({ ...record, sessionID: id })
      setView({ kind: 'application', key: record.key })
      await runCommand(client, id, 'analyze', applicationPath(folder))
    },
  })

  if (stream === 'unauthorized')
    return <ConnectionError error="unauthorized" serverUrl={connection.serverUrl} />

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {tab && (
        <PageBar
          tab={tab}
          analyzed={tabApplication !== undefined}
          pending={analyze.isPending}
          error={analyze.variables === tab.id ? analyze.error : null}
          serverUrl={connection.serverUrl}
          onAnalyze={() => analyze.mutate(tab.id)}
          onAllowAllSites={() => {
            // Called from the click itself: the browser asks the user only during a user gesture.
            void browser.permissions
              .request({ origins: ALL_SITES })
              .then((granted) => granted && analyze.mutate(tab.id))
          }}
        />
      )}

      <div className="flex min-h-8 items-center gap-2">
        {view.kind === 'application' ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => setView({ kind: 'general' })}>
              <ArrowLeftIcon />
              {i18n.t('chat.general')}
            </Button>
            {application && (
              <p className="min-w-0 flex-1 truncate text-right">
                <span className="font-medium">{application.title}</span>
                {application.company && (
                  <span className="text-muted-foreground"> · {application.company}</span>
                )}
              </p>
            )}
          </>
        ) : (
          <>
            <h2 className="font-medium">{i18n.t('chat.general')}</h2>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto"
              aria-label={i18n.t('chat.newChat')}
              title={i18n.t('chat.newChat')}
              onClick={() => void chatSessionItem.setValue(null)}
            >
              <SquarePenIcon />
            </Button>
          </>
        )}
      </div>

      <ChatView
        key={view.kind === 'general' ? 'general' : view.key}
        connection={connection}
        client={client}
        sessionID={sessionID}
        chat={sessionID ? chats[sessionID] : undefined}
        dispatch={dispatch}
        createSession={async () => {
          if (view.kind === 'general') {
            const id = await startChat()
            await chatSessionItem.setValue({ ...where, sessionID: id })
            return id
          }
          if (!application) throw new Error('The application is gone.')
          const id = await startChat(
            [application.title, application.company].filter(Boolean).join(' · '),
          )
          await saveApplication({ ...application, sessionID: id })
          return id
        }}
        onSessionLost={(lostID) => void forgetSession(lostID)}
      />
    </div>
  )
}
