import { describe, expect, it } from 'vitest'

import { createOpencodeClient } from '../opencode/client'
import {
  joinPath,
  listWorkspaceFolder,
  readWorkspaceBlob,
  readWorkspaceFile,
  writeWorkspaceFile,
} from './files'

const directory = '/home/someone/opentowork'
const connection = { serverUrl: 'http://127.0.0.1:49374', token: 't0ken' }

/**
 * opencode's file routes: `fs.read` and `fs.list` take a path relative to the location, `fs.write` an absolute one.
 * `fs.list` answers a folder's entries, each folder's path ending with `/`.
 */
function fakeOpencode(files: Map<string, string | Uint8Array<ArrayBuffer>>) {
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
    if (url.pathname === '/api/fs/list') {
      const location = url.searchParams.get('location[directory]')
      const folder = url.searchParams.get('path') ?? ''
      const prefix = `${location}/${folder}/`
      const entries = new Map<string, 'file' | 'directory'>()
      for (const file of files.keys()) {
        if (!file.startsWith(prefix)) continue
        const [name, ...rest] = file.slice(prefix.length).split('/')
        if (rest.length > 0) entries.set(`${folder}/${name}/`, 'directory')
        else entries.set(`${folder}/${name}`, 'file')
      }
      if (entries.size === 0)
        return Response.json({ _tag: 'FileNotFoundError', path: folder }, { status: 404 })
      return Response.json({
        location: { directory: location },
        data: [...entries].map(([path, type]) => ({ path, type })),
      })
    }
    if (url.pathname === '/api/experimental/fs/write') {
      files.set(url.searchParams.get('path') ?? '', await request.text())
      return Response.json({ location: { directory: '/home/someone' }, data: {} })
    }
    return new Response(null, { status: 404 })
  }
  return createOpencodeClient(connection, fetchImpl)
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

describe('readWorkspaceBlob', () => {
  it('reads a file as its bytes', async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0xff, 0x00])
    const files = new Map([[`${directory}/applications/a/cv.pdf`, bytes]])
    const blob = await readWorkspaceBlob(fakeOpencode(files), directory, 'applications/a/cv.pdf')
    expect(blob).toBeInstanceOf(Blob)
    expect(await blob?.bytes()).toEqual(bytes)
  })

  it('gives null for a missing file', async () => {
    await expect(readWorkspaceBlob(fakeOpencode(new Map()), directory, 'cv.pdf')).resolves.toBe(
      null,
    )
  })
})

describe('listWorkspaceFolder', () => {
  it('lists the files and folders a folder holds, relative to the workspace', async () => {
    const files = new Map([
      [`${directory}/applications/a/job.json`, '{}'],
      [`${directory}/applications/a/cv/cv.md`, '# CV'],
      [`${directory}/applications/b/job.json`, '{}'],
    ])
    await expect(
      listWorkspaceFolder(fakeOpencode(files), directory, 'applications/a'),
    ).resolves.toEqual([
      { path: 'applications/a/job.json', type: 'file' },
      { path: 'applications/a/cv/', type: 'directory' },
    ])
  })

  it('gives null for a missing folder', async () => {
    await expect(
      listWorkspaceFolder(fakeOpencode(new Map()), directory, 'applications/a'),
    ).resolves.toBe(null)
  })

  it('fails on any other error', async () => {
    const client = createOpencodeClient(connection, async () =>
      Response.json({ _tag: 'InvalidRequestError', message: 'Bad path' }, { status: 400 }),
    )
    await expect(listWorkspaceFolder(client, directory, 'applications/a')).rejects.toMatchObject({
      code: 'unexpected-response',
    })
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

describe('listWorkspaceFolder', () => {
  it('gives the paths with `/`, as opencode on Windows lists them with `\\`', async () => {
    const fetchImpl: typeof fetch = async () =>
      Response.json({
        location: { directory: 'C:\\Users\\someone\\opentowork' },
        data: [
          { path: 'applications\\2026-12-05-acme-qa\\job.md', type: 'file' },
          { path: 'applications\\2026-12-05-acme-qa\\tailored\\', type: 'directory' },
        ],
      })
    const client = createOpencodeClient(connection, fetchImpl)
    expect(
      await listWorkspaceFolder(
        client,
        'C:\\Users\\someone\\opentowork',
        'applications/2026-12-05-acme-qa',
      ),
    ).toEqual([
      { path: 'applications/2026-12-05-acme-qa/job.md', type: 'file' },
      { path: 'applications/2026-12-05-acme-qa/tailored/', type: 'directory' },
    ])
  })
})
