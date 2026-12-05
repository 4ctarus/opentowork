import { describe, expect, it } from 'vitest'

import { applyEvent, type ChatState, chatFromHistory, emptyChat, type HistoryItem } from './state'

const SESSION = 'ses_1'
const MESSAGE = 'msg_assistant'
const location = { directory: '/home/someone/opentowork' }
const tokens = { input: 8606, output: 26, reasoning: 83, cache: { read: 0, write: 0 } }

/** One turn as opencode 2.3.2 streams it, with a tool call between two texts. */
const turn = [
  {
    type: 'session.inbox.enqueued',
    data: {
      inboxID: 'msg_user',
      sessionID: SESSION,
      item: { type: 'user', payload: { text: 'Hello' }, delivery: 'steer' },
    },
  },
  { type: 'session.execution.started', data: { sessionID: SESSION } },
  { type: 'session.step.started', data: { sessionID: SESSION, assistantMessageID: MESSAGE } },
  {
    type: 'session.reasoning.started',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0 },
  },
  {
    type: 'session.reasoning.delta',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0, delta: 'Say hi' },
  },
  {
    type: 'session.text.started',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0 },
  },
  {
    type: 'session.text.delta',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0, delta: 'Hello ' },
  },
  {
    type: 'session.text.delta',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0, delta: 'there!' },
  },
  {
    type: 'session.tool.input.started',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, id: 'call_1', name: 'read' },
  },
  {
    type: 'session.reasoning.ended',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0, text: 'Say hi.' },
  },
  {
    type: 'session.tool.called',
    data: {
      sessionID: SESSION,
      assistantMessageID: MESSAGE,
      id: 'call_1',
      input: { path: 'AGENTS.md' },
      executed: false,
    },
  },
  {
    type: 'session.text.ended',
    data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0, text: 'Hello there!' },
  },
  {
    type: 'session.tool.success',
    data: {
      sessionID: SESSION,
      assistantMessageID: MESSAGE,
      id: 'call_1',
      content: [{ type: 'text', text: '# opentowork workspace' }],
      executed: false,
    },
  },
  { type: 'session.usage.updated', data: { sessionID: SESSION, cost: 0.01, tokens } },
  {
    type: 'session.text.started',
    data: { sessionID: SESSION, assistantMessageID: 'msg_second', ordinal: 0 },
  },
  {
    type: 'session.text.delta',
    data: { sessionID: SESSION, assistantMessageID: 'msg_second', ordinal: 0, delta: 'Done.' },
  },
  { type: 'session.execution.succeeded', data: { sessionID: SESSION } },
].map((event) => ({ ...event, location }))

function play(events: { type: string; data: unknown }[], state: ChatState = emptyChat(SESSION)) {
  return events.reduce(applyEvent, state)
}

describe('applyEvent', () => {
  it('builds the messages of a turn', () => {
    const state = play(turn)
    expect(state.running).toBe(false)
    expect(state.outcome).toBeUndefined()
    expect(state.usage).toEqual({ cost: 0.01, tokens })
    expect(state.messages).toEqual([
      {
        id: 'msg_user',
        role: 'user',
        parts: [{ type: 'text', id: 'msg_user:text', text: 'Hello', streaming: false }],
      },
      {
        id: MESSAGE,
        role: 'assistant',
        parts: [
          { type: 'reasoning', id: `${MESSAGE}:reasoning:0`, text: 'Say hi.', streaming: false },
          { type: 'text', id: `${MESSAGE}:text:0`, text: 'Hello there!', streaming: false },
          {
            type: 'tool',
            id: 'call_1',
            name: 'read',
            state: 'completed',
            input: { path: 'AGENTS.md' },
            output: '# opentowork workspace',
          },
        ],
      },
      {
        id: 'msg_second',
        role: 'assistant',
        parts: [{ type: 'text', id: 'msg_second:text:0', text: 'Done.', streaming: false }],
      },
    ])
  })

  it('shows text as it streams', () => {
    const state = play(turn.slice(0, 7))
    expect(state.running).toBe(true)
    expect(state.messages[1]?.parts[1]).toEqual({
      type: 'text',
      id: `${MESSAGE}:text:0`,
      text: 'Hello ',
      streaming: true,
    })
  })

  it('ignores the events of other sessions and the events it does not read', () => {
    const state = emptyChat(SESSION)
    expect(
      applyEvent(state, { type: 'session.execution.started', data: { sessionID: 'ses_2' } }),
    ).toBe(state)
    expect(
      applyEvent(state, { type: 'session.step.first-token', data: { sessionID: SESSION } }),
    ).toBe(state)
    expect(applyEvent(state, { type: 'session.execution.started', data: null })).toBe(state)
  })

  it('records how a turn ended, and fails tools that never finished', () => {
    const running = play(turn.slice(0, 11))
    const failed = applyEvent(running, {
      type: 'session.execution.failed',
      data: { sessionID: SESSION, error: { type: 'provider', message: 'Rate limited' } },
    })
    expect(failed.outcome).toEqual({ type: 'failed', message: 'Rate limited' })
    expect(failed.messages[1]?.parts.map((part) => part.type === 'tool' && part.state)).toEqual([
      false,
      false,
      'error',
    ])
    const interrupted = applyEvent(running, {
      type: 'session.execution.interrupted',
      data: { sessionID: SESSION },
    })
    expect(interrupted.outcome).toEqual({ type: 'interrupted' })
    expect(interrupted.messages[1]?.parts[1]).toMatchObject({ streaming: false })
  })

  it('keeps permission requests until they are answered', () => {
    const asked = applyEvent(emptyChat(SESSION), {
      type: 'permission.asked',
      data: { id: 'per_1', sessionID: SESSION, action: 'webfetch', resources: ['https://a.test'] },
    })
    expect(asked.permissions).toEqual([
      { id: 'per_1', action: 'webfetch', resources: ['https://a.test'] },
    ])
    const replied = applyEvent(asked, {
      type: 'permission.replied',
      data: { sessionID: SESSION, requestID: 'per_1', reply: 'reject' },
    })
    expect(replied.permissions).toEqual([])
  })

  it('keeps what the tool that asks was called with, and its call', () => {
    const asked = applyEvent(emptyChat(SESSION), {
      type: 'permission.asked',
      data: {
        id: 'per_1',
        sessionID: SESSION,
        action: 'browse_upload',
        resources: ['*'],
        save: ['*'],
        metadata: { input: { tab: '7', ref: 'e3', files: 'C:/cv.pdf' } },
        source: { type: 'tool', messageID: MESSAGE, id: 'call_1' },
      },
    })
    expect(asked.permissions).toEqual([
      {
        id: 'per_1',
        action: 'browse_upload',
        resources: ['*'],
        input: { tab: '7', ref: 'e3', files: 'C:/cv.pdf' },
        callID: 'call_1',
      },
    ])
  })
})

describe('chatFromHistory', () => {
  const history: HistoryItem[] = [
    { id: 'msg_user', time: { created: 1 }, type: 'user', text: 'Hello' },
    {
      id: MESSAGE,
      time: { created: 2 },
      type: 'assistant',
      agent: 'opentowork',
      model: { id: 'hy4-flash', providerID: 'opencode-go' },
      content: [
        { type: 'reasoning', text: 'Say hi.' },
        { type: 'text', text: 'Hello' },
        {
          type: 'tool',
          id: 'call_1',
          name: 'read',
          state: {
            status: 'completed',
            input: { path: 'AGENTS.md' },
            content: [{ type: 'text', text: '# opentowork workspace' }],
          },
        },
        { type: 'text', text: 'Done.' },
      ],
      cost: 0.01,
      tokens,
    },
    { id: 'msg_idle', time: { created: 3 }, type: 'idle', outcome: 'interrupted' },
  ] as HistoryItem[]
  const session = {
    time: { created: 1, updated: 3, busy: 1, idle: 3 },
    outcome: 'interrupted' as const,
    cost: 0.01,
    tokens,
  }

  it('gives parts the ids the event stream uses', () => {
    const state = chatFromHistory(SESSION, history, session)
    expect(state.messages[1]?.parts.map((part) => part.id)).toEqual([
      `${MESSAGE}:reasoning:0`,
      `${MESSAGE}:text:0`,
      'call_1',
      `${MESSAGE}:text:1`,
    ])
    // A text that ends after the history was read replaces its part instead of adding one.
    const ended = applyEvent(state, {
      type: 'session.text.ended',
      data: { sessionID: SESSION, assistantMessageID: MESSAGE, ordinal: 0, text: 'Hello there!' },
    })
    expect(ended.messages[1]?.parts).toHaveLength(4)
    expect(ended.messages[1]?.parts[1]).toMatchObject({ text: 'Hello there!' })
  })

  it('tells a running session from an idle one', () => {
    expect(chatFromHistory(SESSION, history, session)).toMatchObject({
      running: false,
      outcome: { type: 'interrupted' },
    })
    const busy = { ...session, time: { created: 1, updated: 4, busy: 4, idle: 3 } }
    expect(chatFromHistory(SESSION, history, busy)).toMatchObject({
      running: true,
      outcome: undefined,
    })
  })
})
