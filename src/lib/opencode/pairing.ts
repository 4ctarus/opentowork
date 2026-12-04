import { z } from 'zod'

/** The extension's manifest grants these hosts only: opencode's local service. */
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost'])

export type PairingLink = { serverUrl: string; code: string }

export type PairingErrorCode =
  /** Not a link printed by `opencode pair`. */
  | 'invalid-link'
  /** A link to another computer: the extension may only reach this one. */
  | 'not-local'
  /** opencode refused the code: mistyped, expired (after 5 minutes) or already used. */
  | 'rejected'
  /** Nothing answered at that address. */
  | 'unreachable'
  | 'unexpected-response'

export class PairingError extends Error {
  /** The address that was tried, once the link has been read. */
  readonly serverUrl?: string

  constructor(
    readonly code: PairingErrorCode,
    options?: ErrorOptions & { serverUrl?: string },
  ) {
    super(code, options)
    this.name = 'PairingError'
    this.serverUrl = options?.serverUrl
  }
}

/** Reads a link printed by `opencode pair`, such as `http://127.0.0.1:49374/auth/connect/<code>`. */
export function parsePairingLink(input: string): PairingLink {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch (error) {
    throw new PairingError('invalid-link', { cause: error })
  }
  const code = /^\/auth\/connect\/([^/]+)\/?$/.exec(url.pathname)?.[1]
  if (url.protocol !== 'http:' || code === undefined) throw new PairingError('invalid-link')
  if (!LOCAL_HOSTS.has(url.hostname)) throw new PairingError('not-local')
  return { serverUrl: url.origin, code: decodeURIComponent(code) }
}

const PairingSession = z.object({ token: z.string().min(1) })

/**
 * Exchanges a one-time pairing code for a session token. Asking for JSON makes opencode answer with the token
 * instead of the cookie and redirect it gives a browser.
 */
export async function redeemPairingCode(
  link: PairingLink,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  let response: Response
  try {
    response = await fetchImpl(`${link.serverUrl}/auth/connect/${encodeURIComponent(link.code)}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      redirect: 'error',
    })
  } catch (error) {
    throw new PairingError('unreachable', { cause: error, serverUrl: link.serverUrl })
  }
  if (response.status === 400 || response.status === 401) throw new PairingError('rejected')
  if (!response.ok) throw new PairingError('unexpected-response')
  const session = PairingSession.safeParse(await response.json().catch(() => undefined))
  if (!session.success) throw new PairingError('unexpected-response', { cause: session.error })
  return session.data.token
}
