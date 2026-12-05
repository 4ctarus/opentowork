import { i18n } from '#i18n'
import { ConnectionError } from '@/components/connection-error'
import { Button } from '@/components/lime/ui/button'
import { Notice } from '@/components/notice'
import { ReadTabError, type TabInfo } from '@/lib/posting/tab'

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

/** The tab the panel can read, and the button that analyzes its posting. */
export function PageBar({
  tab,
  analyzed,
  waiting,
  pending,
  error,
  serverUrl,
  onAnalyze,
  onAllowAllSites,
}: {
  tab: TabInfo
  /** Whether this posting was already analyzed. */
  analyzed: boolean
  /** The agent waits on the user, to approve a request or act in a tab: that card's button is the view's lime action. */
  waiting: boolean
  pending: boolean
  /** The failure of the last analysis of this tab. */
  error: Error | null
  serverUrl: string
  onAnalyze: () => void
  onAllowAllSites: () => void
}) {
  const webPage = tab.url === undefined || /^https?:/.test(tab.url)
  return (
    <section aria-label={i18n.t('page.label')} className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-panel bg-surface py-2 ps-4 pe-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{tab.title || i18n.t('page.thisTab')}</p>
          {tab.url && (
            <p className="truncate text-sm text-fg-3">
              {webPage ? new URL(tab.url).host : i18n.t('page.notWebPage')}
            </p>
          )}
        </div>
        <Button
          size="sm"
          // The lime action of the view, until the posting is analyzed.
          variant={analyzed || waiting ? 'outline' : 'primary'}
          disabled={!webPage}
          pending={pending}
          onClick={onAnalyze}
        >
          {pending
            ? i18n.t('page.reading')
            : analyzed
              ? i18n.t('page.analyzeAgain')
              : i18n.t('page.analyze')}
        </Button>
      </div>
      {error instanceof ReadTabError ? (
        <Notice tone={error.code === 'no-access' ? 'info' : 'danger'}>
          <p>{readErrorMessage(error)}</p>
          {error.code === 'no-access' && (
            <Button size="sm" variant="outline" className="self-start" onClick={onAllowAllSites}>
              {i18n.t('page.allowAllSites')}
            </Button>
          )}
        </Notice>
      ) : (
        error && <ConnectionError error={error} serverUrl={serverUrl} onRetry={onAnalyze} />
      )}
    </section>
  )
}
