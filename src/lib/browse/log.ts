import type { PermissionRequest } from '../chat/state'
import type { OpencodeClient } from '../opencode/client'
import { replyPermission } from '../opencode/sessions'
import { readWorkspaceFile, writeWorkspaceFile } from '../workspace/files'
import { ACTIONS_FILE, applicationPath } from '../workspace/templates'
import { type BrowseAction, type BrowseRequest, type SensitiveReason, targetText } from './actions'
import type { AutoApprovalScope } from './auto-approval'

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
  /** The user, or "Auto-approve minor actions". */
  by: 'user' | 'setting'
  /** The scope of the setting that allowed it. */
  rule?: AutoApprovalScope
  input: Record<string, unknown>
}

/** Who decided: the user by default. */
type DecidedBy = Partial<Pick<ActionLogEntry, 'by' | 'rule'>>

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
    by = 'user',
    rule,
  }: { sessionID: string; decision: ActionLogEntry['decision']; at: Date } & DecidedBy,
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
    by,
    rule,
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

/** Answers a permission request, then logs it when it is a browser action. */
export async function answerRequest(
  client: OpencodeClient,
  {
    directory,
    folder,
    sessionID,
    request,
    decision,
    browse,
    by,
    rule,
    onReplied,
  }: {
    directory: string
    /** The posting's folder; none for the general chat. */
    folder?: string
    sessionID: string
    request: PermissionRequest
    decision: 'once' | 'reject'
    browse?: BrowseRequest
    /** Once opencode has the answer, before the log is written: the card can go. */
    onReplied: () => void
  } & DecidedBy,
): Promise<void> {
  await replyPermission(client, sessionID, request.id, decision)
  onReplied()
  if (!browse) return
  await appendActionLog(
    client,
    directory,
    actionsPath(folder),
    actionLogEntry(browse, {
      sessionID,
      decision: decision === 'once' ? 'allowed' : 'refused',
      at: new Date(),
      by,
      rule,
    }),
  )
}
