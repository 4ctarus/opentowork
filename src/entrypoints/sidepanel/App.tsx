import { ConnectedView } from '@/components/connected-view'
import { LimePortalProvider } from '@/components/lime/lib/portal'
import { PairingView } from '@/components/pairing-view'
import { connectionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'

export function App() {
  const connection = useStorageItem(connectionItem)
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-page text-fg">
      <LimePortalProvider>
        {connection === undefined ? null : connection ? (
          <ConnectedView connection={connection} />
        ) : (
          <PairingView />
        )}
      </LimePortalProvider>
    </div>
  )
}
