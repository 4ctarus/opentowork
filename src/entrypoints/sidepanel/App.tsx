import { ConnectedView } from '@/components/connected-view'
import { PairingView } from '@/components/pairing-view'
import { connectionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'

export function App() {
  const connection = useStorageItem(connectionItem)
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-4 bg-background p-4 text-sm text-foreground">
      {connection === undefined ? null : connection ? (
        <ConnectedView connection={connection} />
      ) : (
        <PairingView />
      )}
    </main>
  )
}
