import { useMutation, useQuery } from '@tanstack/react-query'

import { i18n } from '#i18n'
import type { ToolCallStatus } from '@/components/lime/ai/tool-call'
import { Button } from '@/components/lime/ui/button'
import { Card } from '@/components/lime/ui/card'
import { Status } from '@/components/lime/ui/status'
import { hostOf } from '@/lib/browse/actions'
import { type Handoff, handoffOutcome } from '@/lib/browse/handoff'
import type { ChatPart } from '@/lib/chat/state'

/** Brings a tab and its window to the front. */
async function showTab(id: number) {
  const tab = await browser.tabs.update(id, { active: true })
  if (tab?.windowId !== undefined) await browser.windows.update(tab.windowId, { focused: true })
}

/**
 * The agent waits for the user in a tab (`browse_handoff`): what it asks, as browse's card in the tab shows it, and a
 * button that brings the tab to the front, since browse opens its tabs in the background. The button shows only when
 * the tab is in this browser.
 */
export function HandoffCard({ handoff }: { handoff: Handoff }) {
  const { tabId, url, message } = handoff
  const title = i18n.t('handoff.title')
  const found = useQuery({
    queryKey: ['browser-tab', tabId],
    queryFn: ({ queryKey: [, id] }) =>
      typeof id === 'number'
        ? browser.tabs.get(id).then(
            () => true,
            () => false,
          )
        : false,
    enabled: tabId !== undefined,
  })
  const show = useMutation({ mutationFn: showTab, onError: () => void found.refetch() })
  return (
    <Card
      data-slot="handoff"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A group named by its title, as Lime's approval request.
      role="group"
      aria-label={title}
      className="w-full min-w-0 gap-3 p-4"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="min-w-0 font-medium wrap-break-word">{title}</p>
        <p className="truncate text-sm text-fg-2">
          {url ? i18n.t('browseActions.on', [hostOf(url)]) : i18n.t('browseActions.inTab')}
        </p>
      </div>
      {message && (
        <p className="border-s-2 border-line ps-3 text-sm wrap-break-word whitespace-pre-wrap">
          {message}
        </p>
      )}
      <Status status="running" label={i18n.t('handoff.waiting')} />
      {found.data && tabId !== undefined && (
        <Button className="w-full" pending={show.isPending} onClick={() => show.mutate(tabId)}>
          {i18n.t('handoff.show')}
        </Button>
      )}
    </Card>
  )
}

/** A handoff as a step of the conversation: waiting, or how it ended. */
export function handoffStep(part: Extract<ChatPart, { type: 'tool' }>): {
  status: ToolCallStatus
  label: string
} {
  if (part.state === 'error') return { status: 'failed', label: i18n.t('handoff.steps.failed') }
  if (part.state !== 'completed')
    return { status: 'running', label: i18n.t('handoff.steps.waiting') }
  switch (handoffOutcome(part)) {
    case 'timeout':
      return { status: 'failed', label: i18n.t('handoff.steps.timeout') }
    case 'closed':
      return { status: 'failed', label: i18n.t('handoff.steps.closed') }
    case 'cancelled':
      return { status: 'failed', label: i18n.t('handoff.steps.cancelled') }
    case 'continued':
    case undefined:
      return { status: 'done', label: i18n.t('handoff.steps.continued') }
  }
}
