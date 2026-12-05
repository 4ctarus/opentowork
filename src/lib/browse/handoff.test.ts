import { describe, expect, it } from 'vitest'

import type { ChatMessage, ChatPart, ChatState } from '../chat/state'
import { handoffOutcome, waitingHandoffs, waitsOnUser } from './handoff'

let calls = 0
function call(
  name: string,
  input: unknown,
  output?: string,
  state: 'running' | 'completed' = 'completed',
): Extract<ChatPart, { type: 'tool' }> {
  return { type: 'tool', id: `call_${++calls}`, name, state, input, output }
}

function chat(...parts: ChatPart[]): ChatMessage[] {
  return [{ id: 'msg_1', role: 'assistant', parts }]
}

/** The handoff of the browse trial (opencode 2.4.2, browse 0.3.1). */
const MESSAGE = 'Vérifiez-le, cliquez sur « Submit application », puis sur Continue.'
const opened = call(
  'browse_navigate',
  { url: 'http://127.0.0.1:47123/apply' },
  JSON.stringify({ url: 'http://127.0.0.1:47123/apply', navigated: true, tab: 271113976 }),
)

describe('waitingHandoffs', () => {
  it('gives what the agent asks, its tab and the page of the handoffs still running', () => {
    const waiting = call(
      'browse_handoff',
      { tab: '271113976', message: MESSAGE, timeoutSeconds: 600 },
      undefined,
      'running',
    )
    expect(waitingHandoffs(chat(opened, waiting))).toEqual([
      { id: waiting.id, message: MESSAGE, tabId: 271113976, url: 'http://127.0.0.1:47123/apply' },
    ])
  })

  it('leaves out the handoffs that ended', () => {
    const ended = call(
      'browse_handoff',
      { tab: '271113976', message: MESSAGE },
      JSON.stringify({ outcome: 'continued', tab: 271113976 }),
    )
    expect(waitingHandoffs(chat(opened, ended))).toEqual([])
  })

  it("finds the browser's id of a tab the agent named", () => {
    const named = call(
      'browse_navigate',
      { tab: 'job-form', url: 'https://jobs.example/apply' },
      JSON.stringify({ url: 'https://jobs.example/apply', tab: 42 }),
    )
    const waiting = call(
      'browse_handoff',
      { tab: 'job-form', message: 'Sign in.' },
      undefined,
      'running',
    )
    expect(waitingHandoffs(chat(named, waiting))).toEqual([
      { id: waiting.id, message: 'Sign in.', tabId: 42, url: 'https://jobs.example/apply' },
    ])
  })

  it('has no tab id for a tab no result names', () => {
    const waiting = call('browse_handoff', { tab: 'job-form' }, undefined, 'running')
    expect(waitingHandoffs(chat(waiting))).toEqual([
      { id: waiting.id, message: '', tabId: undefined, url: undefined },
    ])
  })
})

describe('handoffOutcome', () => {
  it("reads browse's outcome", () => {
    for (const outcome of ['continued', 'timeout', 'closed', 'cancelled'])
      expect(handoffOutcome(call('browse_handoff', {}, JSON.stringify({ outcome })))).toBe(outcome)
    expect(handoffOutcome(call('browse_handoff', {}, JSON.stringify({ outcome: 'later' })))).toBe(
      undefined,
    )
    expect(handoffOutcome(call('browse_handoff', {}, 'Done.'))).toBe(undefined)
  })
})

describe('waitsOnUser', () => {
  const state = (fields: Partial<ChatState>): ChatState => ({
    sessionID: 'ses_1',
    running: true,
    permissions: [],
    messages: [],
    ...fields,
  })
  const waiting = call('browse_handoff', { tab: '7', message: 'Sign in.' }, undefined, 'running')

  it('is true while a request waits, or a handoff in a running chat', () => {
    expect(
      waitsOnUser(state({ permissions: [{ id: 'per_1', action: 'browse_click', resources: [] }] })),
    ).toBe(true)
    expect(waitsOnUser(state({ messages: chat(waiting) }))).toBe(true)
  })

  it('is false for a handoff left running in a chat that stopped', () => {
    expect(waitsOnUser(state({ running: false, messages: chat(waiting) }))).toBe(false)
    expect(waitsOnUser(state({}))).toBe(false)
    expect(waitsOnUser(undefined)).toBe(false)
  })
})
