import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { ModelPicker } from '@/components/model-picker'
import { Notice } from '@/components/notice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import type { Connection } from '@/lib/opencode/client'
import {
  createOpencodeClient,
  getChatModels,
  getServerInfo,
  OpencodeError,
} from '@/lib/opencode/client'
import { isSupportedVersion, MIN_OPENCODE_VERSION } from '@/lib/opencode/version'
import { connectionItem } from '@/lib/storage'

function disconnect() {
  void connectionItem.setValue(null)
}

function ConnectionError({
  error,
  serverUrl,
  onRetry,
}: {
  error: Error
  serverUrl: string
  onRetry: () => void
}) {
  const code = error instanceof OpencodeError ? error.code : 'unexpected-response'
  if (code === 'unauthorized') {
    return (
      <Notice variant="destructive">
        <p>{i18n.t('connected.unauthorized')}</p>
        <Button size="sm" className="self-start" onClick={disconnect}>
          {i18n.t('connected.pairAgain')}
        </Button>
      </Notice>
    )
  }
  return (
    <Notice variant="destructive">
      {code === 'unreachable' ? (
        <>
          <p>{i18n.t('connected.unreachable', [serverUrl])}</p>
          <Command>opencode service start</Command>
        </>
      ) : (
        <p>{i18n.t('connected.unexpectedResponse')}</p>
      )}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={onRetry}>
          {i18n.t('connected.retry')}
        </Button>
        <Button size="sm" variant="ghost" onClick={disconnect}>
          {i18n.t('connected.disconnect')}
        </Button>
      </div>
    </Notice>
  )
}

export function ConnectedView({ connection }: { connection: Connection }) {
  const client = useMemo(() => createOpencodeClient(connection), [connection])
  const key = ['opencode', connection.serverUrl, connection.token] as const

  const info = useQuery({ queryKey: [...key, 'info'], queryFn: () => getServerInfo(client) })
  const supported = info.data ? isSupportedVersion(info.data.version) : false
  const models = useQuery({
    queryKey: [...key, 'models'],
    queryFn: () => getChatModels(client),
    enabled: supported,
  })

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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{i18n.t('connected.title')}</CardTitle>
        <CardAction>
          <Badge variant={supported ? 'secondary' : 'destructive'}>{info.data.version}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">{i18n.t('connected.server')}</dt>
          <dd className="truncate font-mono text-xs leading-5">{connection.serverUrl}</dd>
        </dl>
        {!supported ? (
          <Notice variant="destructive">
            <p>{i18n.t('connected.unsupported', [info.data.version, MIN_OPENCODE_VERSION])}</p>
            <Command>opencode upgrade</Command>
          </Notice>
        ) : models.isPending ? (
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
      <CardFooter>
        <Button variant="ghost" size="sm" onClick={disconnect}>
          {i18n.t('connected.disconnect')}
        </Button>
      </CardFooter>
    </Card>
  )
}
