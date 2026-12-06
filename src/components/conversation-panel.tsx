import { type QueryKey, useMutation, useQuery } from '@tanstack/react-query'
import { type ReactNode, useId } from 'react'

import { i18n } from '#i18n'
import { ConnectionError } from '@/components/connection-error'
import { commandLabel, displayToolLabel } from '@/components/labels'
import { Download, Icon, Launch, MagicWand, TaskView } from '@/components/lime/icon'
import { List, ListItem } from '@/components/lime/ui/list'
import { Notice } from '@/components/notice'
import type { ApplicationRecord } from '@/lib/applications'
import { hostOf } from '@/lib/browse/actions'
import type { ChatState } from '@/lib/chat/state'
import {
  type ConversationDocument,
  conversationDocuments,
  conversationSteps,
  documentFileName,
  documentsKey,
  type FileNameWords,
  splitExtension,
  type Step,
} from '@/lib/conversations'
import type { Connection, OpencodeClient } from '@/lib/opencode/client'
import { listWorkspaceFolder, readWorkspaceBlob } from '@/lib/workspace/files'

function fileNameWords(): FileNameWords {
  return {
    posting: i18n.t('documents.fileNames.posting'),
    analysis: i18n.t('documents.fileNames.analysis'),
    cv: i18n.t('documents.fileNames.cv'),
    actions: i18n.t('documents.fileNames.actions'),
    baseCv: i18n.t('documents.fileNames.baseCv'),
    importedCv: i18n.t('documents.fileNames.importedCv'),
    criteria: i18n.t('documents.fileNames.criteria'),
  }
}

/** A file's name on one line: the end of its stem gives way, its extension stays. */
function FileName({ name }: { name: string }) {
  const [stem, extension] = splitExtension(name)
  return (
    <>
      <span className="sr-only">{name}</span>
      <span aria-hidden className="flex min-w-0" title={name}>
        <span className="truncate">{stem}</span>
        <span className="shrink-0">{extension}</span>
      </span>
    </>
  )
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

/**
 * What the conversation is about and what it did and made: its posting, which opens, its steps, which take the
 * conversation to them, and its documents, which download.
 */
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
  const words = fileNameWords()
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
      await saveFile(blob, documentFileName(document, application, words))
    },
    onError: (error) => {
      if (error instanceof MissingFileError) void documents.refetch()
    },
  })

  return (
    <div className="flex flex-col gap-6">
      {application && (
        <section aria-labelledby={`${id}-source`} className="flex flex-col gap-2">
          <h2 id={`${id}-source`} className="text-base font-semibold">
            {i18n.t('source.title')}
          </h2>
          <List className="-mx-4">
            <ListItem
              href={application.url}
              target="_blank"
              chevron={false}
              title={hostOf(application.url)}
              description={application.title}
              trailing={
                <Icon icon={Launch} label={i18n.t('source.newTab')} className="text-fg-2" />
              }
            />
          </List>
        </section>
      )}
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
                title={<FileName name={documentFileName(document, application, words)} />}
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
