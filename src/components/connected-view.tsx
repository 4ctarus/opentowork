import { useQuery } from '@tanstack/react-query'
import { SettingsIcon, SquarePenIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import pluginCode from 'virtual:opencode-plugin'

import { i18n } from '#i18n'
import { ChatView } from '@/components/chat-view'
import { Command } from '@/components/command'
import { ConnectionError } from '@/components/connection-error'
import { ModelPicker } from '@/components/model-picker'
import { Notice } from '@/components/notice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { WorkspaceSetup } from '@/components/workspace-setup'
import type { Connection, OpencodeClient } from '@/lib/opencode/client'
import { createOpencodeClient, getChatModels, getServerInfo } from '@/lib/opencode/client'
import { isSupportedVersion, MIN_OPENCODE_VERSION } from '@/lib/opencode/version'
import { chatSessionItem, connectionItem, mainModelItem, workspaceItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'
import { workspaceTemplate } from '@/lib/workspace/templates'
import { prepareWorkspace, WorkspaceError } from '@/lib/workspace/workspace'

type QueryKey = readonly unknown[]

function Settings({
  connection,
  version,
  directory,
  client,
  queryKey,
}: {
  connection: Connection
  version: string
  directory: string | null | undefined
  client: OpencodeClient
  queryKey: QueryKey
}) {
  const models = useQuery({
    queryKey: [...queryKey, 'models'],
    queryFn: () => getChatModels(client),
  })
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>{i18n.t('settings.title')}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">{i18n.t('connected.server')}</dt>
          <dd className="truncate font-mono text-xs leading-5">{connection.serverUrl}</dd>
          <dt className="text-muted-foreground">{i18n.t('connected.version')}</dt>
          <dd className="font-mono text-xs leading-5">{version}</dd>
          {directory && (
            <>
              <dt className="text-muted-foreground">{i18n.t('settings.workspace')}</dt>
              <dd className="font-mono text-xs leading-5 break-all">{directory}</dd>
            </>
          )}
        </dl>
        {models.isPending ? (
          <p className="text-muted-foreground">{i18n.t('models.loading')}</p>
        ) : models.isError ? (
          <ConnectionError
            error={models.error}
            serverUrl={connection.serverUrl}
            onRetry={() => void models.refetch()}
          />
        ) : (
          <ModelPicker data={models.data} onRetry={() => void models.refetch()} />
        )}
      </CardContent>
      <CardFooter className="flex gap-2">
        {directory && (
          <Button variant="outline" size="sm" onClick={() => void workspaceItem.setValue(null)}>
            {i18n.t('settings.changeWorkspace')}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => void connectionItem.setValue(null)}>
          {i18n.t('connected.disconnect')}
        </Button>
      </CardFooter>
    </Card>
  )
}

/** Writes the workspace's files if needed, waits for opencode to load them, then shows the chat. */
function Workspace({
  connection,
  client,
  directory,
  queryKey,
}: {
  connection: Connection
  client: OpencodeClient
  directory: string
  queryKey: QueryKey
}) {
  const model = useStorageItem(mainModelItem)
  const ready = useQuery({
    queryKey: [...queryKey, 'workspace', directory],
    queryFn: async () => {
      await prepareWorkspace(client, directory, await workspaceTemplate(pluginCode))
      return true
    },
    staleTime: Infinity,
  })

  if (ready.isPending)
    return <p className="text-muted-foreground">{i18n.t('workspace.preparing')}</p>
  if (ready.isError) {
    const { error } = ready
    if (!(error instanceof WorkspaceError))
      return (
        <ConnectionError
          error={error}
          serverUrl={connection.serverUrl}
          onRetry={() => void ready.refetch()}
        />
      )
    return (
      <Notice variant="destructive">
        <p>
          {error.code === 'plugin-failed'
            ? i18n.t('workspace.errors.pluginFailed', [error.detail ?? ''])
            : i18n.t('workspace.errors.agentNotLoaded', [directory])}
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void ready.refetch()}>
            {i18n.t('connected.retry')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void workspaceItem.setValue(null)}>
            {i18n.t('settings.changeWorkspace')}
          </Button>
        </div>
      </Notice>
    )
  }
  if (model === undefined) return null
  return <ChatView connection={connection} client={client} directory={directory} model={model} />
}

export function ConnectedView({ connection }: { connection: Connection }) {
  const client = useMemo(() => createOpencodeClient(connection), [connection])
  const queryKey = ['opencode', connection.serverUrl, connection.token] as const
  const directory = useStorageItem(workspaceItem)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const info = useQuery({ queryKey: [...queryKey, 'info'], queryFn: () => getServerInfo(client) })

  if (info.isPending) return <p className="text-muted-foreground">{i18n.t('connected.checking')}</p>
  if (info.isError) {
    return (
      <ConnectionError
        error={info.error}
        serverUrl={connection.serverUrl}
        onRetry={() => void info.refetch()}
      />
    )
  }
  if (!isSupportedVersion(info.data.version)) {
    return (
      <Notice variant="destructive">
        <p>{i18n.t('connected.unsupported', [info.data.version, MIN_OPENCODE_VERSION])}</p>
        <Command>opencode upgrade</Command>
        <Button
          size="sm"
          variant="ghost"
          className="self-start"
          onClick={() => void connectionItem.setValue(null)}
        >
          {i18n.t('connected.disconnect')}
        </Button>
      </Notice>
    )
  }

  return (
    <>
      <header className="flex items-center gap-2">
        <h1 className="font-heading font-medium">{i18n.t('extName')}</h1>
        <Badge variant="secondary">{i18n.t('connected.badge')}</Badge>
        <div className="ml-auto flex gap-1">
          {directory && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={i18n.t('chat.newChat')}
              title={i18n.t('chat.newChat')}
              onClick={() => void chatSessionItem.setValue(null)}
            >
              <SquarePenIcon />
            </Button>
          )}
          <Button
            variant={settingsOpen ? 'secondary' : 'ghost'}
            size="icon-sm"
            aria-label={i18n.t('settings.title')}
            title={i18n.t('settings.title')}
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen(!settingsOpen)}
          >
            <SettingsIcon />
          </Button>
        </div>
      </header>
      {settingsOpen && (
        <Settings
          connection={connection}
          version={info.data.version}
          directory={directory}
          client={client}
          queryKey={queryKey}
        />
      )}
      {directory === undefined ? null : directory === null ? (
        <WorkspaceSetup client={client} queryKey={queryKey} />
      ) : (
        <Workspace
          connection={connection}
          client={client}
          directory={directory}
          queryKey={queryKey}
        />
      )}
    </>
  )
}
