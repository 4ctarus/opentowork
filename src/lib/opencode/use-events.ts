import { useEffect, useEffectEvent, useState } from 'react'

import { type Connection, OpencodeError } from './client'
import { type OpencodeEvent, readEvents } from './events'

export type EventStreamStatus = 'connecting' | 'connected' | 'unauthorized'

const MAX_DELAY_MS = 10_000

/**
 * Keeps opencode's event stream open while the panel is, and reopens it when it drops. `onConnected` runs each time
 * the stream opens, so that the caller can catch up on what it missed.
 */
export function useOpencodeEvents(
  connection: Connection,
  types: readonly string[],
  handlers: { onEvent: (event: OpencodeEvent) => void; onConnected: () => void },
): EventStreamStatus {
  const [status, setStatus] = useState<EventStreamStatus>('connecting')
  const onEvent = useEffectEvent(handlers.onEvent)
  const onConnected = useEffectEvent(handlers.onConnected)
  const typeList = types.join(',')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    async function run() {
      let delay = 500
      while (!signal.aborted) {
        setStatus('connecting')
        try {
          await readEvents(connection, {
            types: typeList.split(','),
            signal,
            onEvent: (event) => {
              if (event.type === 'server.connected') {
                delay = 500
                setStatus('connected')
                onConnected()
              } else {
                onEvent(event)
              }
            },
          })
        } catch (error) {
          if (error instanceof OpencodeError && error.code === 'unauthorized') {
            setStatus('unauthorized')
            return
          }
        }
        await new Promise((resolve) => setTimeout(resolve, delay))
        delay = Math.min(delay * 2, MAX_DELAY_MS)
      }
    }

    void run()
    return () => controller.abort()
  }, [connection, typeList])

  return status
}
