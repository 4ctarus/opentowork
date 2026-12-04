import { describe, expect, it, vi } from 'vitest'

import { parsePairingLink, redeemPairingCode } from './pairing'

describe('parsePairingLink', () => {
  it('reads the address and the code of a link printed by opencode pair', () => {
    expect(parsePairingLink(' http://127.0.0.1:49374/auth/connect/LyMzkUab_12-x \n')).toEqual({
      serverUrl: 'http://127.0.0.1:49374',
      code: 'LyMzkUab_12-x',
    })
    expect(parsePairingLink('http://localhost:4096/auth/connect/abc/')).toEqual({
      serverUrl: 'http://localhost:4096',
      code: 'abc',
    })
  })

  it.each([
    'opencode pair',
    'http://127.0.0.1:49374/api/info',
    'http://127.0.0.1:49374/auth/connect/',
    'https://127.0.0.1:49374/auth/connect/abc',
  ])('refuses %s, which is not a pairing link', (input) => {
    expect(() => parsePairingLink(input)).toThrow(expect.objectContaining({ code: 'invalid-link' }))
  })

  it.each([
    'http://100.64.0.7:49374/auth/connect/abc',
    'http://127.0.0.1.example.com/auth/connect/abc',
  ])('refuses %s, a link to another computer', (input) => {
    expect(() => parsePairingLink(input)).toThrow(expect.objectContaining({ code: 'not-local' }))
  })
})

describe('redeemPairingCode', () => {
  const link = { serverUrl: 'http://127.0.0.1:49374', code: 'abc' }

  it('asks for JSON and returns the session token', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ token: 't0ken' }))
    await expect(redeemPairingCode(link, fetchImpl)).resolves.toBe('t0ken')
    const [url, init] = fetchImpl.mock.calls[0]!
    expect(url).toBe('http://127.0.0.1:49374/auth/connect/abc')
    expect(init?.headers).toEqual({ Accept: 'application/json' })
    expect(init?.redirect).toBe('error')
  })

  it('reports a refused code', async () => {
    const fetchImpl = async () =>
      Response.json({ _tag: 'UnauthorizedError', message: 'no' }, { status: 401 })
    await expect(redeemPairingCode(link, fetchImpl)).rejects.toMatchObject({ code: 'rejected' })
  })

  it('reports a service that does not answer, with its address', async () => {
    const fetchImpl = async () => {
      throw new TypeError('Failed to fetch')
    }
    await expect(redeemPairingCode(link, fetchImpl)).rejects.toMatchObject({
      code: 'unreachable',
      serverUrl: 'http://127.0.0.1:49374',
    })
  })

  it('reports an answer without a token', async () => {
    const fetchImpl = async () => Response.json({ ok: true })
    await expect(redeemPairingCode(link, fetchImpl)).rejects.toMatchObject({
      code: 'unexpected-response',
    })
  })
})
