import { useQuery } from '@tanstack/react-query'

import { i18n } from '#i18n'
import { BrowserSettings } from '@/components/browser-settings'
import { ConnectionError } from '@/components/connection-error'
import { Button } from '@/components/lime/ui/button'
import { ModelPicker } from '@/components/model-picker'
import { ThemePicker } from '@/components/theme-picker'
import type { Connection, OpencodeClient } from '@/lib/opencode/client'
import { getChatModels } from '@/lib/opencode/client'
import { connectionItem, workspaceItem } from '@/lib/storage'

export function SettingsPanel({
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
  queryKey: readonly unknown[]
}) {
  const models = useQuery({
    queryKey: [...queryKey, 'models'],
    queryFn: () => getChatModels(client),
    // The sheet mounts it each time it opens: the models change only when the user configures opencode.
    staleTime: 5 * 60_000,
  })
  return (
    <div className="flex flex-col gap-6">
      <dl className="flex flex-col gap-3 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-fg-2">{i18n.t('connected.server')}</dt>
          <dd className="font-mono break-all">{connection.serverUrl}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-fg-2">{i18n.t('connected.version')}</dt>
          <dd className="font-mono">{version}</dd>
        </div>
        {directory && (
          <div className="flex flex-col gap-0.5">
            <dt className="text-fg-2">{i18n.t('settings.workspace')}</dt>
            <dd className="font-mono break-all">{directory}</dd>
          </div>
        )}
      </dl>
      {models.isPending ? (
        <p className="text-sm text-fg-2">{i18n.t('models.loading')}</p>
      ) : models.isError ? (
        <ConnectionError
          error={models.error}
          serverUrl={connection.serverUrl}
          onRetry={() => void models.refetch()}
        />
      ) : (
        <ModelPicker data={models.data} onRetry={() => void models.refetch()} />
      )}
      <ThemePicker />
      <BrowserSettings
        client={client}
        directory={directory}
        serverUrl={connection.serverUrl}
        queryKey={queryKey}
      />
      <div className="flex flex-wrap gap-2">
        {directory && (
          <Button variant="outline" size="sm" onClick={() => void workspaceItem.setValue(null)}>
            {i18n.t('settings.changeWorkspace')}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => void connectionItem.setValue(null)}>
          {i18n.t('connected.disconnect')}
        </Button>
      </div>
    </div>
  )
}
