import type { ComponentProps, ReactNode } from 'react'
import { StickToBottom, useStickToBottomContext } from 'use-stick-to-bottom'

import { i18n } from '#i18n'
import { ArrowDown, Icon } from '@/components/lime/icon'
import { Button } from '@/components/lime/ui/button'
import { Empty, EmptyActions, EmptyDescription, EmptyTitle } from '@/components/lime/ui/empty'
import { cn } from '@/lib/utils'

// After AI Elements (https://elements.ai-sdk.dev/components/conversation).

export type ConversationProps = ComponentProps<typeof StickToBottom>

export const Conversation = ({ className, ...props }: ConversationProps) => (
  <StickToBottom
    className={cn('relative flex-1 overflow-y-hidden', className)}
    initial="smooth"
    resize="smooth"
    role="log"
    {...props}
  />
)

export type ConversationContentProps = ComponentProps<typeof StickToBottom.Content>

export const ConversationContent = ({ className, ...props }: ConversationContentProps) => (
  <StickToBottom.Content className={cn('flex flex-col gap-6 p-4', className)} {...props} />
)

export const ConversationEmptyState = ({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: ReactNode
}) => (
  <Empty className="py-12">
    <EmptyTitle>{title}</EmptyTitle>
    {description && <EmptyDescription>{description}</EmptyDescription>}
    {children && <EmptyActions>{children}</EmptyActions>}
  </Empty>
)

export const ConversationScrollButton = () => {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext()
  if (isAtBottom) return null
  return (
    <Button
      aria-label={i18n.t('chat.scrollToBottom')}
      className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-page shadow-menu"
      onClick={() => void scrollToBottom()}
      size="icon-sm"
      type="button"
      variant="outline"
    >
      <Icon icon={ArrowDown} />
    </Button>
  )
}
