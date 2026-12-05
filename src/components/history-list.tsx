import { i18n } from '#i18n'
import { ConnectionError } from '@/components/connection-error'
import { conversationTitle, formatDateTime } from '@/components/labels'
import { Add, Icon } from '@/components/lime/icon'
import { Button } from '@/components/lime/ui/button'
import { List, ListItem } from '@/components/lime/ui/list'
import type { HistoryEntry } from '@/lib/conversations'

/** The workspace's conversations, newest first, and the button that starts a new one. */
export function HistoryList({
  entries,
  error,
  serverUrl,
  currentSessionID,
  onOpen,
  onNewChat,
  onRetry,
}: {
  /** Undefined while they load. */
  entries: HistoryEntry[] | undefined
  error: Error | null
  serverUrl: string
  currentSessionID: string | null
  onOpen: (entry: HistoryEntry) => void
  onNewChat: () => void
  onRetry: () => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <Button variant="outline" size="sm" className="self-start" onClick={onNewChat}>
        <Icon icon={Add} />
        {i18n.t('chat.newChat')}
      </Button>
      {error ? (
        <ConnectionError error={error} serverUrl={serverUrl} onRetry={onRetry} />
      ) : entries?.length === 0 ? (
        <p className="text-sm text-fg-2">{i18n.t('history.none')}</p>
      ) : (
        <List className="-mx-4">
          {entries?.map((entry) => {
            const current = entry.sessionID === currentSessionID
            return (
              <ListItem
                key={entry.sessionID}
                aria-current={current || undefined}
                className={current ? 'bg-accent-wash' : undefined}
                title={conversationTitle(entry)}
                description={[entry.application?.company, formatDateTime(entry.updated)]
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() => onOpen(entry)}
              />
            )
          })}
        </List>
      )}
    </div>
  )
}
