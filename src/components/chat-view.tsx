import { useMutation, useQuery } from '@tanstack/react-query'
import {
  type Dispatch,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'

import { i18n } from '#i18n'
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  type ConversationHandle,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation'
import { AnalysisCard } from '@/components/analysis-card'
import { BrowseActionCard } from '@/components/browse-action-card'
import { ConnectionError } from '@/components/connection-error'
import { BaseCvCard, RequestFileCard } from '@/components/cv-cards'
import { CvReviewCard } from '@/components/cv-review-card'
import { ExtensionPopupHelp } from '@/components/extension-popup-help'
import { FileRootsHelp } from '@/components/file-roots-help'
import { HandoffCard, handoffStep } from '@/components/handoff-card'
import { commandLabel, displayToolLabel, toolCallLabel } from '@/components/labels'
import { type ApprovalChoice, ApprovalRequest } from '@/components/lime/ai/approval-request'
import { ChatInput } from '@/components/lime/ai/chat-input'
import { FollowUps } from '@/components/lime/ai/follow-ups'
import { Message } from '@/components/lime/ai/message'
import { ToolCall, type ToolCallStatus } from '@/components/lime/ai/tool-call'
import { Icon, Idea, MagicWand } from '@/components/lime/icon'
import { Spinner } from '@/components/lime/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/lime/ui/collapsible'
import { Markdown } from '@/components/markdown'
import { Notice } from '@/components/notice'
import { TailoredCvCard } from '@/components/tailored-cv-card'
import { type BrowseRequest, browseRequest } from '@/lib/browse/actions'
import { blockedByExtensionPopup } from '@/lib/browse/extension-popup'
import { uploadOutsideFileRoots } from '@/lib/browse/file-roots'
import { isHandoff, waitingHandoffs } from '@/lib/browse/handoff'
import { answerRequest } from '@/lib/browse/log'
import type { ChatsAction } from '@/lib/chat/chats'
import { commandOfChatMessage } from '@/lib/chat/commands'
import type { ChatMessage, ChatPart, ChatState, PermissionRequest } from '@/lib/chat/state'
import { isFollowUps, latestFollowUps } from '@/lib/conversations'
import type { CvActions } from '@/lib/cv/use-cv-actions'
import { findCardTool } from '@/lib/display-tools'
import { showAnalysisInput } from '@/lib/display-tools/analysis'
import { requestFileInput, showBaseCvInput, showTailoredCvInput } from '@/lib/display-tools/cv'
import { showCvReviewInput } from '@/lib/display-tools/review'
import type { Connection, OpencodeClient } from '@/lib/opencode/client'
import { interruptSession, loadChat, sendPrompt } from '@/lib/opencode/sessions'
import { useStickyPadding } from '@/lib/use-sticky-padding'

/** What the conversation's steps do with it. */
export interface ChatViewHandle {
  /** Scrolls to the element of a step: its command's message or its card. */
  scrollToStep: (id: string) => void
}

/** A tool call: a display tool's card once its input is valid, otherwise what was called and what it returned. */
function ToolPart({
  part,
  answered,
  cv,
  directory,
  extensionPopupHelp,
}: {
  part: Extract<ChatPart, { type: 'tool' }>
  answered: boolean
  cv: CvActions
  directory: string
  /** The latest step of the message that another extension's frame blocked: explains it. */
  extensionPopupHelp: boolean
}) {
  if (isHandoff(part)) {
    const step = handoffStep(part)
    return (
      <ToolCall
        status={step.status}
        label={step.label}
        statusLabel={toolStatusLabel(step.status)}
        detail={part.error}
      />
    )
  }
  const display = findCardTool(part.name)
  if (part.state === 'completed') {
    if (display === 'show_analysis') {
      const analysis = showAnalysisInput.safeParse(part.input)
      if (analysis.success)
        return <AnalysisCard analysis={analysis.data} onTailor={cv.onTailor} busy={cv.busy} />
    } else if (display === 'request_file') {
      const request = requestFileInput.safeParse(part.input)
      if (request.success)
        return <RequestFileCard request={request.data} answered={answered} cv={cv} />
    } else if (display === 'show_base_cv') {
      const proposal = showBaseCvInput.safeParse(part.input)
      if (proposal.success) return <BaseCvCard proposal={proposal.data} cv={cv} />
    } else if (display === 'show_cv_review') {
      const review = showCvReviewInput.safeParse(part.input)
      if (review.success) return <CvReviewCard review={review.data} answered={answered} cv={cv} />
    } else if (display === 'show_tailored_cv') {
      const proposal = showTailoredCvInput.safeParse(part.input)
      if (proposal.success)
        return <TailoredCvCard proposal={proposal.data} answered={answered} cv={cv} />
    }
  }
  const status: ToolCallStatus =
    part.state === 'error' ? 'failed' : part.state === 'completed' ? 'done' : 'running'
  const { label, detail } = display
    ? { label: displayToolLabel(display), detail: undefined }
    : toolCallLabel(part.name, part.input)
  const call = (
    <ToolCall
      status={status}
      label={label}
      statusLabel={toolStatusLabel(status)}
      detail={part.error ?? detail}
    />
  )
  if (status === 'failed' && uploadOutsideFileRoots(part.name, part.error))
    return (
      <div className="flex flex-col gap-3">
        {call}
        <FileRootsHelp directory={directory} retry />
      </div>
    )
  if (extensionPopupHelp)
    return (
      <div className="flex flex-col gap-3">
        {call}
        <ExtensionPopupHelp />
      </div>
    )
  return call
}

function toolStatusLabel(status: ToolCallStatus): string {
  switch (status) {
    case 'running':
      return i18n.t('tools.running')
    case 'done':
      return i18n.t('tools.completed')
    case 'failed':
      return i18n.t('tools.error')
  }
}

/** The model's reasoning: open while it thinks, closed after. */
function Reasoning({ text, streaming }: { text: string; streaming: boolean }) {
  const [open, setOpen] = useState(streaming)
  const [wasStreaming, setWasStreaming] = useState(streaming)
  if (wasStreaming !== streaming) {
    setWasStreaming(streaming)
    setOpen(streaming)
  }
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="w-fit justify-start text-fg-2">
        <span className="flex items-center gap-2">
          <Icon icon={Idea} />
          {streaming ? i18n.t('chat.thinking') : i18n.t('chat.reasoning')}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="ps-6 text-sm text-fg-2">
        <Markdown isAnimating={streaming}>{text}</Markdown>
      </CollapsibleContent>
    </Collapsible>
  )
}

function ChatMessageView({
  message,
  answered,
  cv,
  directory,
}: {
  message: ChatMessage
  /** The user sent a message after this one. */
  answered: boolean
  cv: CvActions
  directory: string
}) {
  // The follow-ups show under the latest answer.
  const parts = message.parts.filter((part) => !isFollowUps(part))
  if (parts.length === 0) return null
  // Another extension's frame fails every browse call in the tab until the user acts: one explanation is enough.
  const blocked = parts.findLast(
    (part) => part.type === 'tool' && blockedByExtensionPopup(part.name, part.error),
  )?.id
  if (message.role === 'user') {
    // A command's message is its whole template: the panel shows what the user asked.
    const command = commandOfChatMessage(message)
    return (
      <Message from="user" data-step={message.id}>
        {command ? (
          <span className="flex items-center gap-2 text-sm font-medium">
            <Icon icon={MagicWand} />
            {commandLabel(command.name)}
          </span>
        ) : (
          <span className="whitespace-pre-wrap">
            {parts.map((part) => (part.type === 'text' ? part.text : '')).join('')}
          </span>
        )}
      </Message>
    )
  }
  return (
    <Message from="assistant" name={i18n.t('chat.assistant')}>
      <div className="flex flex-col gap-3">
        {parts.map((part) => {
          switch (part.type) {
            case 'text':
              return (
                <Markdown key={part.id} isAnimating={part.streaming}>
                  {part.text}
                </Markdown>
              )
            case 'reasoning':
              return <Reasoning key={part.id} text={part.text} streaming={part.streaming} />
            case 'tool':
              return (
                <div key={part.id} data-step={part.id}>
                  <ToolPart
                    part={part}
                    answered={answered}
                    cv={cv}
                    directory={directory}
                    extensionPopupHelp={part.id === blocked}
                  />
                </div>
              )
          }
        })}
      </div>
    </Message>
  )
}

function PermissionCard({
  request,
  pending,
  onReply,
}: {
  request: PermissionRequest
  pending?: ApprovalChoice
  onReply: (choice: ApprovalChoice) => void
}) {
  return (
    <ApprovalRequest
      title={i18n.t('permissions.title', [request.action])}
      reason={i18n.t('permissions.reason')}
      pending={pending}
      onApprove={() => onReply('approve')}
      onDecline={() => onReply('decline')}
      labels={{ approve: i18n.t('permissions.allowOnce'), decline: i18n.t('permissions.deny') }}
    >
      {request.resources.length > 0 && (
        <ul className="font-mono text-sm break-all text-fg-2">
          {request.resources.map((resource) => (
            <li key={resource}>{resource}</li>
          ))}
        </ul>
      )}
    </ApprovalRequest>
  )
}

function usageText(usage: NonNullable<ChatState['usage']>): string | undefined {
  const { input, output, reasoning, cache } = usage.tokens
  const tokens = input + output + reasoning + cache.read + cache.write
  if (tokens === 0) return undefined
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
  return cost ? i18n.t('chat.usageWithCost', [count, cost]) : i18n.t('chat.usage', [count])
}

/**
 * The chat of one opencode session with the `opentowork` agent. `chat` comes from the panel's event stream; when it is
 * missing, the chat is read from the session's history. A chat without a session gets one with its first message.
 */
export function ChatView({
  connection,
  client,
  directory,
  folder,
  sessionID,
  chat,
  dispatch,
  createSession,
  onSessionLost,
  cv,
  emptyAction,
  followUp,
  footer,
  autoApproved,
  onAllowApplication,
  ref,
}: {
  connection: Connection
  client: OpencodeClient
  directory: string
  /** The folder of the conversation's posting, whose `actions.jsonl` logs the browser actions; none for the general chat. */
  folder?: string
  sessionID: string | null
  chat: ChatState | undefined
  dispatch: Dispatch<ChatsAction>
  /** Creates the session, puts its empty chat in `chats` and remembers it. */
  createSession: () => Promise<string>
  /** opencode no longer has the session. */
  onSessionLost: (sessionID: string) => void
  cv: CvActions
  /** Shown under the empty chat's text. */
  emptyAction?: ReactNode
  /** A follow-up of the panel's, first among the agent's. */
  followUp?: { label: string; onSelect: () => void }
  /** Shown under the follow-ups. */
  footer?: ReactNode
  /** The requests "Auto-approve minor actions" answers: no card. */
  autoApproved: ReadonlySet<string>
  /** Turns "Auto-approve minor actions" on for the conversation's application; none in the general chat. */
  onAllowApplication?: () => Promise<void>
  ref?: Ref<ChatViewHandle>
}) {
  const [text, setText] = useState('')
  const conversation = useRef<ConversationHandle>(null)
  const content = useRef<HTMLDivElement>(null)
  const composer = useStickyPadding('bottom')
  useImperativeHandle(ref, () => ({
    scrollToStep(id) {
      const target = content.current?.querySelector(`[data-step="${CSS.escape(id)}"]`)
      if (!target) return
      // Leaves the latest message, which the conversation would otherwise scroll back to.
      conversation.current?.stopScroll()
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
  }))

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
  })
  const stop = useMutation({ mutationFn: (id: string) => interruptSession(client, id) })
  const reply = useMutation({
    mutationFn: async ({
      request,
      choice,
      browse,
    }: {
      request: PermissionRequest
      choice: ApprovalChoice
      browse?: BrowseRequest
    }) => {
      const sessionID = chat?.sessionID ?? ''
      await answerRequest(client, {
        directory,
        folder,
        sessionID,
        request,
        decision: choice === 'decline' ? 'reject' : 'once',
        browse,
        onReplied: () => dispatch({ type: 'answered', sessionID, requestID: request.id }),
      })
      if (choice === 'approveAlways') await onAllowApplication?.()
    },
  })

  const messages = chat?.messages ?? []
  const lastUserMessage = messages.findLastIndex((message) => message.role === 'user')
  const running = chat?.running ?? false
  const streaming = messages.some((message) =>
    message.parts.some((part) => part.type !== 'tool' && part.streaming),
  )
  const error = send.error ?? stop.error ?? reply.error ?? history.error
  const requests = chat?.permissions.filter((request) => !autoApproved.has(request.id)) ?? []
  // A handoff of a chat that stopped waits on nothing.
  const handoffs = running ? waitingHandoffs(messages) : []
  const waiting = requests.length > 0 || handoffs.length > 0
  const idle = !running && !send.isPending
  const followUps = idle ? latestFollowUps(messages) : []
  const chip = idle ? followUp?.label : undefined
  const suggestions = chip
    ? [chip, ...followUps.filter((suggestion) => suggestion !== chip)]
    : followUps
  const usage = chat?.usage && usageText(chat.usage)

  return (
    <Conversation ref={conversation}>
      <ConversationContent ref={content}>
        {messages.length === 0 ? (
          <ConversationEmptyState
            title={i18n.t('chat.emptyTitle')}
            description={i18n.t('chat.emptyDescription')}
          >
            {emptyAction}
          </ConversationEmptyState>
        ) : (
          messages.map((message, index) => (
            <ChatMessageView
              key={message.id}
              message={message}
              answered={index < lastUserMessage}
              cv={cv}
              directory={directory}
            />
          ))
        )}
        {running && !streaming && !waiting && (
          <p className="flex items-center gap-2 text-sm text-fg-2">
            <Spinner />
            {i18n.t('chat.working')}
          </p>
        )}
        {chat?.outcome?.type === 'interrupted' && (
          <p className="text-sm text-fg-2">{i18n.t('chat.stopped')}</p>
        )}
        {chat?.outcome?.type === 'failed' && (
          <Notice tone="danger">
            <p>{i18n.t('chat.failed', [chat.outcome.message])}</p>
          </Notice>
        )}
        {requests.map((request) => {
          const browse = browseRequest(request, messages)
          const pending =
            reply.isPending && reply.variables.request.id === request.id
              ? reply.variables.choice
              : undefined
          const onReply = (choice: ApprovalChoice) => reply.mutate({ request, choice, browse })
          return browse ? (
            <BrowseActionCard
              key={request.id}
              request={browse}
              pending={pending}
              onReply={onReply}
              allowApplication={onAllowApplication !== undefined}
            />
          ) : (
            <PermissionCard
              key={request.id}
              request={request}
              pending={pending}
              onReply={onReply}
            />
          )
        })}
        {handoffs.map((handoff) => (
          <HandoffCard key={handoff.id} handoff={handoff} />
        ))}
      </ConversationContent>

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

      {/* No background: the conversation shows around the follow-ups and the field as it scrolls behind. */}
      <div ref={composer} className="sticky bottom-0 z-10 flex flex-col gap-2 pt-2 pb-4">
        <ConversationScrollButton className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2" />
        <FollowUps
          suggestions={suggestions}
          onSelect={(suggestion) =>
            suggestion === chip ? followUp?.onSelect() : send.mutate(suggestion)
          }
          labels={{ group: i18n.t('chat.followUps') }}
        />
        {footer}
        <ChatInput
          value={text}
          onValueChange={setText}
          onSubmit={(prompt) =>
            // The field clears on submit: a prompt that fails to send comes back, before what was typed since.
            send.mutate(prompt, {
              onError: () => setText((typed) => (typed.trim() ? `${prompt}\n${typed}` : prompt)),
            })
          }
          pending={send.isPending}
          className="shadow-menu"
          status={
            usage && (
              <span className="px-1 text-xs whitespace-nowrap text-fg-3 tabular-nums">{usage}</span>
            )
          }
          placeholder={i18n.t('chat.placeholder')}
          running={running && chat !== undefined}
          onStop={() => chat && stop.mutate(chat.sessionID)}
          labels={{
            message: i18n.t('chat.message'),
            send: i18n.t('chat.send'),
            stop: i18n.t('chat.stop'),
          }}
        />
      </div>
    </Conversation>
  )
}
