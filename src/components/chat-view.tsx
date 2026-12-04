import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowUpIcon, SparklesIcon, SquareIcon } from 'lucide-react'
import { type Dispatch, useState } from 'react'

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
import type { ChatsAction } from '@/lib/chat/chats'
import { commandOfMessage } from '@/lib/chat/commands'
import type { ChatMessage, ChatPart, ChatState } from '@/lib/chat/state'
import { findDisplayTool } from '@/lib/display-tools'
import { showAnalysisInput } from '@/lib/display-tools/analysis'
import type { Connection, OpencodeClient } from '@/lib/opencode/client'
import { interruptSession, loadChat, replyPermission, sendPrompt } from '@/lib/opencode/sessions'
import type { CommandName } from '@/lib/workspace/templates'

function commandLabel(name: CommandName): string {
  switch (name) {
    case 'analyze':
      return i18n.t('chat.commands.analyze')
  }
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
    const text = message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('')
    // A command's message is its whole template: the panel shows what the user asked.
    const command = commandOfMessage(text)
    return (
      <Message from="user">
        <MessageContent className="whitespace-pre-wrap">
          {command ? (
            <span className="flex items-center gap-1.5">
              <SparklesIcon className="size-3.5" aria-hidden />
              {commandLabel(command.name)}
            </span>
          ) : (
            text
          )}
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
 * The chat of one opencode session with the `opentowork` agent. `chat` comes from the panel's event stream; when it is
 * missing, the chat is read from the session's history. A chat without a session gets one with its first message.
 */
export function ChatView({
  connection,
  client,
  sessionID,
  chat,
  dispatch,
  createSession,
  onSessionLost,
}: {
  connection: Connection
  client: OpencodeClient
  sessionID: string | null
  chat: ChatState | undefined
  dispatch: Dispatch<ChatsAction>
  /** Creates the session, puts its empty chat in `chats` and remembers it. */
  createSession: () => Promise<string>
  /** opencode no longer has the session. */
  onSessionLost: (sessionID: string) => void
}) {
  const [text, setText] = useState('')

  // The chat as opencode stored it, read when it is shown and no event built it yet.
  const history = useQuery({
    queryKey: ['opencode', connection.serverUrl, connection.token, 'chat', sessionID],
    // The id comes from the key: a refetch can run with the options of an earlier render.
    queryFn: async ({ queryKey: [, , , , id] }) => {
      if (!id) return null
      const loaded = await loadChat(client, id)
      if (!loaded) onSessionLost(id)
      return loaded
    },
    enabled: sessionID !== null && chat === undefined,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const [loadedAt, setLoadedAt] = useState(0)
  if (history.data && history.dataUpdatedAt !== loadedAt) {
    setLoadedAt(history.dataUpdatedAt)
    dispatch({ type: 'set', chat: history.data })
  }

  const send = useMutation({
    mutationFn: async (prompt: string) => {
      await sendPrompt(client, sessionID ?? (await createSession()), prompt)
    },
    onSuccess: () => setText(''),
  })
  const stop = useMutation({ mutationFn: (id: string) => interruptSession(client, id) })
  const reply = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'once' | 'reject' }) =>
      replyPermission(client, chat?.sessionID ?? '', id, decision),
  })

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
            if (sessionID && !chat) void history.refetch()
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
