import { type QueryKey, useMutation } from '@tanstack/react-query'
import { type ReactNode, useRef, useState } from 'react'

import { i18n } from '#i18n'
import { ChatView, type ChatViewHandle } from '@/components/chat-view'
import { ConnectionError } from '@/components/connection-error'
import { ConversationPanel } from '@/components/conversation-panel'
import { CvFileButton } from '@/components/cv-cards'
import { HistoryList } from '@/components/history-list'
import { conversationTitle } from '@/components/labels'
import { DocumentImport, Icon, TaskView } from '@/components/lime/icon'
import { Button } from '@/components/lime/ui/button'
import { Card } from '@/components/lime/ui/card'
import { Notice } from '@/components/notice'
import { PageBar } from '@/components/page-bar'
import { PanelHeader, type PanelSheet } from '@/components/panel-header'
import {
  type ApplicationRecord,
  applicationsItem,
  chatTitle,
  findApplication,
  saveApplication,
  writePosting,
} from '@/lib/applications'
import { waitsOnUser } from '@/lib/browse/handoff'
import { forgetSession, useConversations } from '@/lib/chat/use-conversations'
import { CvFileError } from '@/lib/cv/extract'
import { useCvActions } from '@/lib/cv/use-cv-actions'
import type { Connection, ModelRef, OpencodeClient } from '@/lib/opencode/client'
import { runCommand } from '@/lib/opencode/sessions'
import { postingKey } from '@/lib/posting/job'
import { ALL_SITES, readTab } from '@/lib/posting/tab'
import { useStickyPadding } from '@/lib/use-sticky-padding'
import { useWidePanel } from '@/lib/use-wide-panel'
import { applicationPath } from '@/lib/workspace/templates'

function cvFileErrorMessage(error: CvFileError): string {
  switch (error.code) {
    case 'unsupported':
      return i18n.t('cv.errors.unsupported')
    case 'too-large':
      return i18n.t('cv.errors.tooLarge')
    case 'no-text':
      return i18n.t('cv.errors.noText')
    case 'unreadable':
      return i18n.t('cv.errors.unreadable')
  }
}

/**
 * The panel's main view: the tab it can read, and the conversation shown. The general chat holds free-form requests;
 * each analyzed posting has a conversation of its own, shown while its tab is active. A wide panel shows the history
 * on the left and the conversation's steps and documents on the right.
 */
export function JobSearch({
  connection,
  client,
  directory,
  model,
  queryKey,
  settings,
}: {
  connection: Connection
  client: OpencodeClient
  directory: string
  model: ModelRef | null
  /** The prefix of the connection's queries. */
  queryKey: QueryKey
  settings: ReactNode
}) {
  const {
    where,
    chats,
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
    historyError,
    refetchHistory,
    openConversation,
    newChat,
    renameConversation,
    archiveConversation,
    restoreConversation,
  } = useConversations({ connection, client, directory, model, queryKey })
  const {
    cv,
    error: cvError,
    reset: resetCv,
    review,
  } = useCvActions({ queryKey, client, directory, sessionID, holdChat, generalChat })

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
      const id =
        (record.sessionID ? await holdChat(record.sessionID) : null) ??
        (await startChat(chatTitle(record)))
      await saveApplication({ ...record, sessionID: id })
      setView({ kind: 'application', key: record.key })
      await runCommand(client, id, 'analyze', applicationPath(folder))
    },
  })

  const wide = useWidePanel()
  const panelTop = useStickyPadding('top')
  const chatView = useRef<ChatViewHandle>(null)
  const [sheet, setSheet] = useState<PanelSheet | null>(null)
  // The wide panel shows the history and the documents: their sheets close.
  if (wide && (sheet === 'history' || sheet === 'documents')) setSheet(null)
  const chat = sessionID ? chats[sessionID] : undefined
  const general = view.kind === 'general'
  const historyEntry = history?.find((entry) => entry.sessionID === sessionID)

  const cvActions = general && (
    <>
      <CvFileButton size="sm" variant="outline" disabled={cv.busy} onFile={cv.onImport}>
        <Icon icon={DocumentImport} />
        {cv.baseCv ? i18n.t('cv.replace') : i18n.t('cv.import')}
      </CvFileButton>
      {cv.baseCv && (
        <Button size="sm" variant="outline" disabled={cv.busy} onClick={review}>
          <Icon icon={TaskView} />
          {i18n.t('review.start')}
        </Button>
      )}
    </>
  )
  const startNewChat = () => {
    setSheet(null)
    void newChat()
  }
  const historyList = (
    <HistoryList
      entries={history}
      error={historyError}
      serverUrl={connection.serverUrl}
      currentSessionID={sessionID}
      onOpen={(entry) => {
        setSheet(null)
        void openConversation(entry)
      }}
      onNewChat={startNewChat}
      onRename={renameConversation}
      onArchive={archiveConversation}
      onRestore={restoreConversation}
      onRetry={refetchHistory}
    />
  )
  const panel = (
    <ConversationPanel
      connection={connection}
      queryKey={queryKey}
      client={client}
      directory={directory}
      application={application}
      chat={chat}
      actions={cvActions}
      onStep={(step) => {
        setSheet(null)
        chatView.current?.scrollToStep(step.id)
      }}
    />
  )

  if (stream === 'unauthorized')
    return <ConnectionError error="unauthorized" serverUrl={connection.serverUrl} />

  return (
    <div className="flex flex-1">
      {wide && (
        <nav
          aria-label={i18n.t('history.title')}
          className="sticky top-0 flex h-dvh w-72 shrink-0 flex-col gap-2 overflow-y-auto border-e border-line px-4 pb-6"
        >
          <h2 className="flex h-14 shrink-0 items-center text-base font-semibold">
            {i18n.t('history.title')}
          </h2>
          {historyList}
        </nav>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div ref={panelTop} className="sticky top-0 z-10 bg-page">
          <PanelHeader
            title={conversationTitle({ application, title: historyEntry?.title })}
            description={application?.company}
            onNewChat={wide ? undefined : startNewChat}
            sheet={sheet}
            onSheetChange={setSheet}
            history={wide ? undefined : historyList}
            documents={wide ? undefined : panel}
            settings={settings}
          />
          {tab && (
            <div className="mx-auto w-full max-w-2xl px-4 pb-3">
              <PageBar
                tab={tab}
                analyzed={tabApplication !== undefined}
                waiting={waitsOnUser(chat)}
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
            </div>
          )}
        </div>
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-4">
          {cvError &&
            (cvError instanceof CvFileError ? (
              <Notice tone="danger">
                <p>{cvFileErrorMessage(cvError)}</p>
              </Notice>
            ) : (
              <ConnectionError error={cvError} serverUrl={connection.serverUrl} onRetry={resetCv} />
            ))}

          <ChatView
            key={general ? 'general' : view.key}
            cv={cv}
            emptyAction={cvActions}
            ref={chatView}
            connection={connection}
            client={client}
            directory={directory}
            folder={application?.folder}
            sessionID={sessionID}
            chat={chat}
            dispatch={dispatch}
            createSession={async () => {
              if (general) return generalChat()
              if (!application) throw new Error('The application is gone.')
              const id = await startChat(chatTitle(application))
              await saveApplication({ ...application, sessionID: id })
              return id
            }}
            onSessionLost={(lostID) => void forgetSession(lostID)}
          />
        </main>
      </div>

      {wide && (
        <aside
          aria-label={i18n.t('documents.title')}
          className="sticky top-0 max-h-dvh w-80 shrink-0 self-start overflow-y-auto p-4"
        >
          <Card>{panel}</Card>
        </aside>
      )}
    </div>
  )
}
