import { describe, expect, it } from 'vitest'

import {
  BASE_CV_TEXT,
  baseCvHistory,
  baseCvReplacedAt,
  baseCvSource,
  isBaseCvSource,
  workspaceTemplate,
} from './templates'

describe('baseCvReplacedAt', () => {
  it('reads back the date baseCvHistory put in the path, to the second', () => {
    const date = new Date('2026-12-05T10:30:15.123Z')
    expect(baseCvReplacedAt(baseCvHistory(date))).toEqual(new Date('2026-12-05T10:30:15Z'))
  })

  it('ignores other files', () => {
    expect(baseCvReplacedAt('profiles/main/history/notes.md')).toBeUndefined()
    expect(baseCvReplacedAt('profiles/main/base-cv.2026-12-05T10-30-15Z.md')).toBeUndefined()
    expect(
      baseCvReplacedAt('profiles/main/history/base-cv.2026-13-45T10-30-15Z.md'),
    ).toBeUndefined()
  })
})

describe('isBaseCvSource', () => {
  it('finds the imported file, not the text extracted from it', () => {
    expect(isBaseCvSource(baseCvSource('pdf'))).toBe(true)
    expect(isBaseCvSource(BASE_CV_TEXT)).toBe(false)
    expect(isBaseCvSource('profiles/main/base-cv.md')).toBe(false)
  })
})

describe('workspaceTemplate', () => {
  it('keeps browse alone among the MCP servers of the workspace', async () => {
    const { files } = await workspaceTemplate('')
    const config = files.find((file) => file.path === 'opencode.jsonc')!.content
    const lines = config.split('\n').filter((line) => !line.trim().startsWith('//'))
    expect(JSON.parse(lines.join('\n')).policies).toEqual([
      { action: 'mcp.use', resource: '*', effect: 'deny' },
      { action: 'mcp.use', resource: 'browse', effect: 'allow' },
    ])
  })
})
