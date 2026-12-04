import { describe, expect, it } from 'vitest'

import { commandOfMessage } from './commands'

describe('commandOfMessage', () => {
  it('recognizes an expanded command template', () => {
    expect(commandOfMessage('/analyze applications/2026-12-04-acme\n\nEvaluate…')).toEqual({
      name: 'analyze',
      arguments: 'applications/2026-12-04-acme',
    })
  })

  it('leaves other messages alone', () => {
    expect(commandOfMessage('/unknown x\nhello')).toBeNull()
    expect(commandOfMessage('Please /analyze this')).toBeNull()
  })
})
