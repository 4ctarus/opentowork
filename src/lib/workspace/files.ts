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

/** Reads a file of the workspace, or null when it does not exist. opencode reads only inside the folder. */
async function readWorkspace(
  client: OpencodeClient,
  directory: string,
  path: string,
  parseAs: 'text' | 'blob',
): Promise<unknown> {
  // The route is `/api/fs/read/*`: openapi-fetch fills `{name}` parameters only, so the path goes in the string.
  const route = `/api/fs/read/${encodeURIComponent(path)}` as '/api/fs/read/*'
  const result = await run(() =>
    client.GET(route, { params: { query: { location: { directory } } }, parseAs }),
  )
  if (result.response.status === 404) return null
  const valid = parseAs === 'text' ? typeof result.data === 'string' : result.data instanceof Blob
  if (!valid) throw new OpencodeError('unexpected-response', { cause: result.error })
  return result.data
}

/** Reads a file of the workspace as text, or null when it does not exist. */
export async function readWorkspaceFile(
  client: OpencodeClient,
  directory: string,
  path: string,
): Promise<string | null> {
  return (await readWorkspace(client, directory, path, 'text')) as string | null
}

/** Reads a file of the workspace as it is, or null when it does not exist. */
export async function readWorkspaceBlob(
  client: OpencodeClient,
  directory: string,
  path: string,
): Promise<Blob | null> {
  return (await readWorkspace(client, directory, path, 'blob')) as Blob | null
}

/** A file or folder of the workspace: its path relative to the workspace, with `/`, and a folder's ending with `/`. */
export interface WorkspaceEntry {
  path: string
  type: 'file' | 'directory'
}

/** What a folder of the workspace holds, or null when it does not exist. */
export async function listWorkspaceFolder(
  client: OpencodeClient,
  directory: string,
  path: string,
): Promise<WorkspaceEntry[] | null> {
  const result = await run(() =>
    client.GET('/api/fs/list', { params: { query: { location: { directory }, path } } }),
  )
  if (result.response.status === 404) return null
  if (!result.data) throw new OpencodeError('unexpected-response', { cause: result.error })
  // opencode on Windows lists paths with `\`.
  return result.data.data.map((entry) => ({ ...entry, path: entry.path.replaceAll('\\', '/') }))
}

export function joinPath(directory: string, relative: string): string {
  const separator = directory.includes('\\') && !directory.includes('/') ? '\\' : '/'
  const base = directory.replace(/[\\/]+$/, '')
  return `${base}${separator}${relative.split('/').join(separator)}`
}
