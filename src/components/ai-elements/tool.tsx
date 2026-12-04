import {
  CheckCircleIcon,
  ChevronDownIcon,
  CircleIcon,
  ClockIcon,
  WrenchIcon,
  XCircleIcon,
} from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

import { i18n } from '#i18n'
import { Badge } from '@/components/ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

// After AI Elements (https://elements.ai-sdk.dev/components/tool), with opencode's tool states.

export type ToolState = 'pending' | 'running' | 'completed' | 'error'

export type ToolProps = ComponentProps<typeof Collapsible>

export const Tool = ({ className, ...props }: ToolProps) => (
  <Collapsible className={cn('group not-prose w-full rounded-md border', className)} {...props} />
)

const statusIcons: Record<ToolState, ReactNode> = {
  pending: <CircleIcon className="size-4" />,
  running: <ClockIcon className="size-4 animate-pulse" />,
  completed: <CheckCircleIcon className="size-4 text-green-600" />,
  error: <XCircleIcon className="size-4 text-red-600" />,
}

function statusLabel(state: ToolState): string {
  switch (state) {
    case 'pending':
      return i18n.t('tools.pending')
    case 'running':
      return i18n.t('tools.running')
    case 'completed':
      return i18n.t('tools.completed')
    case 'error':
      return i18n.t('tools.error')
  }
}

export type ToolHeaderProps = ComponentProps<typeof CollapsibleTrigger> & {
  title: string
  state: ToolState
}

export const ToolHeader = ({ className, title, state, ...props }: ToolHeaderProps) => (
  <CollapsibleTrigger
    className={cn('flex w-full items-center justify-between gap-4 p-3', className)}
    {...props}
  >
    <div className="flex min-w-0 items-center gap-2">
      <WrenchIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate text-sm font-medium">{title}</span>
      <Badge className="gap-1.5 rounded-full text-xs" variant="secondary">
        {statusIcons[state]}
        {statusLabel(state)}
      </Badge>
    </div>
    <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform in-data-panel-open:rotate-180" />
  </CollapsibleTrigger>
)

export type ToolContentProps = ComponentProps<typeof CollapsibleContent>

export const ToolContent = ({ className, ...props }: ToolContentProps) => (
  <CollapsibleContent
    className={cn('space-y-4 p-3 pt-0 text-popover-foreground', className)}
    {...props}
  />
)

export const ToolSection = ({
  className,
  title,
  tone = 'default',
  children,
  ...props
}: ComponentProps<'div'> & { title: string; tone?: 'default' | 'error' }) => (
  <div className={cn('space-y-2 overflow-hidden', className)} {...props}>
    <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h4>
    <pre
      className={cn(
        'overflow-x-auto rounded-md p-2 text-xs whitespace-pre-wrap',
        tone === 'error' ? 'bg-destructive/10 text-destructive' : 'bg-muted/50 text-foreground',
      )}
    >
      {children}
    </pre>
  </div>
)
