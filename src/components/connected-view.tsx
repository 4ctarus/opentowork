import { useQuery } from '@tanstack/react-query'
import { type ReactNode, useMemo, useState } from 'react'
import pluginCode from 'virtual:opencode-plugin'

import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { ConnectionError } from '@/components/connection-error'
import { JobSearch } from '@/components/job-search'
import { Button } from '@/components/lime/ui/button'
import { Notice } from '@/components/notice'
import { PanelHeader, type PanelSheet } from '@/components/panel-header'
import { SettingsPanel } from '@/components/settings-panel'
import { WorkspaceSetup } from '@/components/workspace-setup'
import type { Connection, OpencodeClient } from '@/lib/opencode/client'
import { createOpencodeClient, getServerInfo } from '@/lib/opencode/client'
import { isSupportedVersion, MIN_OPENCODE_VERSION } from '@/lib/opencode/version'
import { connectionItem, mainModelItem, workspaceItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'
import { workspaceTemplate } from '@/lib/workspace/templates'
import { prepareWorkspace, WorkspaceError } from '@/lib/workspace/workspace'

type QueryKey = readonly unknown[]

/** A screen before any conversation: the extension's name, Settings when connected, and one task. */
function Screen({ settings, children }: { settings?: ReactNode; children: ReactNode }) {
  const [sheet, setSheet] = useState<PanelSheet | null>(null)
  return (
    <>
      <PanelHeader
        title={i18n.t('extName')}
        sheet={sheet}
        onSheetChange={setSheet}
        settings={settings}
      />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 overflow-y-auto px-4 pt-2 pb-8">
        {children}
      </main>
    </>
  )
}

/** Writes the workspace's files if needed, waits for opencode to load them, then shows the job search. */
function Workspace({
  connection,
  client,
  directory,
  queryKey,
  settings,
}: {
  connection: Connection
  client: OpencodeClient
  directory: string
  queryKey: QueryKey
  settings: ReactNode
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
    return (
      <Screen settings={settings}>
        <p className="text-sm text-fg-2">{i18n.t('workspace.preparing')}</p>
      </Screen>
    )
  if (ready.isError) {
    const { error } = ready
    if (!(error instanceof WorkspaceError))
      return (
        <Screen settings={settings}>
          <ConnectionError
            error={error}
            serverUrl={connection.serverUrl}
            onRetry={() => void ready.refetch()}
          />
        </Screen>
      )
    return (
      <Screen settings={settings}>
        <Notice tone="danger">
          <p>
            {error.code === 'plugin-failed'
              ? i18n.t('workspace.errors.pluginFailed', [error.detail ?? ''])
              : i18n.t('workspace.errors.agentNotLoaded', [directory])}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void ready.refetch()}>
              {i18n.t('connected.retry')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void workspaceItem.setValue(null)}>
              {i18n.t('settings.changeWorkspace')}
            </Button>
          </div>
        </Notice>
      </Screen>
    )
  }
  if (model === undefined) return null
  return (
    <JobSearch
      connection={connection}
      client={client}
      directory={directory}
      model={model}
      queryKey={queryKey}
      settings={settings}
    />
  )
}

export function ConnectedView({ connection }: { connection: Connection }) {
  const client = useMemo(() => createOpencodeClient(connection), [connection])
  const queryKey = useMemo(
    () => ['opencode', connection.serverUrl, connection.token] as const,
    [connection],
  )
  const directory = useStorageItem(workspaceItem)

  const info = useQuery({ queryKey: [...queryKey, 'info'], queryFn: () => getServerInfo(client) })

  if (info.isPending)
    return (
      <Screen>
        <p className="text-sm text-fg-2">{i18n.t('connected.checking')}</p>
      </Screen>
    )
  if (info.isError) {
    return (
      <Screen>
        <ConnectionError
          error={info.error}
          serverUrl={connection.serverUrl}
          onRetry={() => void info.refetch()}
        />
      </Screen>
    )
  }
  if (!isSupportedVersion(info.data.version)) {
    return (
      <Screen>
        <Notice tone="danger">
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
      </Screen>
    )
  }

  const settings = (
    <SettingsPanel
      connection={connection}
      version={info.data.version}
      directory={directory}
      client={client}
      queryKey={queryKey}
    />
  )
  if (directory === undefined) return null
  if (directory === null)
    return (
      <Screen settings={settings}>
        <WorkspaceSetup client={client} queryKey={queryKey} />
      </Screen>
    )
  return (
    <Workspace
      connection={connection}
      client={client}
      directory={directory}
      queryKey={queryKey}
      settings={settings}
    />
  )
}
