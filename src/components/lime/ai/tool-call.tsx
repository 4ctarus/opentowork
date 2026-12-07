'use client'

import { Checkmark, Icon, WarningFilled } from '../icon'
import { cn } from '../lib/utils'
import { Spinner } from '../ui/button'

type ToolCallStatus = 'running' | 'done' | 'failed'

type ToolCallProps = Omit<React.ComponentProps<'output'>, 'children'> & {
  status: ToolCallStatus
  label: string
  /** The status in words, for screen readers. */
  statusLabel: string
  /** What the call works on, a file name, in mono; once it failed, its message. */
  detail?: string
}

function ToolCall({ status, label, statusLabel, detail, className, ...props }: ToolCallProps) {
  return (
    <output
      data-slot="tool-call"
      data-status={status}
      className={cn(
        'flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-field bg-surface px-3 py-1.5 text-sm',
        className,
      )}
      {...props}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {status === 'running' && <Spinner size={14} className="text-fg-2" />}
        {status === 'done' && <Icon icon={Checkmark} size={16} className="text-success-text" />}
        {status === 'failed' && (
          <Icon icon={WarningFilled} size={16} className="text-danger-text" />
        )}
      </span>
      <span className="sr-only">{statusLabel}: </span>
      <span
        className={cn(
          'min-w-0 truncate font-medium',
          status === 'failed' ? 'text-danger-text' : 'text-fg',
        )}
      >
        {label}
      </span>
      {detail && (
        <span
          className={cn(
            'min-w-0',
            // A failure's message is read in full, under the label.
            status === 'failed'
              ? 'basis-full ps-6.5 break-words whitespace-pre-wrap text-fg-2'
              : 'flex-1 truncate text-end font-mono text-fg-3',
          )}
        >
          {detail}
        </span>
      )}
    </output>
  )
}

export { ToolCall, type ToolCallProps, type ToolCallStatus }
