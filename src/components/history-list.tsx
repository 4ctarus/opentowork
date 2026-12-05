import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'

import { i18n } from '#i18n'
import { ConnectionError } from '@/components/connection-error'
import { conversationTitle, formatDateTime } from '@/components/labels'
import { Add, Icon, OverflowMenuVertical } from '@/components/lime/icon'
import { Button } from '@/components/lime/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/lime/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/lime/ui/dropdown-menu'
import { Field, FieldLabel } from '@/components/lime/ui/field'
import { Input } from '@/components/lime/ui/input'
import { List, ListItem } from '@/components/lime/ui/list'
import { useToast } from '@/components/lime/ui/toast'
import type { ArchivedConversation } from '@/lib/chat/use-conversations'
import type { HistoryEntry } from '@/lib/conversations'

function RenameForm({
  entry,
  serverUrl,
  onRename,
  onDone,
}: {
  entry: HistoryEntry
  serverUrl: string
  onRename: (entry: HistoryEntry, title: string) => Promise<void>
  onDone: () => void
}) {
  const [title, setTitle] = useState(() => conversationTitle(entry))
  const rename = useMutation({
    mutationFn: () => onRename(entry, title.trim()),
    onSuccess: onDone,
  })
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        rename.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>{i18n.t('history.renameTitle')}</DialogTitle>
      </DialogHeader>
      <Field name="conversation-title">
        <FieldLabel>{i18n.t('history.name')}</FieldLabel>
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoComplete="off"
        />
      </Field>
      {rename.error && <ConnectionError error={rename.error} serverUrl={serverUrl} />}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="ghost" />}>
          {i18n.t('common.cancel')}
        </DialogClose>
        <Button type="submit" disabled={title.trim() === ''} pending={rename.isPending}>
          {i18n.t('history.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The workspace's conversations, newest first, and the button that starts a new one. */
export function HistoryList({
  entries,
  error,
  serverUrl,
  currentSessionID,
  onOpen,
  onNewChat,
  onRename,
  onArchive,
  onRestore,
  onRetry,
}: {
  /** Undefined while they load. */
  entries: HistoryEntry[] | undefined
  error: Error | null
  serverUrl: string
  currentSessionID: string | null
  onOpen: (entry: HistoryEntry) => void
  onNewChat: () => void
  onRename: (entry: HistoryEntry, title: string) => Promise<void>
  onArchive: (entry: HistoryEntry) => Promise<ArchivedConversation>
  onRestore: (archived: ArchivedConversation) => Promise<void>
  onRetry: () => void
}) {
  const toast = useToast()
  // The entry stays while the dialog closes.
  const [renaming, setRenaming] = useState<{ entry: HistoryEntry; open: boolean } | null>(null)
  const closeRename = () => setRenaming((shown) => shown && { ...shown, open: false })
  const restore = useMutation({ mutationFn: onRestore })
  const archive = useMutation({
    mutationFn: onArchive,
    onSuccess: (archived) =>
      toast.show({
        title: i18n.t('history.archived'),
        action: { label: i18n.t('history.undo'), onClick: () => restore.mutate(archived) },
      }),
  })
  const actionError = archive.error ?? restore.error

  return (
    <div className="flex flex-col gap-3">
      <Button variant="outline" size="sm" className="self-start" onClick={onNewChat}>
        <Icon icon={Add} />
        {i18n.t('chat.newChat')}
      </Button>
      {actionError && <ConnectionError error={actionError} serverUrl={serverUrl} />}
      {error ? (
        <ConnectionError error={error} serverUrl={serverUrl} onRetry={onRetry} />
      ) : entries?.length === 0 ? (
        <p className="text-sm text-fg-2">{i18n.t('history.none')}</p>
      ) : (
        <List className="-mx-4">
          {entries?.map((entry) => {
            const current = entry.sessionID === currentSessionID
            const title = conversationTitle(entry)
            return (
              <ListItem
                key={entry.sessionID}
                aria-current={current || undefined}
                className={current ? 'bg-accent-wash' : undefined}
                title={title}
                description={[entry.application?.company, formatDateTime(entry.updated)]
                  .filter(Boolean)
                  .join(' · ')}
                onClick={() => onOpen(entry)}
                menu={
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={i18n.t('history.actions', [title])}
                        />
                      }
                    >
                      <Icon icon={OverflowMenuVertical} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setRenaming({ entry, open: true })}>
                        {i18n.t('history.rename')}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => archive.mutate(entry)}>
                        {i18n.t('history.archive')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                }
              />
            )
          })}
        </List>
      )}
      <Dialog
        open={renaming?.open ?? false}
        onOpenChange={(open) => {
          if (!open) closeRename()
        }}
      >
        <DialogContent size="sm" showClose={false}>
          {renaming && (
            <RenameForm
              key={renaming.entry.sessionID}
              entry={renaming.entry}
              serverUrl={serverUrl}
              onRename={onRename}
              onDone={closeRename}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
