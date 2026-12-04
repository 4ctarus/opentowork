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
