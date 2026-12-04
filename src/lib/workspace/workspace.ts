import { call, OpencodeError, type OpencodeClient, send } from '../opencode/client'
import { AGENT_ID, type WorkspaceTemplate } from './templates'

export type WorkspaceErrorCode =
  /** opencode did not load the agent from the files the panel wrote. */
  | 'agent-not-loaded'
  /** opencode loaded the display tools plugin but it failed to start. */
  | 'plugin-failed'

export class WorkspaceError extends Error {
  /** opencode's message when the plugin failed. */
  readonly detail?: string

  constructor(
    readonly code: WorkspaceErrorCode,
    options?: ErrorOptions & { detail?: string },
  ) {
    super(code, options)
    this.name = 'WorkspaceError'
    this.detail = options?.detail
  }
}

/** The workspace folder suggested at first launch: `opentowork` in the folder opencode starts in, the home folder. */
export async function defaultWorkspaceDirectory(client: OpencodeClient): Promise<string> {
  const { directory } = await call(() => client.GET('/api/location'))
  return joinPath(directory, 'opentowork')
}

export function joinPath(directory: string, relative: string): string {
  const separator = directory.includes('\\') && !directory.includes('/') ? '\\' : '/'
  const base = directory.replace(/[\\/]+$/, '')
  return `${base}${separator}${relative.split('/').join(separator)}`
}

export interface PrepareOptions {
  /** How long to wait for opencode to load the files after writing them. */
  timeoutMs?: number
  pollMs?: number
}

/**
 * Makes sure the workspace folder holds the current template and that opencode loaded it. Writes the files only when
 * the agent opencode knows for that folder is missing or from another template. opencode watches its configuration
 * and plugins, and reloads them by itself after the write. When it does not, for a folder that was deleted and
 * written again for example, the panel asks it once to reload every location, which cancels the permission requests
 * pending in other sessions.
 *
 * @returns whether the files were written.
 */
export async function prepareWorkspace(
  client: OpencodeClient,
  directory: string,
  template: WorkspaceTemplate,
  { timeoutMs = 15_000, pollMs = 500 }: PrepareOptions = {},
): Promise<boolean> {
  const state = () => workspaceState(client, directory, template).catch(staleOnBadAnswer)
  if ((await state()) === 'ready') return false

  for (const file of template.files) {
    await call(() =>
      client.POST('/api/experimental/fs/write', {
        params: { query: { path: joinPath(directory, file.path) } },
        body: file.content as never,
        bodySerializer: (body: string) => body,
        headers: { 'Content-Type': 'application/octet-stream' },
      }),
    )
  }

  const start = Date.now()
  let reloaded = false
  for (;;) {
    if ((await state()) === 'ready') return true
    const elapsed = Date.now() - start
    if (elapsed >= timeoutMs) throw new WorkspaceError('agent-not-loaded')
    if (!reloaded && elapsed >= timeoutMs / 3) {
      reloaded = true
      // opencode answers 503 when a location fails to rebuild, yet reloads the others.
      await send(() => client.POST('/api/location/reload')).catch(staleOnBadAnswer)
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }
}

/** opencode cannot answer for a folder that does not exist yet: the files have to be written. */
function staleOnBadAnswer(error: unknown): 'stale' {
  if (error instanceof OpencodeError && error.code === 'unexpected-response') return 'stale'
  throw error
}

async function workspaceState(
  client: OpencodeClient,
  directory: string,
  template: WorkspaceTemplate,
): Promise<'ready' | 'stale'> {
  const query = { location: { directory } }
  const [agents, plugins] = await Promise.all([
    call(() => client.GET('/api/agent', { params: { query } })),
    call(() => client.GET('/api/plugin', { params: { query } })),
  ])
  const agent = agents.data.find((info) => info.id === AGENT_ID)
  if (!agent?.description?.includes(`(workspace ${template.version})`)) return 'stale'
  const plugin = plugins.data.find((info) => info.id === AGENT_ID)
  if (plugin?.state.status === 'failed')
    throw new WorkspaceError('plugin-failed', { detail: plugin.state.error })
  return plugin?.state.status === 'active' ? 'ready' : 'stale'
}
