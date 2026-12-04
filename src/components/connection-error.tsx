import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { Notice } from '@/components/notice'
import { Button } from '@/components/ui/button'
import { OpencodeError, type OpencodeErrorCode } from '@/lib/opencode/client'
import { connectionItem } from '@/lib/storage'

function disconnect() {
  void connectionItem.setValue(null)
}

/** What went wrong talking to opencode, and what the user can do about it. */
export function ConnectionError({
  error,
  serverUrl,
  onRetry,
}: {
  error: Error | OpencodeErrorCode
  serverUrl: string
  onRetry?: () => void
}) {
  const code =
    typeof error === 'string'
      ? error
      : error instanceof OpencodeError
        ? error.code
        : 'unexpected-response'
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
        {onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry}>
            {i18n.t('connected.retry')}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={disconnect}>
          {i18n.t('connected.disconnect')}
        </Button>
      </div>
    </Notice>
  )
}
