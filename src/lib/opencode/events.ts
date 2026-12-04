import { EventSourceParserStream } from 'eventsource-parser/stream'

import { authorizationHeader, type Connection, OpencodeError } from './client'

/** An event of opencode's stream: `{ id, created, type, location?, data }`. */
export interface OpencodeEvent {
  type: string
  data: unknown
}

export interface ReadEventsOptions {
  /** Only these event types, plus `server.connected`, which opencode sends first. */
  types: readonly string[]
  signal: AbortSignal
  onEvent: (event: OpencodeEvent) => void
  fetchImpl?: typeof fetch
}

/**
 * Reads opencode's event stream until it ends or `signal` aborts. Uses `fetch`, because `EventSource` cannot send the
 * authorization header.
 */
export async function readEvents(
  connection: Connection,
  { types, signal, onEvent, fetchImpl = fetch }: ReadEventsOptions,
): Promise<void> {
  const url = new URL('/api/event', connection.serverUrl)
  for (const type of types) url.searchParams.append('types', type)

  let response: Response
  try {
    response = await fetchImpl(url, {
      headers: {
        Authorization: authorizationHeader(connection.token),
        Accept: 'text/event-stream',
      },
      credentials: 'omit',
      signal,
    })
  } catch (error) {
    if (signal.aborted) return
    throw new OpencodeError('unreachable', { cause: error })
  }
  if (response.status === 401) throw new OpencodeError('unauthorized')
  if (!response.ok || !response.body) throw new OpencodeError('unexpected-response')

  const events = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
  try {
    for await (const message of events) {
      const event = parseEvent(message.data)
      if (event) onEvent(event)
    }
  } catch (error) {
    if (signal.aborted) return
    throw new OpencodeError('unreachable', { cause: error })
  }
}

function parseEvent(data: string): OpencodeEvent | undefined {
  try {
    const event: unknown = JSON.parse(data)
    if (
      typeof event === 'object' &&
      event !== null &&
      'type' in event &&
      typeof event.type === 'string'
    )
      return { type: event.type, data: 'data' in event ? event.data : undefined }
  } catch {
    // Not JSON: not an event the panel reads.
  }
  return undefined
}
