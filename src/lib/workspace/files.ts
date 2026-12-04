import { call, OpencodeError, type OpencodeClient, run } from '../opencode/client'

/** Writes a file of the workspace, creating its folders. `path` is relative to the workspace, with `/`. */
export async function writeWorkspaceFile(
  client: OpencodeClient,
  directory: string,
  path: string,
  content: string | ArrayBuffer,
): Promise<void> {
  await call(() =>
    client.POST('/api/experimental/fs/write', {
      params: { query: { path: joinPath(directory, path) } },
      body: content as never,
      bodySerializer: (body: string | ArrayBuffer) => body,
      headers: { 'Content-Type': 'application/octet-stream' },
    }),
  )
}

/** Reads a file of the workspace as text, or null when it does not exist. opencode reads only inside the folder. */
export async function readWorkspaceFile(
  client: OpencodeClient,
  directory: string,
  path: string,
): Promise<string | null> {
  // The route is `/api/fs/read/*`: openapi-fetch fills `{name}` parameters only, so the path goes in the string.
  const route = `/api/fs/read/${encodeURIComponent(path)}` as '/api/fs/read/*'
  const result = await run(() =>
    client.GET(route, { params: { query: { location: { directory } } }, parseAs: 'text' }),
  )
  if (result.response.status === 404) return null
  if (typeof result.data !== 'string')
    throw new OpencodeError('unexpected-response', { cause: result.error })
  return result.data
}

export function joinPath(directory: string, relative: string): string {
  const separator = directory.includes('\\') && !directory.includes('/') ? '\\' : '/'
  const base = directory.replace(/[\\/]+$/, '')
  return `${base}${separator}${relative.split('/').join(separator)}`
}
