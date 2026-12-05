'use client'

import { useId } from 'react'

import { cn } from '../lib/utils'
import { Button } from '../ui/button'
import { Card } from '../ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible'

// Lime's ApprovalRequest (design.how, version of 2026-11-14), adapted to an assistant that acts in a browser rather
// than moves money: no amount; `warning` takes the place of the line that said the account was short, and leaves
// Approve on; `pending` names the choice on its way, since Decline waits for opencode too; Edit's slot holds an
// optional second approval (`onApproveAlways`), a secondary button with words, and the buttons wrap; the title and a
// reason's source wrap rather than truncate, so an action, a path or an element reads whole. The panel removes the card
// once answered, so it has no approved or declined state.
//
// The assistant asking before it acts: what it wants to do, one line of reason, then Approve and Decline. Approve is
// the lime primary and should be the one glow on the screen. Decline is quiet, never red, since saying no is safe.
//
// reasons adds a small "Why?" under the reason line that opens two or three reasons, each naming where it came from,
// so the person can check it rather than trust it. Closed by default.

type ApprovalReason = {
  /** The reason as a plain sentence. */
  text: string
  /** Where it came from: the page, the files, a rule. */
  source: string
}

type ApprovalChoice = 'approve' | 'approveAlways' | 'decline'

type ApprovalRequestLabels = {
  approve?: string
  approveAlways?: string
  decline?: string
  why?: string
}

const defaultLabels: Required<ApprovalRequestLabels> = {
  approve: 'Approve',
  approveAlways: 'Always approve',
  decline: 'Decline',
  why: 'Why?',
}

type ApprovalRequestProps = Omit<React.ComponentProps<'div'>, 'title'> & {
  /** The action as a verb and its object. */
  title: string
  /** One line on where or why the assistant is asking. */
  reason: string
  /** What to check before approving, under the reason. */
  warning?: string
  /** More reasons behind a "Why?" under the reason line, each with its source. */
  reasons?: ApprovalReason[]
  /** The choice on its way: its button shows a spinner and the others turn off. */
  pending?: ApprovalChoice
  onApprove?: () => void
  /** Approves this one and the ones like it from now on. No button without it. */
  onApproveAlways?: () => void
  onDecline?: () => void
  /** The words on the buttons, for another language or tone. */
  labels?: ApprovalRequestLabels
}

function ApprovalRequest({
  title,
  reason,
  warning,
  reasons,
  pending,
  onApprove,
  onApproveAlways,
  onDecline,
  labels,
  className,
  children,
  ...props
}: ApprovalRequestProps) {
  const words = { ...defaultLabels, ...labels }
  const warningId = useId()
  const blocked = (choice: ApprovalChoice) => pending !== undefined && pending !== choice
  return (
    <Card
      data-slot="approval-request"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Lime names the card as a group; a fieldset is for form fields.
      role="group"
      aria-label={title}
      className={cn('@container w-full min-w-0 gap-3 p-4', className)}
      {...props}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="min-w-0 font-medium wrap-break-word">{title}</p>
        <p className="truncate text-sm text-fg-2">{reason}</p>
        {warning && (
          <p id={warningId} data-slot="approval-warning" className="text-sm text-warn-text">
            {warning}
          </p>
        )}
        {reasons?.length ? <Reasons reasons={reasons} label={words.why} /> : null}
      </div>
      {children}
      <div className="flex min-h-(--control-md) flex-wrap items-center gap-2">
        <Button
          // Three buttons fit side by side from 28rem; below, Approve takes the first row.
          className={cn('min-w-0', onApproveAlways ? 'grow basis-full @md:basis-0' : 'flex-1')}
          pending={pending === 'approve'}
          disabled={blocked('approve')}
          aria-describedby={warning ? warningId : undefined}
          onClick={onApprove}
        >
          {words.approve}
        </Button>
        {onApproveAlways && (
          <Button
            variant="secondary"
            className="grow @md:grow-0"
            pending={pending === 'approveAlways'}
            disabled={blocked('approveAlways')}
            onClick={onApproveAlways}
          >
            {words.approveAlways}
          </Button>
        )}
        <Button
          variant="ghost"
          pending={pending === 'decline'}
          disabled={blocked('decline')}
          onClick={onDecline}
        >
          {words.decline}
        </Button>
      </div>
    </Card>
  )
}

function Reasons({ reasons, label }: { reasons: ApprovalReason[]; label: string }) {
  return (
    <Collapsible data-slot="approval-reasons" className="flex min-w-0 flex-col">
      <CollapsibleTrigger className="w-fit justify-start gap-1 py-1 text-sm text-fg-2">
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="flex flex-col gap-2.5 pt-1.5 pb-1">
          {reasons.map((item) => (
            <li key={item.text} className="flex min-w-0 flex-col gap-0.5 text-sm">
              <span className="text-fg">{item.text}</span>
              <span className="text-xs wrap-anywhere text-fg-3">{item.source}</span>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

export {
  ApprovalRequest,
  type ApprovalChoice,
  type ApprovalRequestProps,
  type ApprovalRequestLabels,
  type ApprovalReason,
}
