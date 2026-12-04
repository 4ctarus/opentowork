import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeftIcon,
  FileUpIcon,
  FileUserIcon,
  SearchCheckIcon,
  SquarePenIcon,
} from 'lucide-react'
import { useEffect, useReducer, useState } from 'react'

import { i18n } from '#i18n'
import { ChatView } from '@/components/chat-view'
import { ConnectionError } from '@/components/connection-error'
import { type CvActions, CvFileButton } from '@/components/cv-cards'
import { Notice } from '@/components/notice'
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
import { CHAT_EVENT_TYPES, emptyChat } from '@/lib/chat/state'
import { CvFileError, extractCvText } from '@/lib/cv/extract'
import { applyChanges, reviewOutcome } from '@/lib/cv/review'
import { findDisplayTool } from '@/lib/display-tools'
import { showAnalysisInput } from '@/lib/display-tools/analysis'
import type { CvChange, ReviewDecision } from '@/lib/display-tools/review'
import type { Connection, ModelRef, OpencodeClient } from '@/lib/opencode/client'
import { createSession, loadChat, runCommand } from '@/lib/opencode/sessions'
import { useOpencodeEvents } from '@/lib/opencode/use-events'
import { postingKey } from '@/lib/posting/job'
import { ALL_SITES, readTab, useActiveTab } from '@/lib/posting/tab'
import { chatSessionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'
import { readWorkspaceFile, writeWorkspaceFile } from '@/lib/workspace/files'
import {
  applicationPath,
  BASE_CV,
  BASE_CV_TEXT,
  baseCvHistory,
  baseCvSource,
} from '@/lib/workspace/templates'

type View = { kind: 'general' } | { kind: 'application'; key: string }

/** The `show_analysis` calls already saved to `analysis.json` since the panel opened, by folder and call. */
const savedAnalyses = new Set<string>()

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

  /** The general chat's session, created if needed. */
  async function generalChat(): Promise<string> {
    const held = generalSessionID ? await holdChat(generalSessionID) : null
    if (held) return held
    const id = await startChat()
    await chatSessionItem.setValue({ ...where, sessionID: id })
    return id
  }

  const baseCvKey = ['opencode', connection.serverUrl, connection.token, 'base-cv', directory]
  const baseCv = useQuery({
    queryKey: baseCvKey,
    queryFn: () => readWorkspaceFile(client, directory, BASE_CV),
  })

  // Saves the file and its text, then has the agent structure it, in the conversation that asked for it or the
  // general chat.
  const importCv = useMutation({
    mutationFn: async ({ file, sessionID: target }: { file: File; sessionID: string | null }) => {
      const { type, text } = await extractCvText(file)
      const source = baseCvSource(type)
      await writeWorkspaceFile(client, directory, source, await file.arrayBuffer())
      await writeWorkspaceFile(client, directory, BASE_CV_TEXT, `${text}\n`)
      let id = target ? await holdChat(target) : null
      if (!id) {
        id = await generalChat()
        setView({ kind: 'general' })
      }
      await runCommand(client, id, 'import-cv', source)
    },
  })

  // Saves the approved CV, keeps the one it replaces, and tells the agent, which carries on with what it was doing.
  const approveCv = useMutation({
    mutationFn: async ({
      markdown,
      sessionID: target,
    }: {
      markdown: string
      sessionID: string
    }) => {
      const content = `${markdown.trimEnd()}\n`
      const current = await readWorkspaceFile(client, directory, BASE_CV)
      if (current !== null && current.trim() !== markdown.trim())
        await writeWorkspaceFile(client, directory, baseCvHistory(new Date()), current)
      await writeWorkspaceFile(client, directory, BASE_CV, content)
      queryClient.setQueryData(baseCvKey, content)
      await runCommand(client, target, 'base-cv-approved', '')
    },
  })

  // Has the agent review the base CV, in the general chat.
  const reviewCv = useMutation({
    mutationFn: async () => {
      const id = await generalChat()
      setView({ kind: 'general' })
      await runCommand(client, id, 'review-cv', '')
    },
  })

  // Applies the changes the user accepted, keeps the CV they replace, and tells the agent what the user decided.
  const applyReview = useMutation({
    mutationFn: async ({
      changes,
      decisions,
      sessionID: target,
    }: {
      changes: CvChange[]
      decisions: (ReviewDecision | undefined)[]
      sessionID: string
    }) => {
      const accepted = changes.filter((_, index) => decisions[index] === 'accepted')
      let applied = accepted.map(() => false)
      const current =
        accepted.length > 0 ? await readWorkspaceFile(client, directory, BASE_CV) : null
      if (current !== null) {
        const result = applyChanges(current, accepted)
        applied = result.applied
        if (applied.some(Boolean)) {
          await writeWorkspaceFile(client, directory, baseCvHistory(new Date()), current)
          await writeWorkspaceFile(client, directory, BASE_CV, result.text)
          queryClient.setQueryData(baseCvKey, result.text)
        }
      }
      await runCommand(client, target, 'cv-review-done', reviewOutcome(decisions, applied))
    },
  })

  const cvError = importCv.error ?? approveCv.error ?? reviewCv.error ?? applyReview.error
  const cv: CvActions = {
    baseCv: baseCv.isSuccess ? baseCv.data : undefined,
    busy: importCv.isPending || approveCv.isPending || reviewCv.isPending || applyReview.isPending,
    onImport: (file) => importCv.mutate({ file, sessionID }),
    onApprove: (markdown) => {
      if (sessionID) approveCv.mutate({ markdown, sessionID })
    },
    onApplyReview: async (changes, decisions) => {
      if (sessionID) await applyReview.mutateAsync({ changes, decisions, sessionID })
    },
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
      const id =
        (record.sessionID ? await holdChat(record.sessionID) : null) ??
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
            {baseCv.data && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="ml-auto"
                disabled={cv.busy}
                aria-label={i18n.t('review.start')}
                title={i18n.t('review.start')}
                onClick={() => reviewCv.mutate()}
              >
                <SearchCheckIcon />
              </Button>
            )}
            <CvFileButton
              variant="ghost"
              size="icon-sm"
              className={baseCv.data ? undefined : 'ml-auto'}
              disabled={cv.busy}
              aria-label={baseCv.data ? i18n.t('cv.replace') : i18n.t('cv.import')}
              title={baseCv.data ? i18n.t('cv.replace') : i18n.t('cv.import')}
              onFile={(file) => importCv.mutate({ file, sessionID: null })}
            >
              <FileUserIcon />
            </CvFileButton>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={i18n.t('chat.newChat')}
              title={i18n.t('chat.newChat')}
              onClick={() => void chatSessionItem.setValue(null)}
            >
              <SquarePenIcon />
            </Button>
          </>
        )}
      </div>

      {cvError &&
        (cvError instanceof CvFileError ? (
          <Notice variant="destructive">
            <p>{cvFileErrorMessage(cvError)}</p>
          </Notice>
        ) : (
          <ConnectionError
            error={cvError}
            serverUrl={connection.serverUrl}
            onRetry={() => {
              importCv.reset()
              approveCv.reset()
              reviewCv.reset()
              applyReview.reset()
            }}
          />
        ))}

      <ChatView
        key={view.kind === 'general' ? 'general' : view.key}
        cv={cv}
        emptyAction={
          view.kind !== 'general' ? null : baseCv.data === null ? (
            <CvFileButton
              size="sm"
              disabled={cv.busy}
              onFile={(file) => importCv.mutate({ file, sessionID: null })}
            >
              <FileUpIcon />
              {i18n.t('cv.import')}
            </CvFileButton>
          ) : (
            baseCv.data && (
              <Button size="sm" disabled={cv.busy} onClick={() => reviewCv.mutate()}>
                <SearchCheckIcon />
                {i18n.t('review.start')}
              </Button>
            )
          )
        }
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
