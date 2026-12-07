import { i18n } from '#i18n'
import { Button } from '@/components/lime/ui/button'

/** Why another extension's frame blocks browse from a tab, and the setting that keeps that extension out of pages. */
export function ExtensionPopupHelp() {
  return (
    <div className="flex flex-col gap-2 text-sm text-fg-2">
      <p className="wrap-break-word">{i18n.t('browser.extensionPopup.why')}</p>
      <p className="wrap-break-word">{i18n.t('browser.extensionPopup.fix')}</p>
      <Button
        variant="secondary"
        size="sm"
        className="w-fit"
        onClick={() => void browser.tabs.create({ url: 'chrome://extensions' })}
      >
        {i18n.t('browser.extensionPopup.open')}
      </Button>
    </div>
  )
}
