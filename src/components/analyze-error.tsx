import { i18n } from '#i18n'
import { ConnectionError } from '@/components/connection-error'
import { Button } from '@/components/lime/ui/button'
import { Notice } from '@/components/notice'
import { ReadTabError } from '@/lib/posting/tab'

function readErrorMessage(error: ReadTabError): string {
  switch (error.code) {
    case 'no-access':
      return i18n.t('page.errors.noAccess')
    case 'not-a-web-page':
      return i18n.t('page.errors.notWebPage')
    case 'unreadable':
      return i18n.t('page.errors.unreadable')
    case 'empty':
      return i18n.t('page.errors.empty')
  }
}

/** Why the posting of the tab could not be analyzed, and what to do about it. */
export function AnalyzeError({
  error,
  serverUrl,
  onRetry,
  onAllowAllSites,
}: {
  error: Error
  serverUrl: string
  onRetry: () => void
  onAllowAllSites: () => void
}) {
  if (!(error instanceof ReadTabError))
    return <ConnectionError error={error} serverUrl={serverUrl} onRetry={onRetry} />
  return (
    <Notice tone={error.code === 'no-access' ? 'info' : 'danger'}>
      <p>{readErrorMessage(error)}</p>
      {error.code === 'no-access' && (
        <Button size="sm" variant="outline" className="self-start" onClick={onAllowAllSites}>
          {i18n.t('page.allowAllSites')}
        </Button>
      )}
    </Notice>
  )
}
