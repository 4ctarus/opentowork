import { describe, expect, it } from 'vitest'

import { fileRootsCommand, uploadOutsideFileRoots } from './file-roots'

const REFUSED =
  'upload: C:\\Users\\jane\\opentowork\\applications\\acme\\cv.pdf is outside the file roots \\\\?\\C:\\Users\\jane\\AppData\\Local\\Temp (files not on this machine can be passed inline as { name, data } with base64 data)'

describe('uploadOutsideFileRoots', () => {
  it('tells an upload browse refused for its file roots', () => {
    expect(uploadOutsideFileRoots('browse_upload', REFUSED)).toBe(true)
  })

  it('leaves other errors and other tools alone', () => {
    expect(uploadOutsideFileRoots('browse_upload', 'upload: C:/cv.pdf does not exist')).toBe(false)
    expect(uploadOutsideFileRoots('browse_upload', undefined)).toBe(false)
    expect(uploadOutsideFileRoots('browse_screenshot', REFUSED)).toBe(false)
  })
})

describe('fileRootsCommand', () => {
  it('keeps the variable for the Windows account and restarts browse, in PowerShell', () => {
    expect(fileRootsCommand('C:\\Users\\jane\\opentowork')).toEqual({
      shell: 'powershell',
      command:
        "$env:OPENCODE_BROWSER_FILE_ROOTS = 'C:\\Users\\jane\\opentowork\\applications'; [Environment]::SetEnvironmentVariable('OPENCODE_BROWSER_FILE_ROOTS', $env:OPENCODE_BROWSER_FILE_ROOTS, 'User'); browse restart",
    })
  })

  it('writes a Windows folder with backslashes and quotes it for PowerShell', () => {
    expect(fileRootsCommand("C:/Users/jane/O'Neil jobs/").command).toContain(
      "'C:\\Users\\jane\\O''Neil jobs\\applications'",
    )
  })

  it('exports the variable and restarts browse elsewhere', () => {
    expect(fileRootsCommand('/home/jane/opentowork/')).toEqual({
      shell: 'posix',
      command:
        "export OPENCODE_BROWSER_FILE_ROOTS='/home/jane/opentowork/applications' && browse restart",
    })
    expect(fileRootsCommand("/home/jane/O'Neil").command).toContain(
      "'/home/jane/O'\\''Neil/applications'",
    )
  })
})
