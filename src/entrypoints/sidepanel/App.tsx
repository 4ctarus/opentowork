import { ConnectedView } from '@/components/connected-view'
import { PairingView } from '@/components/pairing-view'
import { connectionItem } from '@/lib/storage'
import { useStorageItem } from '@/lib/use-storage-item'

export function App() {
  const connection = useStorageItem(connectionItem)
  return (
    <main className="mx-auto flex h-dvh max-w-xl flex-col gap-3 overflow-y-auto bg-background p-3 text-sm text-foreground">
      {connection === undefined ? null : connection ? (
        <ConnectedView connection={connection} />
      ) : (
        <PairingView />
      )}
    </main>
  )
}
