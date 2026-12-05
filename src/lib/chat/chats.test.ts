import { describe, expect, it } from 'vitest'

import { chatsReducer } from './chats'
import { emptyChat } from './state'

const started = (sessionID: string) => ({
  type: 'session.execution.started',
  data: { sessionID },
})

describe('chatsReducer', () => {
  it('applies an event to the chat of its session only', () => {
    const chats = chatsReducer(chatsReducer({}, { type: 'set', chat: emptyChat('ses_a') }), {
      type: 'set',
      chat: emptyChat('ses_b'),
    })
    const next = chatsReducer(chats, { type: 'event', event: started('ses_b') })
    expect(next.ses_a).toBe(chats.ses_a)
    expect(next.ses_b?.running).toBe(true)
  })

  it('ignores the events of a session it does not hold', () => {
    const chats = chatsReducer({}, { type: 'set', chat: emptyChat('ses_a') })
    expect(chatsReducer(chats, { type: 'event', event: started('ses_z') })).toBe(chats)
  })

  it('removes a request the panel answered from its chat', () => {
    const chats = chatsReducer(
      {},
      {
        type: 'set',
        chat: {
          ...emptyChat('ses_a'),
          permissions: [
            { id: 'per_1', action: 'browse_click', resources: [] },
            { id: 'per_2', action: 'browse_press', resources: [] },
          ],
        },
      },
    )
    const next = chatsReducer(chats, { type: 'answered', sessionID: 'ses_a', requestID: 'per_1' })
    expect(next.ses_a?.permissions.map((request) => request.id)).toEqual(['per_2'])
    expect(chatsReducer(chats, { type: 'answered', sessionID: 'ses_z', requestID: 'per_1' })).toBe(
      chats,
    )
  })

  it('forgets every chat when cleared', () => {
    const chats = chatsReducer({}, { type: 'set', chat: emptyChat('ses_a') })
    expect(chatsReducer(chats, { type: 'clear' })).toEqual({})
  })
})
