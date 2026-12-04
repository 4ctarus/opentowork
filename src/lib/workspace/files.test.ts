import { describe, expect, it } from 'vitest'

import { createOpencodeClient } from '../opencode/client'
import { joinPath, readWorkspaceFile, writeWorkspaceFile } from './files'

const directory = '/home/someone/opentowork'

/** opencode's file routes: `fs.read` takes a path relative to the location, `fs.write` an absolute one. */
function fakeOpencode(files: Map<string, string>) {
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/fs/read/')) {
      const location = url.searchParams.get('location[directory]')
      const relative = decodeURIComponent(url.pathname.slice('/api/fs/read/'.length))
      const content = files.get(`${location}/${relative}`)
      if (content === undefined)
        return Response.json({ _tag: 'FileNotFoundError', path: relative }, { status: 404 })
      return new Response(content, { headers: { 'Content-Type': 'application/json' } })
    }
    if (url.pathname === '/api/experimental/fs/write') {
      files.set(url.searchParams.get('path') ?? '', await request.text())
      return Response.json({ location: { directory: '/home/someone' }, data: {} })
    }
    return new Response(null, { status: 404 })
  }
  return createOpencodeClient({ serverUrl: 'http://127.0.0.1:49374', token: 't0ken' }, fetchImpl)
}

describe('readWorkspaceFile', () => {
  it('reads a file as text, JSON included', async () => {
    const files = new Map([[`${directory}/applications/a b/job.json`, '{"title":"QA"}']])
    await expect(
      readWorkspaceFile(fakeOpencode(files), directory, 'applications/a b/job.json'),
    ).resolves.toBe('{"title":"QA"}')
  })

  it('gives null for a missing file', async () => {
    await expect(readWorkspaceFile(fakeOpencode(new Map()), directory, 'x.json')).resolves.toBe(
      null,
    )
  })
})

describe('writeWorkspaceFile', () => {
  it('writes to the absolute path', async () => {
    const files = new Map<string, string>()
    await writeWorkspaceFile(fakeOpencode(files), directory, 'applications/a/job.json', '{}')
    expect([...files]).toEqual([[`${directory}/applications/a/job.json`, '{}']])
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
