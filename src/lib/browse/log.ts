import type { OpencodeClient } from '../opencode/client'
import { readWorkspaceFile, writeWorkspaceFile } from '../workspace/files'
import { ACTIONS_FILE, applicationPath } from '../workspace/templates'
import { type BrowseAction, type BrowseRequest, type SensitiveReason, targetText } from './actions'

/** A line of `actions.jsonl`: an action of the agent in the browser, and who decided it. */
export interface ActionLogEntry {
  at: string
  sessionID: string
  /** browse's tool, without its prefix: `click`. */
  tool: string
  /** What it acts on, the way browse names it: `button "Next" (e4)`. */
  target?: string
  url?: string
  /** None for a minor action. */
  reasons: SensitiveReason[]
  decision: 'allowed' | 'refused'
  by: 'user'
  input: Record<string, unknown>
}

/** The log of a posting's conversation, or of the general chat. */
export function actionsPath(folder?: string): string {
  return folder ? applicationPath(folder, ACTIONS_FILE) : ACTIONS_FILE
}

function actionTarget(action: BrowseAction): string | undefined {
  switch (action.tool) {
    case 'click':
    case 'hover':
    case 'press':
    case 'upload':
      return targetText(action.target)
    case 'drag':
      return `${targetText(action.from) ?? '?'} → ${targetText(action.to) ?? '?'}`
    case 'dialog':
    case 'other':
      return undefined
  }
}

export function actionLogEntry(
  request: BrowseRequest,
  {
    sessionID,
    decision,
    at,
  }: { sessionID: string; decision: ActionLogEntry['decision']; at: Date },
): ActionLogEntry {
  const { action, url, reasons, input } = request
  return {
    at: at.toISOString(),
    sessionID,
    tool: action.tool === 'other' ? action.name : action.tool,
    target: actionTarget(action),
    url,
    reasons,
    decision,
    by: 'user',
    input,
  }
}

/** The log writes waiting, by file: each one reads the file the one before it wrote. */
const writes = new Map<string, Promise<void>>()

/** Adds a line to a log. The panel is its only writer. */
export function appendActionLog(
  client: OpencodeClient,
  directory: string,
  path: string,
  entry: ActionLogEntry,
): Promise<void> {
  const key = `${directory}\0${path}`
  const write = (writes.get(key) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      const log = (await readWorkspaceFile(client, directory, path)) ?? ''
      const separator = log === '' || log.endsWith('\n') ? '' : '\n'
      await writeWorkspaceFile(
        client,
        directory,
        path,
        `${log}${separator}${JSON.stringify(entry)}\n`,
      )
    })
  writes.set(key, write)
  return write
}
