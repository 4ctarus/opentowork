import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type Ref,
  use,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'

import { i18n } from '#i18n'
import { ArrowDown, Icon } from '@/components/lime/icon'
import { Button } from '@/components/lime/ui/button'
import { Empty, EmptyActions, EmptyDescription, EmptyTitle } from '@/components/lime/ui/empty'
import { cn } from '@/lib/utils'

// After AI Elements (https://elements.ai-sdk.dev/components/conversation), on the page's scroll rather than a box's.

/** How close to the bottom of the page still counts as at the bottom, in pixels. */
const AT_BOTTOM = 70

function pageAtBottom(): boolean {
  const page = document.documentElement
  return page.scrollHeight - page.scrollTop - page.clientHeight <= AT_BOTTOM
}

export interface ConversationHandle {
  /** Stops following new messages, until the user is back at the bottom. */
  stopScroll: () => void
}

const ConversationContext = createContext<{
  atBottom: boolean
  scrollToBottom: () => void
} | null>(null)

/**
 * While the user is at the bottom of the page, new messages and growing answers keep it there; scrolling up stops
 * that until they are back at the bottom.
 */
export const Conversation = ({
  className,
  children,
  ref,
  ...props
}: Omit<ComponentProps<'div'>, 'ref'> & { ref?: Ref<ConversationHandle> }) => {
  const following = useRef(true)
  const [atBottom, setAtBottom] = useState(true)

  useEffect(() => {
    const page = document.documentElement
    let lastTop = page.scrollTop
    const sync = () => {
      const bottom = pageAtBottom()
      // Scrolling up is the user's: a growing page or a scroll to the bottom only goes down.
      if (page.scrollTop < lastTop) following.current = false
      if (bottom) following.current = true
      lastTop = page.scrollTop
      setAtBottom(bottom)
    }
    const follow = () => {
      if (following.current) page.scrollTop = page.scrollHeight
      sync()
    }
    // The page grows with the messages, and with what is around them.
    const resizes = new ResizeObserver(follow)
    resizes.observe(document.body)
    window.addEventListener('scroll', sync, { passive: true })
    return () => {
      resizes.disconnect()
      window.removeEventListener('scroll', sync)
    }
  }, [])

  useImperativeHandle(ref, () => ({
    stopScroll: () => {
      following.current = false
    },
  }))

  const scrollToBottom = () => {
    following.current = true
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })
  }

  return (
    <ConversationContext value={{ atBottom, scrollToBottom }}>
      <div className={cn('flex flex-1 flex-col', className)} {...props}>
        {children}
      </div>
    </ConversationContext>
  )
}

function useConversation() {
  const context = use(ConversationContext)
  if (!context) throw new Error('A part of the conversation is outside its Conversation.')
  return context
}

export const ConversationContent = ({ className, ...props }: ComponentProps<'div'>) => (
  <div role="log" className={cn('flex flex-1 flex-col gap-6 py-4', className)} {...props} />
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

export const ConversationScrollButton = ({ className }: { className?: string }) => {
  const { atBottom, scrollToBottom } = useConversation()
  if (atBottom) return null
  return (
    <Button
      aria-label={i18n.t('chat.scrollToBottom')}
      className={cn('bg-page shadow-menu', className)}
      onClick={scrollToBottom}
      size="icon-sm"
      type="button"
      variant="outline"
    >
      <Icon icon={ArrowDown} />
    </Button>
  )
}
