import { storage } from 'wxt/utils/storage'

import type { Connection, ModelRef } from './opencode/client'

/** The paired opencode service: its address and session token. Stays on this computer. */
export const connectionItem = storage.defineItem<Connection | null>('local:connection', {
  fallback: null,
})

/** The main model chosen in the panel; null means opencode's default model. */
export const mainModelItem = storage.defineItem<ModelRef | null>('local:mainModel', {
  fallback: null,
})

/** The workspace folder, on the computer opencode runs on; null until the user chose it. */
export const workspaceItem = storage.defineItem<string | null>('local:workspace', {
  fallback: null,
})

/** The chat the panel shows, with the service and folder it belongs to. */
export const chatSessionItem = storage.defineItem<{
  serverUrl: string
  directory: string
  sessionID: string
} | null>('local:chatSession', { fallback: null })
