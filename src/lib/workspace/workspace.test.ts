import { describe, expect, it } from 'vitest'

import { createOpencodeClient } from '../opencode/client'
import { workspaceTemplate } from './templates'
import { defaultWorkspaceDirectory, joinPath, prepareWorkspace } from './workspace'

const connection = { serverUrl: 'http://127.0.0.1:49374', token: 't0ken' }
const directory = '/home/someone/opentowork'

/**
 * A stand-in for the routes the workspace uses. Like opencode, it loads the agent and the plugin from the files once
 * they are written, here after `loadAfter` more reads.
 */
function fakeOpencode({
  loadAfter = 0,
  pluginState = { status: 'active' } as { status: string; error?: string },
  loadsOnlyAfterReload = false,
} = {}) {
  const files = new Map<string, string>()
  const writes: string[] = []
  const reloads: number[] = []
  let reads = 0
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const loaded = () => reads > loadAfter && (!loadsOnlyAfterReload || reloads.length > 0)
    if (url.pathname === '/api/location')
      return Response.json({ directory: '/home/someone', project: {} })
    if (url.pathname === '/api/experimental/fs/write') {
      const path = url.searchParams.get('path') ?? ''
      files.set(path, await request.text())
      writes.push(path)
      return Response.json({ location: { directory: '/home/someone' }, data: { path } })
    }
    if (url.pathname === '/api/location/reload') {
      reloads.push(Date.now())
      return new Response(null, { status: 503 })
    }
    if (url.pathname === '/api/agent') {
      if (!url.searchParams.get('location[directory]')) return new Response(null, { status: 400 })
      reads++
      const config = files.get(`${directory}/opencode.jsonc`)
      const description = /"description": "([^"]+)"/.exec(config ?? '')?.[1]
      const data = config && loaded() ? [{ id: 'opentowork', name: 'opentowork', description }] : []
      return Response.json({ location: { directory }, data })
    }
    if (url.pathname === '/api/plugin') {
      const data =
        files.has(`${directory}/.opencode/plugins/opentowork.js`) && loaded()
          ? [
              {
                id: 'opentowork',
                source: { type: 'local' },
                features: { server: true },
                state: pluginState,
              },
            ]
          : []
      return Response.json({ location: { directory }, data })
    }
    return new Response(null, { status: 404 })
  }
  return { client: createOpencodeClient(connection, fetchImpl), files, writes, reloads }
}

describe('defaultWorkspaceDirectory', () => {
  it('suggests a folder in the one opencode starts in', async () => {
    const { client } = fakeOpencode()
    await expect(defaultWorkspaceDirectory(client)).resolves.toBe('/home/someone/opentowork')
  })
})

describe('joinPath', () => {
  it('follows the separator of the folder', () => {
    expect(joinPath('/home/someone/', '.opencode/plugins/a.js')).toBe(
      '/home/someone/.opencode/plugins/a.js',
    )
    expect(joinPath('C:\\Users\\someone', '.opencode/plugins/a.js')).toBe(
      'C:\\Users\\someone\\.opencode\\plugins\\a.js',
    )
  })
})

describe('prepareWorkspace', () => {
  it('writes the files, then waits until opencode has loaded them', async () => {
    const { client, files } = fakeOpencode({ loadAfter: 3 })
    const template = await workspaceTemplate('export default {}')
    await expect(prepareWorkspace(client, directory, template, { pollMs: 1 })).resolves.toBe(true)
    expect([...files.keys()]).toEqual([
      `${directory}/AGENTS.md`,
      `${directory}/opencode.jsonc`,
      `${directory}/.opencode/plugins/opentowork.js`,
    ])
    expect(files.get(`${directory}/opencode.jsonc`)).toContain(`(workspace ${template.version})`)
  })

  it('writes nothing when opencode already has this template', async () => {
    const { client, writes } = fakeOpencode()
    const template = await workspaceTemplate('export default {}')
    await prepareWorkspace(client, directory, template, { pollMs: 1 })
    writes.length = 0
    await expect(prepareWorkspace(client, directory, template, { pollMs: 1 })).resolves.toBe(false)
    expect(writes).toEqual([])
  })

  it('replaces the files of another template', async () => {
    const { client, files } = fakeOpencode()
    await prepareWorkspace(client, directory, await workspaceTemplate('export default {}'), {
      pollMs: 1,
    })
    const next = await workspaceTemplate('export default { id: "opentowork" }')
    await expect(prepareWorkspace(client, directory, next, { pollMs: 1 })).resolves.toBe(true)
    expect(files.get(`${directory}/.opencode/plugins/opentowork.js`)).toBe(
      'export default { id: "opentowork" }',
    )
  })

  it('asks opencode once to reload when it does not pick up the files', async () => {
    const { client, reloads } = fakeOpencode({ loadsOnlyAfterReload: true })
    const preparing = prepareWorkspace(client, directory, await workspaceTemplate('x'), {
      pollMs: 1,
      timeoutMs: 60,
    })
    await expect(preparing).resolves.toBe(true)
    expect(reloads).toHaveLength(1)
  })

  it('reports a plugin that failed to start', async () => {
    const { client } = fakeOpencode({ pluginState: { status: 'failed', error: 'Boom' } })
    const preparing = prepareWorkspace(client, directory, await workspaceTemplate('x'), {
      pollMs: 1,
    })
    await expect(preparing).rejects.toMatchObject({ code: 'plugin-failed', detail: 'Boom' })
  })

  it('gives up when opencode never loads the agent', async () => {
    const { client, reloads } = fakeOpencode({ loadAfter: Number.POSITIVE_INFINITY })
    const preparing = prepareWorkspace(client, directory, await workspaceTemplate('x'), {
      pollMs: 1,
      timeoutMs: 20,
    })
    await expect(preparing).rejects.toMatchObject({ code: 'agent-not-loaded' })
    expect(reloads).toHaveLength(1)
  })
})
