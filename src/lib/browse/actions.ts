import type { ChatMessage, ChatPart, PermissionRequest } from '../chat/state'

/** The name `browse install` gives its MCP server in opencode's configuration. */
export const BROWSE_SERVER = 'browse'

/** opencode names the tools of an MCP server `<server>_<tool>`: browse's are `browse_click`, `browse_snapshot`… */
const BROWSE_PREFIX = `${BROWSE_SERVER}_`

/** The name of a browse tool without its prefix (`click`), or undefined for another tool. */
export function browseTool(name: string): string | undefined {
  return name.startsWith(BROWSE_PREFIX) ? name.slice(BROWSE_PREFIX.length) : undefined
}

/** An element as a snapshot shows it: `- button "Next" [ref=e4]` is the button named "Next". */
export interface SnapshotElement {
  role: string
  name: string
}

/** What an action acts on. An element the panel did not find in the agent's snapshots has no `element`. */
export type Target =
  | { kind: 'element'; ref: string; element?: SnapshotElement }
  | { kind: 'selector'; selector: string }
  | { kind: 'point'; x: number; y: number }
  | { kind: 'none' }

export type BrowseAction =
  | { tool: 'click'; target: Target; double: boolean }
  | { tool: 'hover'; target: Target }
  | { tool: 'drag'; from: Target; to: Target }
  /** No target: the element that has the focus. */
  | { tool: 'press'; keys: string[]; target: Target }
  | { tool: 'upload'; files: string[]; target: Target }
  | {
      tool: 'dialog'
      answer?: 'accept' | 'dismiss'
      promptText?: string
      /** How the tab's next dialogs are answered from now on. */
      auto?: 'accept' | 'dismiss' | 'off'
    }
  | { tool: 'other'; name: string }

/**
 * Why an action is always confirmed (decision 0001): a submit-like label, a target the panel could not find, Enter,
 * an upload, a dialog, or a tool the panel does not know.
 */
export type SensitiveReason = 'submit' | 'unresolved' | 'enter' | 'upload' | 'dialog' | 'unknown'

export interface BrowseRequest {
  action: BrowseAction
  /** What browse is called with. */
  input: Record<string, unknown>
  /** The tab the action is in. */
  tab?: string
  /** The page the tab last showed, as browse reported it. */
  url?: string
  /** None for a minor action. */
  reasons: SensitiveReason[]
}

/**
 * Labels of buttons that send a form, an application or a payment, in the languages of job sites. Each matches at the
 * start of a word, accents ignored: `postul` covers "Postuler" and "Postulez".
 */
export const SUBMIT_LIKE_LABELS = [
  // English
  'submit',
  'apply',
  'send',
  'confirm',
  'pay',
  'finish',
  'complete',
  'place order',
  'purchase',
  // French
  'envoi',
  'envoy',
  'postul',
  'soumet',
  'soumission',
  'valid',
  'pai',
  'termin',
  'transmet',
  'candidater',
  // German
  'bewerb',
  'absend',
  'abschick',
  'bestatig',
  'bezahl',
  'abschliess',
  // Spanish, Portuguese, Italian, Dutch
  'enviar',
  'postular',
  'candidatar',
  'solicitar',
  'confirmar',
  'pagar',
  'finalizar',
  'invia',
  'conferma',
  'candidati',
  'verzend',
  'solliciteer',
  'bevestig',
  'betaal',
]

const SUBMIT_LIKE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${SUBMIT_LIKE_LABELS.map((label) => label.replaceAll(' ', '\\s+')).join('|')})`,
  'u',
)

function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss').toLowerCase()
}

/** Whether a label looks like that of a button that sends a form. A heuristic: "Continue" on the last step does not. */
export function isSubmitLike(label: string): boolean {
  return SUBMIT_LIKE.test(fold(label))
}

/** A line of a snapshot that names an element and its ref: `  - checkbox "I agree" [ref=e5 unchecked]`. */
const ELEMENT_LINE = /^\s*-\s+([\w-]+)(?:\s+"((?:[^"\\]|\\.)*)")?(.*)$/
const REF = /\[(?:[^\]]*\s)?ref=([\w-]+)[\s\]]/

/**
 * The elements of a snapshot by ref. With `changesOnly`, the text is a diff and only its added lines (`+`) count:
 * the removed ones are gone from the page.
 */
export function snapshotElements(text: string, changesOnly = false): Map<string, SnapshotElement> {
  const elements = new Map<string, SnapshotElement>()
  for (const raw of text.split('\n')) {
    if (changesOnly && !raw.startsWith('+')) continue
    const line = changesOnly ? raw.slice(1) : raw
    const match = ELEMENT_LINE.exec(line)
    const ref = match && REF.exec(match[3] ?? '')?.[1]
    if (!match?.[1] || !ref || elements.has(ref)) continue
    elements.set(ref, { role: match[1], name: (match[2] ?? '').replace(/\\(.)/g, '$1') })
  }
  return elements
}

type ToolPart = Extract<ChatPart, { type: 'tool' }>

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function outputJson(part: ToolPart): Record<string, unknown> | undefined {
  if (!part.output?.trimStart().startsWith('{')) return undefined
  try {
    const value: unknown = JSON.parse(part.output)
    return isObject(value) ? value : undefined
  } catch {
    return undefined
  }
}

function tabId(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined
}

/** The tab a browse call acted in: from its input, or from its result for the call that opened the tab. */
export function tabOf(part: ToolPart): string | undefined {
  return tabId(isObject(part.input) ? part.input.tab : undefined) ?? tabId(outputJson(part)?.tab)
}

/** The browse calls of the chat that completed, newest first. */
export function browseCalls(messages: readonly ChatMessage[]): ToolPart[] {
  return messages
    .flatMap((message) => message.parts)
    .filter(
      (part): part is ToolPart =>
        part.type === 'tool' && part.state === 'completed' && browseTool(part.name) !== undefined,
    )
    .toReversed()
}

/** Whether the call changed the page: the refs of the snapshots before it name the elements of another page. */
function leftPage(part: ToolPart): boolean {
  const result = outputJson(part)
  return (
    browseTool(part.name) === 'navigate' ||
    result?.navigated === true ||
    result?.urlChanged === true
  )
}

/** The element a ref names, from the newest snapshot of the tab that lists it since the tab last changed page. */
function findElement(calls: readonly ToolPart[], tab: string | undefined, ref: string) {
  if (tab === undefined) return undefined
  for (const call of calls) {
    if (tabOf(call) !== tab) continue
    if (browseTool(call.name) === 'snapshot' && call.output) {
      const input = isObject(call.input) ? call.input : {}
      const changesOnly = input.diff === true || input.delta === true
      const element = snapshotElements(call.output, changesOnly).get(ref)
      if (element) return element
    }
    if (leftPage(call)) return undefined
  }
  return undefined
}

/** The page a browse call ended on, when its result says. */
function resultUrl(call: ToolPart): string | undefined {
  const url = outputJson(call)?.url
  return typeof url === 'string' ? url : undefined
}

/** The page the tab last showed: the `url` of browse's newest result for the tab. */
export function urlOf(calls: readonly ToolPart[], tab: string | undefined): string | undefined {
  if (tab === undefined) return undefined
  for (const call of calls) {
    const url = tabOf(call) === tab ? resultUrl(call) : undefined
    if (url) return url
  }
  return undefined
}

/** The page the agent last acted on in the chat, in any tab: the `url` of browse's newest result. */
export function lastBrowseUrl(messages: readonly ChatMessage[]): string | undefined {
  for (const call of browseCalls(messages)) {
    const url = resultUrl(call)
    if (url) return url
  }
  return undefined
}

/** A snapshot ref: `e12`, `a5` in an aria snapshot, `f1a5` in a frame. */
const REF_VALUE = /^(?:[a-z]+\d+)+$/

/** A target as browse takes it: `ref`, `selector` or `x`/`y` in the input, or a ref or selector string for drag. */
function targetOf(value: unknown, resolve: (ref: string) => SnapshotElement | undefined): Target {
  if (typeof value === 'string')
    return targetOf(REF_VALUE.test(value) ? { ref: value } : { selector: value }, resolve)
  if (!isObject(value)) return { kind: 'none' }
  if (typeof value.ref === 'string')
    return { kind: 'element', ref: value.ref, element: resolve(value.ref) }
  if (typeof value.selector === 'string') return { kind: 'selector', selector: value.selector }
  if (typeof value.x === 'number' && typeof value.y === 'number')
    return { kind: 'point', x: value.x, y: value.y }
  return { kind: 'none' }
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).flatMap((item: unknown) =>
    typeof item === 'string'
      ? [item]
      : isObject(item) && typeof item.name === 'string'
        ? [item.name]
        : [],
  )
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | undefined {
  return options.find((option) => option === value)
}

function actionOf(
  tool: string,
  input: Record<string, unknown>,
  resolve: (ref: string) => SnapshotElement | undefined,
): BrowseAction {
  switch (tool) {
    case 'click':
      return { tool, target: targetOf(input, resolve), double: input.clickCount === 2 }
    case 'hover':
      return { tool, target: targetOf(input, resolve) }
    case 'drag':
      return { tool, from: targetOf(input.from, resolve), to: targetOf(input.to, resolve) }
    case 'press':
      return { tool, keys: strings(input.key), target: targetOf(input, resolve) }
    case 'upload':
      return { tool, files: strings(input.files), target: targetOf(input, resolve) }
    case 'dialog':
      return {
        tool,
        answer: oneOf(input.action, ['accept', 'dismiss'] as const),
        promptText: typeof input.promptText === 'string' ? input.promptText : undefined,
        auto: oneOf(input.auto, ['accept', 'dismiss', 'off'] as const),
      }
    default:
      return { tool: 'other', name: tool }
  }
}

function targetReasons(target: Target): SensitiveReason[] {
  if (target.kind === 'none') return []
  if (target.kind !== 'element' || !target.element) return ['unresolved']
  return isSubmitLike(target.element.name) ? ['submit'] : []
}

function isEnter(key: string): boolean {
  return /^(numpad)?enter$|^return$/i.test(key.split('+').at(-1) ?? '')
}

/** Whether an action is minor (decision 0001): nothing makes it sensitive. */
export function isMinor(request: BrowseRequest): boolean {
  return request.reasons.length === 0
}

/** The classes of decision 0001: an action with no reason is minor. */
export function sensitiveReasons(action: BrowseAction): SensitiveReason[] {
  switch (action.tool) {
    case 'click':
    case 'hover':
      return action.target.kind === 'none' ? ['unresolved'] : targetReasons(action.target)
    case 'drag':
      return [
        ...new Set(
          [action.from, action.to].flatMap((target) =>
            target.kind === 'none' ? ['unresolved' as const] : targetReasons(target),
          ),
        ),
      ]
    case 'press':
      return [
        ...(action.keys.some(isEnter) ? (['enter'] as const) : []),
        ...targetReasons(action.target),
      ]
    case 'upload':
      return ['upload']
    case 'dialog':
      return ['dialog']
    case 'other':
      return ['unknown']
  }
}

/**
 * A permission request of a browse tool, with its target found in the chat's snapshots of that tab; undefined for
 * another tool. The input comes with the request, or else from the tool call that asks.
 */
export function browseRequest(
  request: PermissionRequest,
  messages: readonly ChatMessage[],
): BrowseRequest | undefined {
  const tool = browseTool(request.action)
  if (tool === undefined) return undefined
  const calls = browseCalls(messages)
  const asking = messages
    .flatMap((message) => message.parts)
    .find((part): part is ToolPart => part.type === 'tool' && part.id === request.callID)
  const raw = request.input ?? asking?.input
  const input = isObject(raw) ? raw : {}
  const tab = tabId(input.tab)
  const action = actionOf(tool, input, (ref) => findElement(calls, tab, ref))
  return { action, input, tab, url: urlOf(calls, tab), reasons: sensitiveReasons(action) }
}

/** A target the way browse names it in its results: `button "Next" (e4)`. */
export function targetText(target: Target): string | undefined {
  switch (target.kind) {
    case 'element':
      return target.element
        ? `${target.element.role}${target.element.name ? ` ${JSON.stringify(target.element.name)}` : ''} (${target.ref})`
        : target.ref
    case 'selector':
      return target.selector
    case 'point':
      return `${target.x}, ${target.y}`
    case 'none':
      return undefined
  }
}

/** The host of an address, for a rule: undefined for an address without one. */
export function siteOf(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    return new URL(url).host || undefined
  } catch {
    return undefined
  }
}

/** The site of a page, for a line of text: `jobs.example`. */
export function hostOf(url: string): string {
  return siteOf(url) ?? url
}
