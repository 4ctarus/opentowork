import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowUpIcon, SquareIcon } from 'lucide-react'
import { useReducer, useState } from 'react'

import { i18n } from '#i18n'
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation'
import { Message, MessageContent, MessageResponse } from '@/components/ai-elements/message'
import { Reasoning } from '@/components/ai-elements/reasoning'
import { Tool, ToolContent, ToolHeader, ToolSection } from '@/components/ai-elements/tool'
import { AnalysisCard } from '@/components/analysis-card'
import { ConnectionError } from '@/components/connection-error'
import { Notice } from '@/components/notice'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  type ChatMessage,
  type ChatPart,
  type ChatState,
  CHAT_EVENT_TYPES,
  applyEvent,
  emptyChat,
} from '@/lib/chat/state'
import { findDisplayTool } from '@/lib/display-tools'
import { showAnalysisInput } from '@/lib/display-tools/analysis'
import type { Connection, ModelRef, OpencodeClient } from '@/lib/opencode/client'
import type { OpencodeEvent } from '@/lib/opencode/events'
import {
  createSession,
  interruptSession,
  loadChat,
  replyPermission,
  sendPrompt,
} from '@/lib/opencode/sessions'
import { useOpencodeEvents } from '@/lib/opencode/use-events'
import { chatSessionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'

type Action = { type: 'set'; state: ChatState | null } | { type: 'event'; event: OpencodeEvent }

function reducer(state: ChatState | null, action: Action): ChatState | null {
  if (action.type === 'set') return action.state
  return state ? applyEvent(state, action.event) : state
}

function ToolPart({ part }: { part: Extract<ChatPart, { type: 'tool' }> }) {
  const display = findDisplayTool(part.name)
  if (display === 'show_analysis' && part.state === 'completed') {
    const analysis = showAnalysisInput.safeParse(part.input)
    if (analysis.success) return <AnalysisCard analysis={analysis.data} />
  }
  return (
    <Tool>
      <ToolHeader title={display ? i18n.t('tools.showAnalysis') : part.name} state={part.state} />
      <ToolContent>
        {part.input !== undefined && (
          <ToolSection title={i18n.t('tools.input')}>
            {JSON.stringify(part.input, null, 2)}
          </ToolSection>
        )}
        {part.output && <ToolSection title={i18n.t('tools.output')}>{part.output}</ToolSection>}
        {part.error && (
          <ToolSection title={i18n.t('tools.error')} tone="error">
            {part.error}
          </ToolSection>
        )}
      </ToolContent>
    </Tool>
  )
}

function ChatMessageView({ message }: { message: ChatMessage }) {
  if (message.parts.length === 0) return null
  if (message.role === 'user') {
    return (
      <Message from="user">
        <MessageContent className="whitespace-pre-wrap">
          {message.parts.map((part) => (part.type === 'text' ? part.text : null))}
        </MessageContent>
      </Message>
    )
  }
  return (
    <Message from="assistant">
      <MessageContent>
        {message.parts.map((part) => {
          switch (part.type) {
            case 'text':
              return (
                <MessageResponse key={part.id} isAnimating={part.streaming}>
                  {part.text}
                </MessageResponse>
              )
            case 'reasoning':
              return (
                <Reasoning key={part.id} isStreaming={part.streaming}>
                  {part.text}
                </Reasoning>
              )
            case 'tool':
              return <ToolPart key={part.id} part={part} />
          }
        })}
      </MessageContent>
    </Message>
  )
}

function PermissionCard({
  request,
  onReply,
}: {
  request: ChatState['permissions'][number]
  onReply: (decision: 'once' | 'reject') => void
}) {
  return (
    <Notice>
      <p>{i18n.t('permissions.asked', [request.action])}</p>
      {request.resources.length > 0 && (
        <ul className="font-mono text-xs break-all">
          {request.resources.map((resource) => (
            <li key={resource}>{resource}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onReply('once')}>
          {i18n.t('permissions.allowOnce')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onReply('reject')}>
          {i18n.t('permissions.deny')}
        </Button>
      </div>
    </Notice>
  )
}

function Usage({ usage }: { usage: NonNullable<ChatState['usage']> }) {
  const { input, output, reasoning, cache } = usage.tokens
  const tokens = input + output + reasoning + cache.read + cache.write
  if (tokens === 0) return null
  const locale = browser.i18n.getUILanguage()
  const count = new Intl.NumberFormat(locale, { notation: 'compact' }).format(tokens)
  const cost =
    usage.cost > 0
      ? new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: 'USD',
          maximumSignificantDigits: 2,
        }).format(usage.cost)
      : undefined
  return (
    <span className="text-xs text-muted-foreground">
      {cost ? i18n.t('chat.usageWithCost', [count, cost]) : i18n.t('chat.usage', [count])}
    </span>
  )
}

/**
 * The chat with the `opentowork` agent, in one opencode session kept across panel openings. The session is created
 * with the first message.
 */
export function ChatView({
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
  const stored = useStorageItem(chatSessionItem)
  const sessionID =
    stored && stored.serverUrl === connection.serverUrl && stored.directory === directory
      ? stored.sessionID
      : null
  const [chat, dispatch] = useReducer(reducer, null)
  const [text, setText] = useState('')

  // A new chat, or another one: forget the chat shown, unless it is the session just created.
  const [shownSessionID, setShownSessionID] = useState(sessionID)
  if (shownSessionID !== sessionID) {
    setShownSessionID(sessionID)
    if (chat?.sessionID !== sessionID) dispatch({ type: 'set', state: null })
  }

  // The chat as opencode stored it, read when the panel opens and each time the event stream reopens.
  const history = useQuery({
    queryKey: ['opencode', connection.serverUrl, connection.token, 'chat', sessionID],
    // The id comes from the key: a refetch can run with the options of an earlier render, before the session was read.
    queryFn: async ({ queryKey: [, , , , id] }) => {
      if (!id) return null
      const loaded = await loadChat(client, id)
      if (!loaded && (await chatSessionItem.getValue())?.sessionID === id)
        await chatSessionItem.setValue(null)
      return loaded
    },
    // A session the panel just created has no history yet, and reading it would race the turn's first events.
    enabled: sessionID !== null && chat?.sessionID !== sessionID,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const [loadedAt, setLoadedAt] = useState(0)
  if (history.data && history.dataUpdatedAt !== loadedAt) {
    setLoadedAt(history.dataUpdatedAt)
    dispatch({ type: 'set', state: history.data })
  }

  const stream = useOpencodeEvents(connection, CHAT_EVENT_TYPES, {
    onEvent: (event) => dispatch({ type: 'event', event }),
    onConnected: () => {
      if (sessionID) void history.refetch()
    },
  })

  const send = useMutation({
    mutationFn: async (prompt: string) => {
      let id = chat?.sessionID ?? sessionID
      if (!id) {
        id = await createSession(client, { directory, model })
        dispatch({ type: 'set', state: emptyChat(id) })
        await chatSessionItem.setValue({
          serverUrl: connection.serverUrl,
          directory,
          sessionID: id,
        })
      }
      await sendPrompt(client, id, prompt)
    },
    onSuccess: () => setText(''),
  })
  const stop = useMutation({ mutationFn: (id: string) => interruptSession(client, id) })
  const reply = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'once' | 'reject' }) =>
      replyPermission(client, chat?.sessionID ?? '', id, decision),
  })

  if (stream === 'unauthorized')
    return <ConnectionError error="unauthorized" serverUrl={connection.serverUrl} />

  const messages = chat?.messages ?? []
  const running = chat?.running ?? false
  const streaming = messages.some((message) =>
    message.parts.some((part) => part.type !== 'tool' && part.streaming),
  )
  const error = send.error ?? stop.error ?? reply.error ?? history.error

  function submit() {
    const prompt = text.trim()
    if (prompt && !send.isPending) send.mutate(prompt)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Conversation className="min-h-0 flex-1 rounded-lg border">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState
              title={i18n.t('chat.emptyTitle')}
              description={i18n.t('chat.emptyDescription')}
            />
          ) : (
            messages.map((message) => <ChatMessageView key={message.id} message={message} />)
          )}
          {running && !streaming && (
            <p className="animate-pulse text-muted-foreground">{i18n.t('chat.working')}</p>
          )}
          {chat?.outcome?.type === 'interrupted' && (
            <p className="text-muted-foreground">{i18n.t('chat.stopped')}</p>
          )}
          {chat?.outcome?.type === 'failed' && (
            <Notice variant="destructive">
              <p>{i18n.t('chat.failed', [chat.outcome.message])}</p>
            </Notice>
          )}
          {chat?.permissions.map((request) => (
            <PermissionCard
              key={request.id}
              request={request}
              onReply={(decision) => reply.mutate({ id: request.id, decision })}
            />
          ))}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {error && (
        <ConnectionError
          error={error}
          serverUrl={connection.serverUrl}
          onRetry={() => {
            send.reset()
            stop.reset()
            reply.reset()
            if (sessionID) void history.refetch()
          }}
        />
      )}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Textarea
          aria-label={i18n.t('chat.message')}
          placeholder={i18n.t('chat.placeholder')}
          className="max-h-48 min-h-16 resize-none"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              submit()
            }
          }}
        />
        <div className="flex items-center gap-2">
          {chat?.usage && <Usage usage={chat.usage} />}
          <div className="ml-auto flex gap-2">
            {running && chat && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => stop.mutate(chat.sessionID)}
              >
                <SquareIcon />
                {i18n.t('chat.stop')}
              </Button>
            )}
            <Button type="submit" size="sm" disabled={!text.trim() || send.isPending}>
              <ArrowUpIcon />
              {i18n.t('chat.send')}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
