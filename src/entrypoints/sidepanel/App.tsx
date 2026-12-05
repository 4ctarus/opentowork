import { i18n } from '#i18n'
import { ConnectedView } from '@/components/connected-view'
import { LimePortalProvider } from '@/components/lime/lib/portal'
import { ToastProvider } from '@/components/lime/ui/toast'
import { PairingView } from '@/components/pairing-view'
import { connectionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'

export function App() {
  const connection = useStorageItem(connectionItem)
  return (
    <div className="flex min-h-dvh flex-col bg-page text-fg">
      <LimePortalProvider>
        <ToastProvider closeLabel={i18n.t('common.close')}>
          {connection === undefined ? null : connection ? (
            <ConnectedView connection={connection} />
          ) : (
            <PairingView />
          )}
        </ToastProvider>
      </LimePortalProvider>
    </div>
  )
}
