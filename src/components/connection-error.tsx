import { i18n } from '#i18n'
import { Command } from '@/components/command'
import { Button } from '@/components/lime/ui/button'
import { Notice } from '@/components/notice'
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
      <Notice tone="danger">
        <p>{i18n.t('connected.unauthorized')}</p>
        <Button size="sm" variant="solid" className="self-start" onClick={disconnect}>
          {i18n.t('connected.pairAgain')}
        </Button>
      </Notice>
    )
  }
  return (
    <Notice tone="danger">
      {code === 'unreachable' ? (
        <>
          <p>{i18n.t('connected.unreachable', [serverUrl])}</p>
          <Command>opencode service start</Command>
        </>
      ) : (
        <p>{i18n.t('connected.unexpectedResponse')}</p>
      )}
      <div className="flex flex-wrap gap-2">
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
