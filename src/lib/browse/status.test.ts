import { describe, expect, it } from 'vitest'

import { browseStatus } from './status'

describe('browseStatus', () => {
  it("gives the status of opencode's server named browse", () => {
    expect(
      browseStatus([
        { name: 'github', status: { status: 'connected' } },
        { name: 'browse', status: { status: 'failed', error: 'spawn browse ENOENT' } },
      ]),
    ).toEqual({ status: 'failed', error: 'spawn browse ENOENT' })
  })

  it('is missing when opencode has no server by that name', () => {
    expect(browseStatus([{ name: 'github', status: { status: 'connected' } }])).toEqual({
      status: 'missing',
    })
  })
})
