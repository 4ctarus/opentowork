import { BrainIcon, ChevronDownIcon } from 'lucide-react'
import type { ComponentProps } from 'react'
import { useState } from 'react'

import { i18n } from '#i18n'
import { Markdown } from '@/components/markdown'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

// After AI Elements (https://elements.ai-sdk.dev/components/reasoning): open while the model thinks, closed after.

export type ReasoningProps = {
  className?: string
  isStreaming: boolean
  children: string
}

export const Reasoning = ({ className, isStreaming, children }: ReasoningProps) => {
  const [open, setOpen] = useState(isStreaming)
  const [wasStreaming, setWasStreaming] = useState(isStreaming)
  if (wasStreaming !== isStreaming) {
    setWasStreaming(isStreaming)
    setOpen(isStreaming)
  }

  return (
    <Collapsible className={cn('not-prose', className)} onOpenChange={setOpen} open={open}>
      <ReasoningTrigger isStreaming={isStreaming} />
      <CollapsibleContent className="mt-2 border-l-2 pl-3 text-sm text-muted-foreground">
        <Markdown isAnimating={isStreaming}>{children}</Markdown>
      </CollapsibleContent>
    </Collapsible>
  )
}

const ReasoningTrigger = ({
  className,
  isStreaming,
  ...props
}: ComponentProps<typeof CollapsibleTrigger> & { isStreaming: boolean }) => (
  <CollapsibleTrigger
    className={cn(
      'flex w-full items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground',
      className,
    )}
    {...props}
  >
    <BrainIcon className="size-4" />
    <span className={cn(isStreaming && 'animate-pulse')}>
      {isStreaming ? i18n.t('chat.thinking') : i18n.t('chat.reasoning')}
    </span>
    <ChevronDownIcon className="size-4 transition-transform in-data-panel-open:rotate-180" />
  </CollapsibleTrigger>
)
