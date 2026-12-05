import { type QueryKey, useMutation, useQuery } from '@tanstack/react-query'
import { type ReactNode, useId } from 'react'

import { i18n } from '#i18n'
import { ConnectionError } from '@/components/connection-error'
import { commandLabel, displayToolLabel, formatDateTime } from '@/components/labels'
import { Download, Icon, MagicWand, TaskView } from '@/components/lime/icon'
import { List, ListItem } from '@/components/lime/ui/list'
import { Notice } from '@/components/notice'
import type { ApplicationRecord } from '@/lib/applications'
import type { ChatState } from '@/lib/chat/state'
import {
  type ConversationDocument,
  conversationDocuments,
  conversationSteps,
  documentsKey,
  type Step,
} from '@/lib/conversations'
import type { Connection, OpencodeClient } from '@/lib/opencode/client'
import { listWorkspaceFolder, readWorkspaceBlob } from '@/lib/workspace/files'

function documentTitle(document: ConversationDocument): string {
  switch (document.kind) {
    case 'posting':
      return i18n.t('documents.posting')
    case 'posting-details':
      return i18n.t('documents.postingDetails')
    case 'analysis':
      return i18n.t('documents.analysis')
    case 'actions':
      return i18n.t('documents.actions')
    case 'base-cv':
      return i18n.t('documents.baseCv')
    case 'imported-cv':
      return i18n.t('documents.importedCv')
    case 'criteria':
      return i18n.t('documents.criteria')
    case 'previous-cv':
      return i18n.t('documents.previousCv', [formatDateTime(document.replacedAt)])
    case 'file':
      return document.name
  }
}

function stepTitle(step: Step): string {
  return step.kind === 'command' ? commandLabel(step.name) : displayToolLabel(step.name)
}

/** Saves a workspace file to the user's downloads, byte for byte. */
async function saveFile(blob: Blob, name: string) {
  // An opaque type: the browser saves the file and never renders it.
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

class MissingFileError extends Error {}

/** What the conversation did and made: its steps, which take the conversation to them, and its documents, which download. */
export function ConversationPanel({
  connection,
  queryKey,
  client,
  directory,
  application,
  chat,
  actions,
  onStep,
}: {
  connection: Connection
  /** The prefix of the connection's queries. */
  queryKey: QueryKey
  client: OpencodeClient
  directory: string
  /** The conversation's posting; none for the general chat. */
  application: ApplicationRecord | undefined
  chat: ChatState | undefined
  /** Shown under the documents. */
  actions?: ReactNode
  onStep: (step: Step) => void
}) {
  const id = useId()
  const steps = conversationSteps(chat)
  const documents = useQuery({
    // Read again as turns start and end: the agent and the panel write files around them.
    queryKey: documentsKey(queryKey, { directory, folder: application?.folder ?? null }),
    queryFn: () =>
      conversationDocuments((path) => listWorkspaceFolder(client, directory, path), application),
  })
  const download = useMutation({
    mutationFn: async (document: ConversationDocument) => {
      const blob = await readWorkspaceBlob(client, directory, document.path)
      if (!blob) throw new MissingFileError()
      await saveFile(blob, document.name)
    },
    onError: (error) => {
      if (error instanceof MissingFileError) void documents.refetch()
    },
  })

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby={`${id}-steps`} className="flex flex-col gap-2">
        <h2 id={`${id}-steps`} className="text-base font-semibold">
          {i18n.t('steps.title')}
        </h2>
        {steps.length === 0 ? (
          <p className="text-sm text-fg-2">{i18n.t('steps.none')}</p>
        ) : (
          <List className="-mx-4">
            {steps.map((step) => (
              <ListItem
                key={step.id}
                leading={
                  <Icon
                    icon={step.kind === 'command' ? MagicWand : TaskView}
                    className="text-fg-2"
                  />
                }
                title={stepTitle(step)}
                onClick={() => onStep(step)}
              />
            ))}
          </List>
        )}
      </section>

      <section aria-labelledby={`${id}-documents`} className="flex flex-col gap-2">
        <h2 id={`${id}-documents`} className="text-base font-semibold">
          {i18n.t('documents.title')}
        </h2>
        {documents.isError ? (
          <ConnectionError
            error={documents.error}
            serverUrl={connection.serverUrl}
            onRetry={() => void documents.refetch()}
          />
        ) : documents.data?.length === 0 ? (
          <p className="text-sm text-fg-2">{i18n.t('documents.none')}</p>
        ) : (
          <List className="-mx-4">
            {documents.data?.map((document) => (
              <ListItem
                key={document.path}
                title={documentTitle(document)}
                description={document.kind === 'file' ? undefined : document.name}
                trailing={<Icon icon={Download} label={i18n.t('documents.download')} />}
                disabled={download.isPending && download.variables.path === document.path}
                onClick={() => download.mutate(document)}
              />
            ))}
          </List>
        )}
        {download.error &&
          (download.error instanceof MissingFileError ? (
            <Notice tone="danger">
              <p>{i18n.t('documents.missing')}</p>
            </Notice>
          ) : (
            <ConnectionError
              error={download.error}
              serverUrl={connection.serverUrl}
              onRetry={() => download.variables && download.mutate(download.variables)}
            />
          ))}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </section>
    </div>
  )
}
