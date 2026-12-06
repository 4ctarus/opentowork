import { browseTool, hostOf, isObject } from '@/lib/browse/actions'
import {
  ACTIONS_FILE,
  ANALYSIS_FILE,
  BASE_CV,
  BASE_CV_TEXT,
  CRITERIA,
  CV_FILE,
  JOB_FILE,
  JOB_TEXT_FILE,
} from '@/lib/workspace/templates'

/** The workspace's files the panel names in words rather than by their file name. */
export type KnownFile =
  | 'posting'
  | 'postingDetails'
  | 'analysis'
  | 'tailoredCv'
  | 'actions'
  | 'baseCv'
  | 'importedCv'
  | 'criteria'
  | 'instructions'

export interface ToolFile {
  known?: KnownFile
  /** The file's name, without its folder. */
  name: string
}

const BROWSE_TOOLS = [
  'snapshot',
  'screenshot',
  'scroll',
  'tabs',
  'wait_for',
  'fill',
  'type',
  'select',
  'hover',
  'click',
  'press',
  'drag',
  'upload',
  'dialog',
  'status',
] as const

export type BrowseTool = (typeof BROWSE_TOOLS)[number]

/** What a tool call works on, read from its name and input; undefined for a tool the panel does not describe. */
export type ToolCallSubject =
  | { tool: 'read' | 'edit' | 'write'; file: ToolFile }
  | { tool: 'list'; folder: string }
  | { tool: 'glob' | 'grep'; pattern: string }
  | { tool: 'navigate'; host: string }
  | { tool: 'browse'; action: BrowseTool }

const APPLICATION_FILES: Partial<Record<string, KnownFile>> = {
  [JOB_TEXT_FILE]: 'posting',
  [JOB_FILE]: 'postingDetails',
  [ANALYSIS_FILE]: 'analysis',
  [CV_FILE]: 'tailoredCv',
  [ACTIONS_FILE]: 'actions',
}

const WORKSPACE_FILES: Partial<Record<string, KnownFile>> = {
  [BASE_CV]: 'baseCv',
  [BASE_CV_TEXT]: 'importedCv',
  [CRITERIA]: 'criteria',
  'AGENTS.md': 'instructions',
  [ACTIONS_FILE]: 'actions',
}

function isOneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value)
}

function baseName(path: string): string {
  return (
    path
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop() || path
  )
}

/** A file the agent names by its path, absolute or in the workspace, with `/` or `\\`. */
export function toolFile(path: string): ToolFile {
  const normalized = path.replaceAll('\\', '/')
  const name = baseName(normalized)
  const inApplication = /(?:^|\/)applications\/[^/]+\/([^/]+)$/.exec(normalized)
  const known = inApplication
    ? APPLICATION_FILES[name]
    : Object.entries(WORKSPACE_FILES).find(
        ([file]) => normalized === file || normalized.endsWith(`/${file}`),
      )?.[1]
  return known ? { known, name } : { name }
}

export function toolCallSubject(name: string, input: unknown): ToolCallSubject | undefined {
  const args = isObject(input) ? input : {}
  const text = (key: string) => {
    const value = args[key]
    return typeof value === 'string' && value ? value : undefined
  }
  if (name === 'read' || name === 'edit' || name === 'write') {
    const path = text('path') ?? text('filePath')
    return path ? { tool: name, file: toolFile(path) } : undefined
  }
  if (name === 'list') {
    const path = text('path')
    return path ? { tool: 'list', folder: baseName(path) } : undefined
  }
  if (name === 'glob' || name === 'grep') {
    const pattern = text('pattern')
    return pattern ? { tool: name, pattern } : undefined
  }
  const browse = browseTool(name)
  if (browse === 'navigate') {
    const url = text('url')
    return url ? { tool: 'navigate', host: hostOf(url) } : undefined
  }
  return browse && isOneOf(BROWSE_TOOLS, browse) ? { tool: 'browse', action: browse } : undefined
}
